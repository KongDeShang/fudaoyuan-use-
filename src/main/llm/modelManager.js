/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * modelManager.js —— 模型分发管理
 *
 * 职责：
 * 1. 内置清单：档位下载地址与 SHA-256（**不做远端拉取**，见下方说明）；
 * 2. 下载器：多源自动切换（hf-mirror → ModelScope 魔搭 → HF 官方）、
 *    302 重定向跟随（保留 Range）、断点续传（.part）、
 *    SHA-256 校验（不符删残档可重试）、超时/失败自动重试（指数退避）；
 * 3. 删除模型释放空间；4. 双源扫描合并（resources/models + userData/models）。
 *
 * 铁律：下载只发生在用户明确点击时；运行期无任何自动联网下载。
 *
 * 与徐工原版的两处刻意偏离：
 *   · **删掉了远端清单拉取**。原版启动时静默 GET 一次 raw.githubusercontent.com 上的
 *     models.json（唯一价值是"改下载地址不用发版"）。本项目没有对应的公开仓库，
 *     那个 URL 指向的是别的项目；而"启动时静默发一次 HTTPS 请求"与"纯离线、数据不出本机"
 *     的承诺之间存在解释成本，收益为零、风险非零。故只保留内置清单。
 *     函数形状（getManifest）保留为 async，便于日后需要时恢复。
 *   · **下载源顺序改为 hf-mirror → ModelScope → HF 官方**。原版把 HF 官方放第一位，
 *     在国内它通常不可达，于是每次下载都要先吃满超时 + 指数退避才降级到能用的源。
 *
 * SHA-256：两档**全部本地完整下载实测**，并与魔搭 API 登记的哈希逐一核对一致 ——
 * 两个独立来源相符才登记，不靠"看起来对"（1.5B 那一版曾是"取自 HF 响应头，非本地实测"，
 * 那种值不足以支撑 1.9GB / 4.7GB 文件的完整性校验）。
 */

const path = require('path')
const fs = require('fs')
const http = require('http')
const https = require('https')
const crypto = require('crypto')
const { app, shell } = require('electron')
const { TIERS, scanTiers, locateTier, tierDirNames, getTierMeta } = require('./ModelRegistry')
const { checkModelAccess } = require('./modelAccess')
const { dirSize } = require('../dirSize')

// ---------------------------------------------------------------------------
// 目录
// ---------------------------------------------------------------------------

function userModelsDir() {
  // userData/models —— 用户可写，下载落点。
  // ⚠️ 这个位置**与程序安装目录无关**：装机版装在 D:\xxx、下载的模型仍在
  // %APPDATA%\<app>\models 下。主动卸载默认会随 userData 一起清理，自动更新不会；
  // 界面必须把这条路径显示出来，否则用户找不到自己下过的模型。
  return path.join(app.getPath('userData'), 'models')
}

/** 随包只读模型根：dev 用项目根 resources，打包后用安装目录 resources */
function bundledModelsDir() {
  const base = app.isPackaged
    ? process.resourcesPath
    : path.join(__dirname, '../../resources')
  return path.join(base, 'models')
}

function modelRoots() {
  // 双源：resources/models（应用目录旁，只读 —— 手动放的模型放这儿也行）
  //      + userData/models（应用内下载落在这里）。
  // 打包**不**往 resources/models 放东西（安装包不带模型），那个目录通常不存在，
  // 留着它是为了让"手动拷一份模型"这条路可用（见 README 的断网部署说明）。
  // 这是全仓"模型在哪"的唯一定义，llmEngine 也委托到这里。
  return [bundledModelsDir(), userModelsDir()]
}

/**
 * 一个档位"在哪几份、能不能删"的完整回答。
 *
 * installed / installedPath（scanTiers）沿用短路语义 = "实际会被加载的那一份"；
 * 这里额外区分随包副本与下载副本，因为它们是两件事的依据：
 *   · 删除按钮该不该出现 —— 只有**下载副本**可删，随包的是只读资源；
 *   · 删掉之后档位还能不能用 —— 随包副本还在就依然可用，只是回到只读那份。
 */
/** @param {any} tier */
function installDetailFor(tier) {
  const loc = locateTier(tier, modelRoots())
  const bundled = loc.roots.find(r => r.dir === bundledModelsDir()) || { path: null }
  const downloaded = loc.roots.find(r => r.dir === userModelsDir()) || { path: null }
  return {
    bundled: !!bundled.path,
    bundledPath: bundled.path,
    downloaded: !!downloaded.path,
    downloadedPath: downloaded.path,
    removable: !!downloaded.path,
    effectivePath: loc.effective
  }
}

// ---------------------------------------------------------------------------
// 内置清单（manifest）
// ---------------------------------------------------------------------------

/**
 * 内置清单：每个**可下载**档位的多源直链 + SHA-256。
 *
 * ⚠️ 这里**只写"从哪下、校验值多少"**（urls / sha256 / version / license）。档位名、
 * 文件名、体积、内存门槛、能力一律取自 ModelRegistry.TIERS —— 早先两份定义各抄一份
 * 相同字段、靠手工对齐，加到第三档时漏改一处即不一致（例如清单里的 sizeBytes 与档位表
 * 不同，界面就会按清单的体积报"还需下载多少"）。现在结构上不可能不一致：清单只允许
 * 登记 TIERS 里已有的档位，由 listModels 按档位合并。
 *
 * urls 顺序即尝试顺序。**hf-mirror 放第一位是刻意的**：HF 官方在国内通常不可达，
 * 放它会先吃满超时 + 退避才降级；镜像与魔搭都能直连，正常路径下第一个源就成功。
 * 不再包含 GitHub Release 兜底项 —— 原版那个指向别的仓库，是个必死的链，
 * 留着只会把"所有源都失败"时的诊断信息带偏。
 *
 * ⚠️ plus / strong 指向 **Qwen 官方仓库**（`Qwen/Qwen3-4B-GGUF`、`Qwen/Qwen3-8B-GGUF`）。
 * v2.4 换档前不是这样：老 3B/7B 指向 bartowski 的 GGUF 仓库，因为官方 7B 切成两个分片
 * （`-00001-of-00002`）而现有下载器**只支持单文件**，实测官方 7B 直链 404。
 * 换成 Qwen3-4B/8B 之后官方仓库就是单文件，于是回到官方源。
 * 各条 URL 后面的"实测"是 2026-10-03 在本机的 HEAD 结果，**勿更换**。
 *
 * 安装包**不随包带任何模型**（见 electron-builder.yml 的 extraResources 注释），
 * 清单是用户获取 4B/8B 的唯一途径。
 */
const FALLBACK_MANIFEST = {
  version: '1.2.0',
  updatedAt: '2026-11-03',
  models: [
    {
      tier: 'plus',
      version: '2.0.0',
      license: 'Apache-2.0',
      sha256: '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5', // 魔搭 API 登记值，字节数 2,497,280,256 与 ModelRegistry.sizeBytes 一致
      urls: [
        'https://hf-mirror.com/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf', // 实测 206 · 2,497,280,256 B
        'https://modelscope.cn/models/Qwen/Qwen3-4B-GGUF/resolve/master/Qwen3-4B-Q4_K_M.gguf', // 实测 206
        'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf' // 国内不可达，留给境外网络兜底
      ]
    },
    {
      tier: 'strong',
      version: '2.0.0',
      license: 'Apache-2.0',
      sha256: 'd98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785', // 魔搭 API 登记值，字节数 5,027,783,488 与 ModelRegistry.sizeBytes 一致
      urls: [
        'https://hf-mirror.com/Qwen/Qwen3-8B-GGUF/resolve/main/Qwen3-8B-Q4_K_M.gguf', // 实测 206 · 5,027,783,488 B
        'https://modelscope.cn/models/Qwen/Qwen3-8B-GGUF/resolve/master/Qwen3-8B-Q4_K_M.gguf', // 实测 206
        'https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/main/Qwen3-8B-Q4_K_M.gguf' // 国内不可达，留给境外网络兜底
      ]
    },
    {
      tier: 'smart',
      version: '1.0.0',
      license: 'Apache-2.0',
      // 魔搭 API 登记值（bartowski 镜像仓库；Qwen 官方未在魔搭发 2507 GGUF），
      // 字节数 18,632,183,808 与 ModelRegistry.sizeBytes 一致。量化选 Q4_K_M：
      // llama.cpp 对该系列 Q8_K_XL/Q8_0 有重复输出已知问题（计划 §9-2）。
      sha256: '382b4f5a164d200f93790ee0e339fae12852896d23485cfb203ce868fea33a95',
      urls: [
        'https://hf-mirror.com/bartowski/Qwen_Qwen3-30B-A3B-Instruct-2507-GGUF/resolve/main/Qwen_Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf', // 实测 200（2026-11-03）
        'https://modelscope.cn/models/bartowski/Qwen_Qwen3-30B-A3B-Instruct-2507-GGUF/resolve/master/Qwen_Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf', // 实测 200 · 18,632,183,808 B（API 登记值同源）
        'https://huggingface.co/bartowski/Qwen_Qwen3-30B-A3B-Instruct-2507-GGUF/resolve/main/Qwen_Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf' // 国内不可达，留给境外网络兜底
      ]
    }
  ]
}

/**
 * 获取当前清单。恒为内置清单（source 恒为 'builtin'）。
 *
 * 保留 async 与 `{...source}` 的形状，是为了让调用方（listModels / downloadModel）
 * 在将来真的需要远端清单时不必改动 —— 本项目的取向是**离线优先**，
 * 联网只发生在用户点"下载模型"的那一刻，所以清单本身不该联网取。
 */
async function getManifest() {
  return FALLBACK_MANIFEST
}

// ---------------------------------------------------------------------------
// 下载器（断点续传 + 302 跟随 + SHA 校验）
// ---------------------------------------------------------------------------

/** @param {any} ms */
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

/**
 * 默认请求头：魔搭（modelscope）的 resolve 直链对无 UA/Referer 的裸请求返回 403，
 * 对 hf-mirror / HF 无副作用；统一带上保证多源全部可达。
 */
const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 EduWorkbench/1.0.0',
  Referer: 'https://modelscope.cn/'
}

/** @param {any} url */
function httpRequest(url, { method = 'GET', headers = {}, timeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https:') ? https : http
    // F9：deadline 只覆盖到**响应头到手**（resolve(res) 即清）—— 模型文件几个 GB，
    // 正文要流好几分钟，总时长不能管到 body；它管的是"对方连 DNS/TLS/首字节都
    // 拖着"的挂死。首字节之后的慢滴另有 req.setTimeout 空闲超时兜着。
    let settled = false
    /** @type {(err: any, val?: any) => void} */
    const finish = (err, val) => {
      if (settled) return
      settled = true
      clearTimeout(deadline)
      if (err) reject(err)
      else resolve(val)
    }
    const deadline = setTimeout(() => finish(new Error('请求超时（等响应头超时）')), timeoutMs)
    const req = mod.request(url, { method, headers }, (res) => finish(null, res))
    req.setTimeout(timeoutMs, () => req.destroy(new Error('请求超时')))
    req.on('error', (e) => finish(e))
    req.end()
  })
}

/**
 * 算出下一个跳转落点，顺带把明显不该跟的挡掉。
 *
 * 只看协议，不看主机 —— 这不是偷懒：HF / 魔搭都是 302 到各家 CDN 的临时域名，
 * 主机会随发布变更，白名单式的校验只会变成一张迟早过期的表（而它一旦过期，
 * 表现是"下载永远失败"，比不校验更糟）。文件内容的正确性另有 SHA-256 兜底。
 *
 * 但**协议**必须卡：
 *   · `https:` → `http:` 是明文降级。跳转头是链路上任何人都能改的，降级之后
 *     写在磁盘上的那 470MB 全程可被替换；而摘要只在**下载完之后**算一次，
 *     中间没有任何人看。加上"清单里 sha256 为 null 时不校验"这条分支，
 *     真被替换时可能连最后那道都过不去。
 *   · 其它协议（`file:` / `data:` / `ftp:`）是解析异常，不该被当成普通下载跟。
 */
/**
 * @param {any} location
 * @param {any} baseUrl
 */
function resolveRedirectTarget(location, baseUrl) {
  let next
  try {
    next = new URL(location, baseUrl)
  } catch (err) {
    throw new Error(`下载地址的跳转目标无法解析（${location}），已中止`, { cause: err })
  }
  if (next.protocol !== 'https:' && next.protocol !== 'http:') {
    throw new Error(`下载地址跳转到了不支持的协议 ${next.protocol}，已中止`)
  }
  if (String(baseUrl).startsWith('https:') && next.protocol === 'http:') {
    throw new Error(`下载地址从 https 跳到了 http（${next.host}），跳转可能在链路上被改过，已中止`)
  }
  return next.toString()
}

/**
 * 跟随重定向（保留 Range），返回最终 2xx/4xx 响应
 * @param {any} url
 * @param {any} headers
 * @param {any} redirectsLeft
 */
async function resolveWithRedirects(url, headers, redirectsLeft) {
  const res = await httpRequest(url, { headers })
  if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
    res.resume() // 丢弃中间跳转的 body
    // 先算落点再递归：落点不合规时这里抛出去，交给 downloadOne 的退避重试。
    // （resume() 必须在抛之前调用，否则这条连接会一直挂着不释放。）
    const next = resolveRedirectTarget(res.headers.location, url)
    return resolveWithRedirects(next, headers, redirectsLeft - 1)
  }
  return res
}

/**
 * 下载单个文件到 destFile（.part 续传）。
 *
 * @param {string} sourceUrl @param {string} destFile
 * @param {{onProgress?:Function, expectedSha?:string|null, expectedBytes?:number, retries?:number, shouldStop?:null|(()=>boolean)}} [o]
 *   expectedBytes = 档位声明的文件字节数（ModelRegistry.sizeBytes）。它有两处用途：
 *   开工前判断"残档是不是已经完整"（避免 416 死档）与下载中的体积上限。
 * @returns {Promise<{ok:boolean, sha256?:string, bytes?:number, total?:number}>}
 *   （async 函数的 `@returns` 必须写 `Promise<…>`，少写报 TS1064；
 *   选项里的 onProgress / expectedSha 也要声明，否则 `{ retries }` 那个形状取不到它们。）
 */
async function downloadOne(sourceUrl, destFile, { onProgress, expectedSha, expectedBytes = 0, retries = 3, shouldStop = null } = {}) {
  let lastErr = null
  for (let attempt = 1; attempt <= retries; attempt++) {
    // 用户取消了就立刻退出，不再换源重试（F7）
    if (typeof shouldStop === 'function' && shouldStop()) {
      const e = /** @type {any} */ (new Error('下载已取消'))
      e.code = 'CANCELED'
      throw e
    }
    try {
      return await downloadAttempt(sourceUrl, destFile, { onProgress, expectedSha, expectedBytes, shouldStop })
    } catch (err) {
      if (err && err.code === 'CANCELED') throw err
      lastErr = err
      if (attempt < retries) await sleep(1000 * attempt) // 退避：1s / 2s
    }
  }
  throw lastErr
}

/**
 * 计算**整个文件**的 SHA-256（分块流式读取，不在主进程里同步阻塞）。
 *
 * 续传场景必须用它，不能用"边收边 hash"：那样只覆盖本次新到的字节（见 downloadAttempt）。
 * 470MB 约 1-2 秒，相对几分钟的下载可忽略。
 */
/** @param {any} file */
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    fs.createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject)
  })
}

/**
 * @param {any} sourceUrl
 * @param {any} destFile
 * @param {{onProgress?:Function, expectedSha?:string|null, expectedBytes?:number,
 *   shouldStop?:null|(()=>boolean), retried?:boolean}} o
 */
async function downloadAttempt(sourceUrl, destFile, { onProgress, expectedSha, expectedBytes = 0, shouldStop = null, retried = false }) {
  const partFile = destFile + '.part'
  /**
   * ⚠️ 开工前先回答一个问题：**这个 .part 会不会已经是完整的了？**
   *
   * 会。两种真实情况都会留下"完整但没改名"的 .part：
   *   · SHA 通过之后 `renameSync` 失败（杀软扫描中 / 目标被占 / 磁盘满）；
   *   · 进程在 `out.end` 回调与 `renameSync` 之间退出（下完最后几 MB 时用户点了退出）。
   * 那时下一轮会拿**全长**当 Range 起点发出去，服务端回 **416**，
   * 而 416 落在 `>= 400` 那一条兜底里 → 三个源 × 三次重试全是 416 →
   * 界面上只有一句"下载失败（HTTP 416）"，残档永远躺在磁盘上，
   * **这个档位就再也下不下来了**（安装包不带模型，下载是唯一途径）。
   *
   * 所以这里先做一次不花流量的校验：够长就验摘要，过了直接改名完成安装。
   * 这就是"把最后一个字节的活补上"，而不是重新下一遍 4.7GB。
   */
  let start = fs.existsSync(partFile) ? fs.statSync(partFile).size : 0
  if (expectedBytes > 0 && start >= expectedBytes) {
    let sha
    try {
      sha = await sha256File(partFile)
    } catch (_) { sha = null }
    if (!expectedSha || sha === String(expectedSha).toLowerCase()) {
      try {
        fs.renameSync(partFile, destFile)
        return { ok: true, sha256: sha || String(expectedSha || ''), bytes: start, total: start }
      } catch (err) {
        throw new Error(`下载已完成但落盘失败（${err && err.message ? err.message : err}），请重试`, { cause: err })
      }
    }
    // 长度够了但内容不对（半截 + 上一轮残留等）：删掉重下，别拿它当起点
    fs.rmSync(partFile, { force: true })
    start = 0
  }

  // 首次/续传统一带 Range 跟随重定向（HF / 魔搭 → CDN，保留 Range）
  const res = await resolveWithRedirects(sourceUrl, { ...DEFAULT_HEADERS, Range: `bytes=${start}-` }, 5)

  if (res.statusCode === 416) {
    /**
     * Range 不可满足。到这儿说明"我们以为的起点"与"服务端认定的文件长度"对不上
     * （除了上面那种完整 .part，还可能是换源后文件变短、或服务端不认这个起点的写法）。
     * 处理办法只有一条：**丢掉残档从 0 重来一次**，而不是把这个错抛给用户。
     * 只重来一次（`retried`）：再来一次还是 416，就说明不是起点的问题，如实报错。
     */
    res.resume()
    fs.rmSync(partFile, { force: true })
    if (retried) throw new Error('下载起点被服务端拒绝（HTTP 416），且重试无效，请稍后再试')
    return downloadAttempt(sourceUrl, destFile, { onProgress, expectedSha, expectedBytes, shouldStop, retried: true })
  }
  if (res.statusCode === 403 || res.statusCode === 429) {
    res.resume()
    throw new Error(`下载被拒（HTTP ${res.statusCode}），下载链接可能已过期，请重试`)
  }
  if (res.statusCode >= 400) {
    res.resume()
    throw new Error(`下载失败（HTTP ${res.statusCode}）`)
  }

  const isRange = res.statusCode === 206
  /**
   * **服务端忽略了 Range（回了 200 全量）**：此时不能追加写。
   *
   * 原先写流固定 `flags:'a'`，于是 200 的全量会被接在已有字节后面 ——
   * .part 内容重复、摘要必然不符，只能删掉重下（自愈，但白下整份，
   * 最大 4.7GB）。这里改成从 0 重写，并把起点归零，进度语义也跟着正确。
   */
  const ignoreRange = start > 0 && !isRange
  if (ignoreRange) start = 0
  /**
   * 文件总长的口径。
   *
   * `content-range` 形如 `bytes 1000-1999/5000`，斜杠后面那个数**已经是整个
   * 文件的长度**（含续传前已落盘的部分）。所以续传时只能直接取它，
   * 不能再加 `start` —— 原先写的是 `start + 全长`，于是 total 永远大于实际
   * 总量：470MB 下到 100MB 断了再续，总长变成 100MB+470MB，进度条最多爬到
   * (470/(100+470))≈82% 就再也不动，用户以为卡死（而文件其实是好的）。
   *
   * 取不到 content-range 时（例如服务端对 206 没带这个头）退回 `start + content-length`：
   * 206 的 content-length 是**剩余**字节数，加 start 才对；200 的 content-length
   * 就是全长，不加 start（这一支与改动前完全一致，不在本次修复范围内）。
   */
  const rangeTotal = isRange
    // `|| '0'`（而不是 `|| 0`）：parseInt 收字符串，写成 0 会让这个表达式的类型
    // 变成 `string | 0`，传给 parseInt 时报"number 不能赋给 string"。
    ? parseInt(String(res.headers['content-range'] || '').split('/')[1] || '0', 10)
    : 0
  const total = rangeTotal > 0
    ? rangeTotal
    : parseInt(res.headers['content-length'] || 0, 10) + (isRange ? start : 0)

  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(partFile, { flags: ignoreRange ? 'w' : 'a' })
    let received = start
    let failed = false

    res.on('data', (/** @type {any} */ chunk) => {
      // F7：下载中用户点了取消 —— 就地掐断流。.part 保留：断点续传的起点，
      // 下次下载接着这里继续，而不是把已收的字节全扔掉。
      if (typeof shouldStop === 'function' && shouldStop()) {
        const e = /** @type {any} */ (new Error('下载已取消'))
        e.code = 'CANCELED'
        res.destroy(e)
        out.destroy()
        reject(e)
        return
      }
      received += chunk.length
      /**
       * **体积硬上限**：源站/镜像异常（返回了别的东西、重定向到别处、CDN 抽风）时，
       * 原来会一直写到磁盘满 —— 预期 470MB 的档位可以写进几十 GB，
       * 而失败要到最后的 SHA 校验才暴露，中间只有一条进度条。
       * 留 1MB 余量：不同源对同一个文件的字节数偶尔差几十字节（尾部填充），
       * 那种差异该由 SHA 去判，不该由这里误杀。
       */
      if (expectedBytes > 0 && received > expectedBytes + 1024 * 1024) {
        const e = /** @type {any} */ (new Error(`下载体积异常（已收到 ${received} 字节，预期约 ${expectedBytes} 字节），已中止`))
        failed = true
        res.destroy()
        out.destroy()
        fs.rmSync(partFile, { force: true })
        reject(e)
        return
      }
      if (typeof onProgress === 'function') {
        onProgress({
          received,
          total: total || received,
          pct: total ? Math.min(100, Math.round((received / total) * 100)) : 0
        })
      }
    })
    res.on('error', (/** @type {any} */ err) => {
      failed = true
      out.destroy()
      reject(err)
    })
    out.on('error', (/** @type {any} */ err) => {
      failed = true
      res.destroy()
      reject(err)
    })
    res.on('end', () => {
      if (failed) return
      out.end(async () => {
        if (failed) return
        /**
         * ⚠️ 必须对**整个 .part 文件**重新计算摘要，不能用"边收边 hash"。
         *
         * 原先这里是流式 hash（res.on('data') 里 hash.update(chunk)），只喂了
         * **本次新收到**的字节。首下（start=0）时它恰好正确；但一旦续传（start>0，
         * 走 Range 拿 206），hash 里只有后半段，而磁盘上的 .part 因为是追加写
         * （flags:'a'）其实是完整的 —— 于是摘要必然与清单里的整文件 SHA 不符
         * → 残档被删 → 从 0 重下。
         *
         * 净效果：下载承受不了任何一次网络中断，断一次就丢光进度。而安装包不带
         * resources/models、下载是获取模型的唯一途径，因此在弱网下基本拿不到模型。
         * （进度上报那行一直用 received = start，是认得 start 的；摘要这条路径漏了同一件事。）
         *
         * 改为整体计算后，续传与"多源共享 .part"（见 downloadModel）天然正确，
         * 也不再有 start 的边界可错。代价是多读一遍文件（470MB ≈ 1-2 秒）。
         */
        let actualSha
        try {
          actualSha = await sha256File(partFile)
        } catch (err) {
          reject(new Error(`读取已下载文件以校验摘要失败：${err && err.message ? err.message : err}`))
          return
        }
        if (expectedSha && actualSha !== String(expectedSha).toLowerCase()) {
          fs.rmSync(partFile, { force: true }) // 不符删残档可重试
          reject(new Error(`SHA-256 校验失败（期望 ${expectedSha}，实际 ${actualSha}），已删除残档，可重新下载`))
          return
        }
        // 改名必须包起来。它是同步调用，抛在 `out.end(...)` 这个**异步回调**里 ——
        // 异常不会回到外面那个 PromiseExecutor，只会变成一个没人接的
        // unhandledRejection，而这里的 resolve/reject 再也不会被调用：
        // 下载器就此永久停在"正在下载 99%"，`currentDownload` 也一直占着，
        // 之后每次点下载都回一句「已有模型正在下载，请稍候」—— 只能重启应用。
        // 真机上 rename 会失败：杀软扫描中、目标文件被别的进程占着、磁盘满。
        try {
          fs.renameSync(partFile, destFile)
        } catch (err) {
          reject(new Error(`下载已完成但落盘失败（${err && err.message ? err.message : err}），请重试`, { cause: err }))
          return
        }
        resolve({ ok: true, sha256: actualSha, bytes: received, total })
      })
    })
    res.pipe(out)
  })
}

// ---------------------------------------------------------------------------
// 对外 API
// ---------------------------------------------------------------------------

/**
 * v2.4 换档迁移：Qwen2.5-3B/7B → Qwen3-4B/8B。
 *
 * 换档后旧模型文件（旧文件名、旧体积）会被 scanTiers 判为"未安装"——它们躺在
 * userData/models/<tier>/ 里成了孤儿：不报错、不提示、占着几个 GB。
 * 这里登记"旧文件名 → 档位"，listModels 时若检测到旧文件存在，如实标记 legacy，
 * 渲染层据此提示"检测到旧版模型文件，请下载新版 Qwen3 模型，旧文件可删除"。
 */
/** @type {Record<string, string[]>} */
const LEGACY_MODEL_FILES = {
  plus: ['qwen2.5-3b-instruct-q4_k_m.gguf'],
  strong: ['qwen2.5-7b-instruct-q4_k_m.gguf']
}

/** v2.8 删除的模型目录。只检测、只提示、只在用户确认后删除。 */
const REMOVED_MODEL_DIRS = ['light']

/**
 * 旧模型目录信息（当前只有 v2.8 删除的旧最小档）。
 *
 * 不合并进 `models` 列表：它已经不是可用档位，混进去会让界面多出一张
 * "装不上、也切不过去"的卡片。单独返回给「清理旧文件」区域，用户看得见占用、
 * 也能自己决定删不删。
 */
function legacyModelsInfo() {
  const out = []
  for (const name of REMOVED_MODEL_DIRS) {
    const dir = path.join(userModelsDir(), name)
    try {
      if (!fs.existsSync(dir)) continue
      const stat = fs.statSync(dir)
      if (!stat.isDirectory()) continue
      out.push({ id: name, path: dir, sizeBytes: dirSize(dir) })
    } catch { /* 读不到就不展示，绝不因此阻塞正常档位 */ }
  }
  return out
}

/**
 * 档位元数据（ModelRegistry.TIERS）+ 下载源（内置清单）+ 本地安装状态，三合一。
 *
 * **以 TIERS 为主循环**，清单只往它上面叠"能不能下、从哪下"。这样：
 *   · 清单未登记的档位自动报 available:false，
 *     而不是靠一段专门的对齐兜底代码；
 *   · 清单里写了 TIERS 没有的档位时不会凭空出现在列表里（见下方告警）——
 *     档位表才是"有哪些档"的唯一出处。
 */
async function listModels() {
  const manifest = await getManifest()
  const scanned = scanTiers(modelRoots())
  const byTier = new Map((manifest.models || []).map((/** @type {any} */ m) => [m.tier || m.id, m]))

  // 反向核对：清单登记了档位表里没有的档位，说明两份定义被人为改歪了 —— 留痕但不出现在界面
  for (const id of byTier.keys()) {
    if (!getTierMeta(id)) {
      console.warn(`[模型] 内置清单登记了档位表中不存在的档位「${id}」，已忽略（请检查 ModelRegistry.TIERS）`)
    }
  }

  const out = TIERS.map((t) => {
    const m = byTier.get(t.id) || null
    const local = /** @type {any} */ (scanned.find((/** @type {any} */ s) => s.id === t.id))
    // v2.4：旧版模型文件是否残留在下载目录（换档后孤儿，需提示清理/替换）
    let legacyPath = null
    const legacyNames = LEGACY_MODEL_FILES[/** @type {string} */ (t.id)]
    if (legacyNames && legacyNames.length) {
      const dir = path.join(userModelsDir(), t.id)
      for (const name of legacyNames) {
        const p = path.join(dir, name)
        if (fs.existsSync(p)) { legacyPath = p; break }
      }
    }
    return {
      // —— 档位元数据：一律来自 TIERS ——
      id: t.id,
      name: t.displayName,
      file: t.file,
      sizeBytes: t.sizeBytes,
      minMemoryGB: t.minMemoryGB,
      capabilities: t.capabilities || [],
      // —— 下载源：来自内置清单，没有则不可下载 ——
      sha256: (m && m.sha256) || null,
      version: (m && m.version) || null,
      license: (m && m.license) || 'Apache-2.0',
      urls: (m && m.urls) || [],
      available: !!(m && m.urls && m.urls.length),
      // —— 本地安装状态 ——
      installed: !!(local && local.installed),
      installedPath: (local && local.installedPath) || null,
      installedSize: (local && local.installedSize) || 0,
      // —— v2.4 迁移：旧版模型孤儿（文件还在，但已不被任何档位使用）——
      legacyPath,
      ...installDetailFor(t)
    }
  })

  return {
    ok: true,
    models: out,
    legacyModels: legacyModelsInfo(),
    // 界面要把"下载的模型放哪"如实显示出来（否则用户在下过 1GB 模型后找不到它）。
    // 路径由主进程给出，不由渲染层猜。
    dirs: { userData: userModelsDir(), bundled: bundledModelsDir() },
    source: 'builtin',
    version: manifest.version,
    updatedAt: manifest.updatedAt
  }
}

/**
 * 清理已删除档位的模型目录。
 *
 * 安全边界：只允许删除 `userModelsDir()` 下、名字在 REMOVED_MODEL_DIRS 里的目录。
 * 不接受渲染层传路径，也不触碰随包 resources/models；用户没点确认就不会走到这里。
 *
 * @param {{rm?:Function}} [opts]
 * @returns {Promise<{ok:boolean, deleted:boolean, freedBytes?:number, removedPaths?:string[], error?:string}>}
 */
async function cleanupLegacyModels({ rm = fs.rmSync } = {}) {
  const root = path.resolve(userModelsDir())
  const present = []
  for (const name of REMOVED_MODEL_DIRS) {
    const dir = path.resolve(root, name)
    if (path.dirname(dir) !== root) continue
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) present.push(dir)
    } catch { /* 下一条 */ }
  }
  if (!present.length) {
    return { ok: false, deleted: false, error: '没有可清理的旧模型文件' }
  }
  const freedBytes = present.reduce((sum, d) => sum + dirSize(d), 0)
  const removedPaths = []
  for (const dir of present) {
    const err = await removeDirWithRetry(dir, rm)
    if (err) {
      return {
        ok: false,
        deleted: false,
        freedBytes: 0,
        removedPaths,
        error: `旧模型目录清理失败：${(err && err.message) || String(err)}`
      }
    }
    removedPaths.push(dir)
  }
  return { ok: true, deleted: true, freedBytes, removedPaths }
}

/** 下载模型档位到 userData/models/<tier>/；同一时间只允许一个下载 */
/** @type {any} */
let currentDownload = null

/**
 * 现在有没有下载在跑（批次八 · 8B）。
 *
 * 存在的唯一理由是**顺序**：`models:download` 必须先问这句、再问网络开关。
 * 反过来的话，用户在下载进行中再点一次「下载」，这一次会被网络闸门当成
 * 一次真实的请求 —— 弹窗里的「只这一次」放行被烧掉，然后才轮到
 * `downloadModel` 报「已有模型正在下载」。结果是：用户点了一下、看了弹窗、
 * 点了允许，什么也没发生，而下一次真的想下载时又得重来一遍。
 */
function isDownloading() {
  return currentDownload !== null
}

/**
 * @param {string} id 档位 id
 * @param {{onProgress?:Function}} [o] 进度回调（渲染层用）
 * @returns {Promise<{ok:boolean, bytes?:number, total?:number, sha256?:string,
 *   canceled?:boolean, error?:string}|*>}
 */
async function downloadModel(id, { onProgress } = {}) {
  // 文件名/落点取自档位表，不取自清单 —— 清单只负责"从哪下"（见 FALLBACK_MANIFEST 注释）。
  /** @type {any} */
  const tier = getTierMeta(id)
  if (!tier) throw new Error(`未知档位：${id}`)

  const manifest = await getManifest()
  const m = (manifest.models || []).find((/** @type {any} */ x) => (x.tier || x.id) === id)
  if (!m || !m.urls || !m.urls.length) throw new Error(`模型 ${id} 暂无可用下载地址`)
  if (currentDownload) throw new Error('已有模型正在下载，请稍候')

  const destDir = path.join(userModelsDir(), tier.id)
  fs.mkdirSync(destDir, { recursive: true })
  const destFile = path.join(destDir, tier.file)
  const record = { id: tier.id, startedAt: Date.now(), canceled: false }
  currentDownload = record
  const shouldStop = () => !!record.canceled
  try {
    // 多源自动切换：按清单 urls 顺序逐个尝试（hf-mirror → 魔搭 → HF 官方）。
    // 断点续传的 .part 跨源共享（源内容不一致时最终 SHA 校验会删残档换源重试，不产生坏文件）。
    let lastErr = null
    /** @type {any} */
    let result = null
    for (const url of m.urls) {
      try {
        result = await downloadOne(url, destFile, {
          onProgress,
          expectedSha: m.sha256 || null,
          // 体积口径来自档位表（ModelRegistry 的 sizeBytes），不是清单 ——
          // 它同时是"残档是否已完整"与"下载体积上限"的判据（见 downloadAttempt）
          expectedBytes: tier.sizeBytes || 0,
          shouldStop
        })
        break
      } catch (err) {
        // 取消不走"换下一个源"：换源重试是给网络错误准备的
        if (err && err.code === 'CANCELED') throw err
        lastErr = err
      }
    }
    if (!result) throw lastErr || new Error(`模型 ${id} 所有下载源均失败`)
    // 登记安装信息（版本/哈希/时间）
    fs.writeFileSync(
      path.join(destDir, 'model-meta.json'),
      JSON.stringify({ id: tier.id, file: tier.file, version: m.version, sha256: result.sha256, installedAt: new Date().toISOString() }, null, 2),
      'utf8'
    )
    return { ok: true, ...result }
  } catch (err) {
    if (err && err.code === 'CANCELED') {
      // .part 留着（断点续传），如实告诉调用方"这是取消、不是失败"
      return { ok: false, canceled: true, error: '下载已取消' }
    }
    throw err
  } finally {
    currentDownload = null
  }
}

/**
 * 取消当前下载（F7）。此前 4.7GB 的下载没有任何退出途径：误点之后唯一的
 * 出口是等它跑完或杀进程，弱网下"下载通道被锁死"就是用户能摸到的现实。
 * .part 文件刻意保留 —— 取消 ≠ 作废，下次下载从断点继续。
 * @returns {boolean} 有正在跑的下载并已发出取消请求时 true；本来就没有下载时 false
 */
function cancelDownload() {
  if (!currentDownload) return false
  currentDownload.canceled = true
  return true
}


/**
 * 删目录 + 退避重试。
 *
 * 卸载会话之后，文件句柄并不是立刻关掉的（Windows 上尤其如此），紧接着删仍可能
 * EBUSY / EPERM —— 那就等于白卸载了。这里对"占用类"错误重试几次，把"刚释放就删"
 * 的竞态吃掉；真删不掉时把最后一次错误原样返回，由调用方如实转述。
 * 非占用类错误不重试，直接返回。
 */
/**
 * @param {any} dir
 * @param {any} rm
 */
async function removeDirWithRetry(dir, rm, { attempts = 4, delayMs = 250 } = {}) {
  let last = null
  for (let i = 0; i < attempts; i++) {
    try {
      rm(dir, { recursive: true, force: true })
      return null
    } catch (err) {
      last = err
      const code = (err && err.code) || ''
      if (!['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(code)) return err
      if (i < attempts - 1) await sleep(delayMs * (i + 1))
    }
  }
  return last
}

/**
 * 把删除失败翻译成用户能照做的说法（原始报错保留在后面）
 * @param {any} err
 * @param {any} tier
 */
function rmFailureMessage(err, tier) {
  const code = (err && err.code) || ''
  const detail = (err && err.message) || String(err)
  if (code === 'EPERM' || code === 'EACCES') {
    return `${detail}。模型文件仍被占用（通常是本地模型正在使用中）：请先停用本地模型或关闭 AI 助手后重试；若仍失败，可手动删除 ${userModelsDir()} 下的「${tier.id}」目录`
  }
  if (code === 'EBUSY' || code === 'ENOTEMPTY') {
    return `${detail}。文件仍被占用，请稍后重试`
  }
  return detail
}

/**
 * 删除档位的**下载副本**（随包只读副本不动），释放空间。
 *
 * 修复前这个函数做三件事而只对了一件：
 *   1. 不释放会话就 rmSync —— llama.cpp 把 GGUF 映射在进程里，Windows 上必然 EPERM。
 *      删除永远失败，而失败发生在 fs 层，界面只能显示一句"删除失败"，
 *      看不出是模型还在内存里；
 *   2. 目录不存在时返回 `{ ok:true, deleted:false }`，而界面只判断 `r.ok` ——
 *      对随包内置、根本没有下载副本的档位照样弹"已删除"。一次彻底的假成功：
 *      用户以为删了，磁盘上一个字节都没少；
 *   3. 只删 `<userData>/models/<id>`，旧版按模型名命名的目录留在磁盘上，
 *      界面显示"已删除"而档位依然 installed。
 *      （本项目无历史目录，tierDirNames 只返回 <id>；第 3 条是保留的防御性写法。）
 *
 * @param {string} id 档位 id
 * @param {{release?: Function, rm?: Function}} opts release 必须是**删除前**调用的释放钩子
 *        （llmEngine.releaseTierForRemoval）；rm 仅供测试注入，默认 fs.rmSync
 * @returns {Promise<{ok:boolean, deleted:boolean, freedBytes?:number, removedPaths?:string[],
 *          released?:boolean, current?:string|null, bundled?:boolean, error?:string}>}
 */
async function deleteModel(id, { release, rm = fs.rmSync } = {}) {
  /** @type {any} */
  const tier = getTierMeta(id)
  if (!tier) return { ok: false, deleted: false, error: `未知档位：${id}` }

  const dirs = tierDirNames(id).map((name) => path.join(userModelsDir(), name))
  const present = dirs.filter((d) => fs.existsSync(d))
  const bundled = !!locateTier(tier, [bundledModelsDir()]).effective

  if (!present.length) {
    // 没有可删的东西**不是成功**。以前这里返回 ok:true，界面就照着弹了"已删除"。
    return {
      ok: false,
      deleted: false,
      bundled,
      error: bundled
        ? `「${tier.name}」随程序安装提供只读副本，没有可删除的下载副本`
        : `「${tier.name}」没有已下载的副本，无需删除`
    }
  }

  const freedBytes = present.reduce((sum, d) => sum + dirSize(d), 0)

  // ① 先卸载会话，再删文件 —— 顺序反了就是那个 EPERM。
  let released = false
  let current = null
  if (typeof release === 'function') {
    try {
      const r = await release(id, { willRemain: bundled })
      if (r && typeof r === 'object') {
        released = !!r.released
        current = 'current' in r ? r.current : null
      }
    } catch (err) {
      // 钩子异常不能让删除半途而废：文件还在，继续往下走，
      // 真删不掉会由 ② 如实报错（也可能钩子失败但文件没被占用，那就照样删掉）。
      console.warn('[模型] 删除前释放会话异常：', (err && err.message) || err)
    }
  }

  // ② 删文件
  const removedPaths = []
  for (const dir of present) {
    const err = await removeDirWithRetry(dir, rm)
    if (err) {
      return { ok: false, deleted: false, freedBytes: 0, removedPaths, released, current, bundled, error: rmFailureMessage(err, tier) }
    }
    removedPaths.push(dir)
  }

  return { ok: true, deleted: true, freedBytes, removedPaths, released, current, bundled }
}

/**
 * 注册 IPC（models:*），来源校验复用 index.js 的 assertTrusted
 *
 * 依赖写成**一条内联形状**：原先按位置参数写了几条 `@param`，而函数只收**一个**对象，
 * 于是 TS 报「没有名为 netGuard / getLicenseStatus 的参数」，`release` 还被错配成整个对象。
 *
 * @param {{ipcMain:any, assertTrusted:Function,
 *   release?:Function, netGuard?:any, getLicenseStatus?:any}} o
 *   release 是删除前的会话释放钩子（index.js 传 llmEngine.releaseTierForRemoval）——
 *   不传也能跑，但删除正在使用的档位会因文件被映射而失败，功能就是坏的；
 *   netGuard 是联网开关（批次八 · 8B），不传就是不管，`models:download` 是唯一用到它的地方；
 *   getLicenseStatus 取主进程授权状态（评审 0.8：档位闸门必须落在主进程 —— 渲染层的档位
 *   是 localStorage 里的偏好值，devtools 改一下就能下 8B），不传就是不管。
 */
function registerModelsIpc({ ipcMain, assertTrusted, release, netGuard = null, getLicenseStatus = null }) {
  /**
   * 入参 id 的归一化：兼容 `{ id }` 与裸字符串 `'plus'` 两种形状。
   *
   * 与 llm:switchModel 同一处理，理由也是同一个：徐工的档位切换曾经因为 preload 传裸串、
   * 主进程读 `.id` 而**从未成功过**，且失败表现是"缺少档位 id"——像是参数校验，
   * 不像契约漂移，很难查到。两侧契约再次漂移时不该又变成一次静默失效。
   */
  const pickId = (/** @type {any} */ payload) => {
    const raw = typeof payload === 'string' || typeof payload === 'number'
      ? String(payload)
      : String((payload && payload.id) || '')
    return raw || ''
  }

  ipcMain.handle('models:list', async (/** @type {any} */ event) => {
    assertTrusted(event)
    try {
      return await listModels()
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) }
    }
  })

  // F7：取消当前下载。任何来源都可以调（取消不是"发起"，没有档位/联网闸门可绕）
  ipcMain.handle('models:cancel', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ok: true, canceled: cancelDownload() }
  })

  ipcMain.handle('models:download', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const id = pickId(payload)
    if (!id) return { ok: false, error: '缺少模型 id' }
    // 顺序要紧：先看"是不是本来就不会下"，再看网络开关（理由见 isDownloading）。
    if (isDownloading()) return { ok: false, error: '已有模型正在下载，请稍候' }
    // 档位闸门（评审 0.8）。顺序与上面同理：**「本来就不该下」要先于「要不要问用户联网」**
    // —— 一个基础版用户点 8B，该听到的是「需要标准版」，而不是先被问一句要不要联网。
    // 判据只看主进程里验过签的 license.json；拿不到状态（未注入/读取失败）时按未激活算，
    // 也就是给到试用额度、仍不给 standard 以上。
    if (typeof getLicenseStatus === 'function') {
      let license
      try { license = getLicenseStatus() } catch (_) { /* 读不到就按未激活算（见下面 license || {}） */ }
      const access = checkModelAccess(id, license || {})
      if (!access.ok) {
        return { ok: false, reason: 'tier', requires: access.requires, error: access.error }
      }
    }
    if (netGuard) {
      const refusal = netGuard.refuseIfOff('model')
      if (refusal) return refusal
    }
    const sender = event.sender
    try {
      return await downloadModel(id, {
        onProgress: (/** @type {any} */ p) => {
          if (!sender.isDestroyed()) sender.send('models:progress', { id, ...p })
        }
      })
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) }
    }
  })

  ipcMain.handle('models:delete', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const id = pickId(payload)
    if (!id) return { ok: false, error: '缺少模型 id' }
    try {
      return await deleteModel(id, { release })
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) }
    }
  })

  ipcMain.handle('models:cleanupLegacy', async (/** @type {any} */ event) => {
    assertTrusted(event)
    try {
      return await cleanupLegacyModels()
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) }
    }
  })

  /**
   * 打开"下载模型"的存放目录，供界面上的「打开目录」按钮使用。
   *
   * 刻意**不接受前端传路径**：目录由主进程自己算，没有路径穿越的入口。
   * 也不复用 app:openPath —— 那个 handler 的边界是**整个 userData 目录**
   * （见 index.js：只做 userData 前缀包含判断，没有更细的白名单），
   * 而"打开一个目录"这件事只有这一个调用点，单独一个 handler 反而更好审。
   * （`docs:*` 那套有自己的 documents/ 边界，见 main/docsIpc.js。）
   */
  ipcMain.handle('models:openDir', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const dir = userModelsDir()
    try {
      await fs.promises.mkdir(dir, { recursive: true }) // 还没下过任何模型时目录可能不存在
      const err = await shell.openPath(dir)
      return err ? { ok: false, error: err } : { ok: true, path: dir }
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) }
    }
  })
}

module.exports = {
  modelRoots,
  userModelsDir,
  getManifest,
  listModels,
  legacyModelsInfo,
  cleanupLegacyModels,
  downloadModel,
  cancelDownload,
  deleteModel,
  isDownloading,
  registerModelsIpc,
  // 供测试注入
  _downloadOne: downloadOne,
  _resolveRedirectTarget: resolveRedirectTarget,
  _FALLBACK_MANIFEST: FALLBACK_MANIFEST
}
