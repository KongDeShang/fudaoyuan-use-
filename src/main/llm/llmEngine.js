/**
 * 教育工作台 - 本地模型引擎（node-llama-cpp 封装）
 *
 * 职责：在主进程加载本地 GGUF 模型，向渲染端提供流式生成能力。
 * 设计立场（与"可审计 AI"叙事一致）：
 *   1. 本地模型只做"叙述层"——把规则引擎已核实的结论改写成人话，
 *      不参与任何数字计算（数字永远由规则引擎出，可审计）；
 *   2. 完全离线：模型文件随安装包内置（extraResources）或由用户显式下载；
 *      运行期无任何自动联网行为；
 *   3. 状态机清晰可观测：idle → loading → ready / failed → generating，
 *      任何失败都带原因，渲染端据此降级回模板叙述；
 *   4. 模型可插拔：档位元数据/自动选档在 ModelRegistry，
 *      会话加载/生成/释放在 ModelSession，本引擎负责状态机与 IPC。
 *
 * 仅主进程使用（node-llama-cpp 在渲染进程会崩溃）。
 */
const path = require('path')
const fs = require('fs')
const { app } = require('electron')
const ModelRegistry = require('./ModelRegistry')
const ModelSession = require('./ModelSession')
// 模型搜索根的唯一定义在 modelManager（见下方 modelRoots 委托说明）。
// 只取函数，不构成循环依赖：modelManager 不 require 本文件。
const { modelRoots } = require('./modelManager')

const { scanTiers, autoSelectTier, getTierMeta, resolveTier, totalMemoryGB } = ModelRegistry

/** 会话实例：管理当前档位的模型加载/生成/释放 */
const session = new ModelSession()

/**
 * 模型搜索根（双源）：
 *   1. resources/models（dev 用项目根 resources，打包后用安装目录 resources）——只读随包
 *   2. userData/models（用户下载/自放的模型）——可写
 *
 * 本文件不自己实现这一份，而是委托 modelManager。原版徐工两处各写一份，且**在开发模式下
 * 给出不同答案**：一处走 `app.isPackaged ? process.resourcesPath : <项目根>/resources`，
 * 另一处走 `process.resourcesPath || ''` —— 开发模式下后者指向 electron 自带 resources、
 * 裸 node 下是 undefined（`path.join('', 'models')` 退化成相对路径）。净效果是"同一台机器上
 * 模型在哪"有两个答案：档位列表看得见随包模型，而安装状态/下载落点/删除看不见 ——
 * 删除功能正是踩在这个分歧上。现在只保留 modelManager 一处：存档位置只有一个人说了算。
 */

/** 档位偏好持久化（userData/model-pref.json） */
function prefPath() {
  try { return path.join(app.getPath('userData'), 'model-pref.json') } catch { return '' }
}
function readPref() {
  try { return JSON.parse(fs.readFileSync(prefPath(), 'utf8')) } catch { return {} }
}
function writePref() {
  try {
    fs.writeFileSync(prefPath(), JSON.stringify({ tierId: currentTierId }, null, 2), 'utf8')
  } catch (error) {
    // 写失败不阻塞切档，但必须留痕：偏好是"下次启动加载哪个档"的依据，
    // 静默失败会让用户遇到"明明切过档，重启又回去了"且查不到原因。
    console.warn('[模型] 档位偏好写入失败（下次启动可能回退到自动选档）：', error && error.message ? error.message : error)
  }
}

/**
 * 解析当前档位：优先取持久化偏好（且已安装），否则按内存自动选档。
 * 目录约定：<root>/<tier.id>/<file>。
 */
function resolveCurrentTierId() {
  const scanned = scanTiers(modelRoots())
  const pref = readPref().tierId
  if (pref && scanned.find(t => t.id === pref && t.installed)) return pref
  return autoSelectTier(scanned)
}

/** 当前档位 id（可切换并持久化） */
let currentTierId = resolveCurrentTierId()

/** 按档位解析模型文件绝对路径；找不到返回 null */
function resolveModelFile(tier) {
  for (const root of modelRoots()) {
    const p = path.join(root, tier.id, tier.file)
    if (fs.existsSync(p)) return p
  }
  return null
}

let activeController = null

let state = 'idle' // idle | loading | ready | generating | failed
let loadError = ''
let modelInfo = null

/**
 * 内置系统提示词：把"可审计 AI"立场写死在引擎层
 * （模型只能润色，不能创造事实——与渲染端 prompt 双保险）
 *
 * 第 2 条把"姓名、班级"与数字并列，是本项目相对徐工的一处**刻意加强**：
 * 徐工的结论是设备型号/数值密集（"78.5 分""5 天"），数字白名单能兜住绝大部分幻觉；
 * 而辅导员场景是**中文姓名 + 班级名密集**（"计算机1班""张伟"），这两类都不在
 * verifyNumbersSubset 的覆盖范围内 —— 0.5B 完全可能把"计算机1班"写成"计算机2班"，
 * 且数字校验、形状校验全过。prompt 层拦不住全部，但这是成本最低的一道。
 */
const SYSTEM_PROMPT = [
  '你是教育工作台内置的本地叙述助手。',
  '你的唯一任务：把用户给出的已经核实的结论，改写成 2-4 句通顺的中文，给高校辅导员看。',
  '硬性要求：',
  '1. 禁止新增任何数字、姓名、班级、日期、百分比或结论之外的事实；',
  '2. 原结论中的数字、姓名、班级必须原样保留，一字不改；',
  '3. 不得改变原结论的含义，不得输出"根据分析""综上所述"等前缀；',
  '4. 只输出改写后的文字本身。'
].join('\n')

/**
 * 组装 Qwen2.5 chat 模板（手动构造，规避 wrapper 的 eogToken 空输出问题）
 * @param {string} userPrompt 渲染端已生成的"润色指令 + 结论"
 */
function buildChatPrompt(userPrompt) {
  return [
    '<|im_start|>system\n' + SYSTEM_PROMPT + '<|im_end|>\n',
    '<|im_start|>user\n' + userPrompt + '<|im_end|>\n',
    '<|im_start|>assistant\n'
  ].join('')
}

/** 当前引擎状态（供 IPC 查询） */
function getStatus() {
  return {
    state,
    error: loadError,
    info: modelInfo,
    currentTierId,
    modelDir: modelRoots()[0] || null
  }
}

/**
 * 确保模型已加载（幂等）。
 * 返回 { ok, error?, info? }
 */
async function ensureLoaded() {
  if (state === 'ready' || state === 'generating') return { ok: true, info: modelInfo }
  if (state === 'loading') return { ok: false, error: '模型加载中，请稍候' }
  if (state === 'failed') {
    // 允许重试：清掉失败标记，重新走加载
    state = 'idle'
  }

  // 原写法是 `getTierMeta(currentTierId) || getTierMeta('light')`：把 'light' 写死之后，
  // 该档一旦被删/改名，两次 getTierMeta 都返回 null，下一行 `.id` 直接 TypeError。
  // resolveTier 改成"期望档 → 已装档里最低的那档 → 档位表第一项"，全程不写死 id。
  const tier = resolveTier(currentTierId, scanTiers(modelRoots()))
  currentTierId = tier.id
  const file = resolveModelFile(tier)

  state = 'loading'
  loadError = ''
  const started = Date.now()
  try {
    if (!file) {
      throw new Error(
        `模型文件不存在（档位：${tier.id} · ${tier.displayName}）\n` +
        `请将 GGUF 放入 resources/models/${tier.id}/ 或 userData/models/${tier.id}/，再到「本地模型」页切换。`
      )
    }

    await session.load(tier, file)

    const stat = fs.statSync(file)
    modelInfo = {
      name: tier.displayName,
      file: tier.file,
      size: stat.size,
      path: file,
      loadMs: Date.now() - started,
      tierId: tier.id,
      capabilities: tier.capabilities
    }
    state = 'ready'
    return { ok: true, info: modelInfo }
  } catch (err) {
    state = 'failed'
    loadError = err && err.message ? err.message : String(err)
    return { ok: false, error: loadError }
  }
}

/**
 * 生成文字（流式回调 onChunk）
 * @param {string} prompt
 * @param {(text: string) => void} onChunk
 * @param {AbortSignal} signal
 */
async function generate(prompt, onChunk, signal) {
  const loaded = await ensureLoaded()
  if (!loaded.ok) return { ok: false, error: loaded.error }

  state = 'generating'
  const started = Date.now()
  try {
    const built = buildChatPrompt(prompt)
    const res = await session.generate(built, onChunk, signal)
    const result = {
      ok: res.ok,
      text: res.text || '',
      elapsedMs: Date.now() - started,
      tierId: res.tierId
    }
    state = 'ready'
    return result
  } catch (err) {
    const msg = err && err.message ? err.message : String(err)
    const aborted = !!(err && (err.name === 'AbortError' || /abort/i.test(msg)))
    // 中断不视为失败：回到 ready 可继续用
    state = aborted ? 'ready' : 'failed'
    if (!aborted) loadError = msg
    return { ok: false, error: msg, aborted }
  }
}

/**
 * 取消当前生成。
 * @returns {boolean} 是否**确实中止了一次进行中的生成**
 *
 * 返回值必须可信：界面拿它决定报不报"已取消"。
 * 原先只要 `activeController` 非空就返回 true，而它只在 cancel() 里被清空 ——
 * 一次生成正常跑完之后它仍然挂着，于是用户再点一下"停止"（或者点的是上一次
 * 请求的按钮）会得到一个 abort 在已结束信号上的空操作，却照样回报"已取消"。
 * 现在生成结束即撤下 controller（见 llm:generate），这里再按 `signal.aborted`
 * 兜一层：信号已经中止过，就说明这一轮早已结束，不算取消。
 */
function cancel() {
  const controller = activeController
  if (!controller || controller.signal.aborted) {
    activeController = null
    return false
  }
  try { controller.abort() } catch { /* 忽略：abort 本身失败也不该抛给 IPC */ }
  activeController = null
  return true
}

/**
 * 列出所有档位：元数据 + 安装状态 + 当前档位
 */
function listModels() {
  const tiers = scanTiers(modelRoots())
  return {
    ok: true,
    tiers,
    current: currentTierId,
    state,
    // 本机总内存由主进程给出（界面不自己算 os 信息），并**与档位判定的口径一致**：
    // 每个档位的 memoryOk 也是用它算的（见 ModelRegistry.meetsMemory）。
    totalMemoryGB: totalMemoryGB()
  }
}

/**
 * 切换档位：**先确认目标档真的装好了** → 释放旧会话 → 加载新档 → 失败则回滚原档。
 *
 * 原实现是"先改档位 + 先落偏好 + 先释放旧会话，然后才尝试加载"（注释还写着
 * "原档已释放，但渲染层可一键切回"）。两个问题：
 *   1) 目标档没装时，旧模型已经被释放，用户什么都没得到；
 *   2) 所谓"一键切回"走的是同一条切换接口，而那个接口当时是坏的（preload 传裸字符串、
 *      这里读 payload.id），根本切不回来 —— 只能重启应用。
 * 现在改成：缺文件就不动任何状态；加载失败则把原档重新加载回来，尽力保证
 * 用户始终有一个可用的本地模型。
 */
async function switchModel(id) {
  const tier = getTierMeta(id)
  if (!tier) return { ok: false, error: `未知档位：${id}` }

  if (id === currentTierId && (state === 'ready' || state === 'generating')) {
    return { ok: true, info: modelInfo, state, current: currentTierId, switched: false }
  }

  // 前置校验：目标档的模型文件必须真的在。此步没有任何副作用，
  // 失败时直接返回、保持当前档位原样（这是"别让用户丢掉可用模型"的第一道保障）。
  const target = scanTiers(modelRoots()).find(t => t.id === id)
  if (!target || !target.installed) {
    return {
      ok: false,
      error: `档位「${tier.name}」尚未安装（缺少模型文件 ${tier.file}），已保持当前档位不变`,
      info: modelInfo,
      state,
      current: currentTierId,
      switched: false
    }
  }

  const prevTierId = currentTierId

  if (session.loaded && session.tierId !== id) {
    const released = await session.dispose()
    if (released && !released.ok) {
      // 释放失败不再静默：旧模型可能仍占着内存，日志里要能查到
      console.warn('[模型] 释放旧档会话时部分对象失败：', released.errors.join('；'))
    }
  }
  currentTierId = id
  state = 'idle'
  loadError = ''
  modelInfo = null

  const r = await ensureLoaded()

  if (!r.ok) {
    const failure = r.error || ''
    // 回滚：把档位指针改回原档，并尽力重新加载它。
    // 不这么做的话，用户会因为一次失败的切换而彻底失去本地模型能力。
    if (prevTierId && prevTierId !== id) {
      currentTierId = prevTierId
      state = 'idle'
      loadError = ''
      modelInfo = null
      await ensureLoaded() // 尽力而为；若也失败则 state=failed 且 loadError 带原因
    }
    writePref()
    return { ok: false, error: failure, info: modelInfo, state, current: currentTierId, switched: false }
  }

  // 只有真正加载成功才落偏好：偏好是"下次启动加载哪个档"的依据，
  // 写在一个跑不起来的档位上会让下次启动直接失败。
  writePref()
  return { ok: true, error: '', info: modelInfo, state, current: currentTierId, switched: true }
}

/**
 * 注册 IPC（由主进程 registerIpc 调用）
 *
 * assertTrusted 由调用方传入，本文件**不再自己复制一份**：来源校验的规则只有一处定义，
 * 复制一份就多一处会漂移的地方（徐工那份副本就是这么产生的）。忘传时启动即失败，
 * 而不是静默地跑一个没有来源校验的引擎。
 */
function registerLlmIpc({ ipcMain, assertTrusted }) {
  if (typeof assertTrusted !== 'function') {
    throw new Error('registerLlmIpc 必须传入 assertTrusted（来源校验不可省）')
  }

  ipcMain.handle('llm:status', (event) => { assertTrusted(event); return getStatus() })

  ipcMain.handle('llm:load', async (event) => {
    assertTrusted(event)
    const r = await ensureLoaded()
    return { ok: r.ok, error: r.error || '', info: modelInfo, state }
  })

  ipcMain.handle('llm:generate', async (event, payload) => {
    assertTrusted(event)

    /**
     * 兼容三种入参形状：
     *   字符串 'xxx'                                —— 最早的裸传
     *   { prompt: 'xxx', requestId }                —— 正确形状
     *   { prompt: { prompt: 'xxx', context, ... } } —— 本项目曾出现过的**双重包装**
     *      （preload 写死了 `{ prompt }`，而 Ai.vue 传进去的本身就是对象）
     * 最后一层必须下钻：否则 String(对象) 得到 '[object Object]'，模型收到垃圾输入、
     * 界面照样显示"处理完成"—— 与徐工那个"无论问什么都回同一句"是同族的静默失效。
     *
     * 另外：主进程**只接受 prompt**。context / privacyMode 一律不接受 ——
     * 脱敏必须发生在渲染层的第一层结论，主进程不应看到未脱敏名单。
     */
    const raw = typeof payload === 'string'
      ? payload
      : (payload && typeof payload.prompt === 'object' && payload.prompt !== null
        ? payload.prompt.prompt
        : (payload && payload.prompt))
    const prompt = String(raw || '').slice(0, 4000)
    if (!prompt) return { ok: false, error: '提示词为空' }

    const requestId = payload && typeof payload === 'object' ? String(payload.requestId || '') : ''

    const controller = new AbortController()
    activeController = controller

    const send = (chunk) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('llm:progress', { text: chunk, requestId })
      }
    }
    let r
    try {
      r = await generate(prompt, send, controller.signal)
    } finally {
      // 生成一结束（正常跑完／报错／被取消）就把 controller 撤下来。
      // 留着它，之后任何一次 cancel() 都会命中一个已经结束的生成并谎报"已取消"。
      if (activeController === controller) activeController = null
    }
    if (!event.sender.isDestroyed()) {
      event.sender.send('llm:done', { ...r, requestId })
    }
    return r
  })

  ipcMain.handle('llm:cancel', (event) => { assertTrusted(event); return { ok: cancel() } })

  ipcMain.handle('llm:listModels', (event) => { assertTrusted(event); return listModels() })

  ipcMain.handle('llm:switchModel', async (event, payload) => {
    assertTrusted(event)
    /**
     * 兼容两种入参形状：`{ id }` 与裸字符串 `'plus'`。
     *
     * 原来是 `String(payload && payload.id || '')`，只认对象；而 preload 传的是
     * 裸字符串，于是 `.id` 恒为 undefined → 每次都返回"缺少档位 id"，
     * **整个档位切换功能从未成功过**（本机 userData 里也从来没有 model-pref.json）。
     * preload 已按 `{ id }` 修正，这里同时兼容裸值，避免两侧契约再次漂移时又变成静默失效。
     */
    const id = typeof payload === 'string' || typeof payload === 'number'
      ? String(payload)
      : String((payload && payload.id) || '')
    if (!id) return { ok: false, error: '缺少档位 id' }
    return switchModel(id)
  })
}

/**
 * 安装/启动自检（环境变量 EDU_LLM_VERIFY=1 触发）：
 * 加载模型 + 生成一次测试文本 + 校验数字不变量，结果写入 userData/llm-verify.json。
 * 正式交付功能：安装后首次启动可做健康自检；也用于自动化验证打包产物。
 *
 * 这也是验证"打包后 node-llama-cpp 原生二进制是否真的可用"的唯一手段 ——
 * 开发机 node_modules 完整、永远复现不了打包缺失。
 */
async function runSelfVerify() {
  const result = {
    at: new Date().toISOString(),
    state: 'pending',
    ok: false,
    faithful: false,
    loadMs: null,
    generateMs: null,
    text: '',
    error: '',
    tierId: currentTierId
  }
  try {
    const t0 = Date.now()
    const loaded = await ensureLoaded()
    result.loadMs = Date.now() - t0
    if (!loaded.ok) {
      result.state = 'failed'
      result.error = loaded.error || '模型加载失败'
    } else {
      // 教育域样例：同时压数字不变量（42/6/2/4/15/3/76.4/88）与姓名/班级保真（计算机1班）
      const conclusion = '【计算机1班】共 42 人，重点关注 6 人（一级 2 人、二级 4 人），本月谈话 15 人次，逾期任务 3 项，上学期平均得分率 76.4%，及格率 88%。'
      const tg = Date.now()
      const r = await generate(buildNarrateTestPrompt(conclusion), null, new AbortController().signal)
      result.generateMs = Date.now() - tg
      if (!r.ok) {
        result.state = 'failed'
        result.error = r.error || '生成失败'
      } else {
        // 清洗 0.5B 常见序号化输出（(1)(2)… / 要点X… / 编号循环），再校验数字不变量
        const text = normalizeNarrated(r.text)
        const src = new Set((conclusion.match(/-?\d+(?:\.\d+)?/g) || []))
        const gen = new Set((text.match(/-?\d+(?:\.\d+)?/g) || []))
        const violated = [...gen].filter((n) => !src.has(n))
        result.state = 'ready'
        // ok = 链路健康（加载 + 非空生成），是安装验收口径
        result.ok = text.length > 0
        // faithful = 数字保真（尽力而为；0.5B 偶发幻觉时由叙述层自动回退，不阻断产品）
        result.faithful = violated.length === 0
        result.text = text
        if (!result.ok) result.error = '生成文本为空'
        else if (!result.faithful) result.error = `数字保真未达标（模型新造数字：${violated.join(',')}，叙述层将自动回退规则叙述）`
      }
    }
  } catch (err) {
    result.state = 'failed'
    result.error = err && err.message ? err.message : String(err)
  }
  try {
    const out = path.join(app.getPath('userData'), 'llm-verify.json')
    fs.writeFileSync(out, JSON.stringify(result, null, 2), 'utf8')
  } catch (err) {
    result.error += `（写验证文件失败：${err.message}）`
  }
  return result
}

function buildNarrateTestPrompt(conclusion) {
  return [
    '你是教育工作台的数据叙述助理。请把下面这段已经核实的结论，逐条复述要点，改写成几句通顺的中文说明，给高校辅导员看。',
    '要求：只润色表达、逐条复述，禁止新增、删减或改写任何数字、姓名、班级、日期、比例等事实；原结论中的数字与姓名必须原样保留。',
    '重要：不要使用任何序号、编号或项目符号（如 加括号的编号、第一、其一），直接按要点自然连成通顺的话。',
    '重要：不要提到原结论中没有的任何学生、班级或数值。',
    '原结论如下：',
    conclusion
  ].join('\n')
}

/** 与渲染进程 narrateValidators.normalizeNarrated 一致：剥 prompt 复读、序号与循环，压缩空白 */
function normalizeNarrated(text) {
  const s = String(text || '')
  const echoIdx = s.lastIndexOf('改写结果')
  const body = echoIdx >= 0 ? s.slice(echoIdx + 4) : s
  return dedupeLoop(body)
    .replace(/[（(]\s*\d+\s*[)）]/g, '')
    .replace(/(要点[一二三四五六七八九十\d]+|第[一二三四五六七八九十\d]+[点项])[：:，,、\s]*/g, '')
    .replace(/[一二三四五六七八九十]{1,3}[、.．]/g, '')
    .replace(/(^|[：:，,、\n])\s*\d+[.．、]\s*/g, '$1')
    .replace(/(要点如下|口语化的中文说明|改写结果)[：:，,]?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 压缩 0.5B 常见的循环重复输出：找到首个长句的第二次出现位置并截断 */
function dedupeLoop(text) {
  const t = String(text || '').trim()
  if (t.length <= 60) return t
  const firstClause = t.slice(0, 40)
  const secondIdx = t.indexOf(firstClause, 20)
  if (secondIdx > 20) return t.slice(0, secondIdx).trim()
  return t
}

/**
 * 退出前释放模型会话。
 *
 * ModelSession 的注释一直写着"切档/退出前调用"，但主进程此前只挂了
 * window-all-closed → app.quit()，**退出路径从来没有人调用过它**，
 * 旧模型的 context/mmap 只能等进程结束由系统回收。这里补上，
 * 并把失败汇总成日志（不再静默）。
 */
async function disposeSession() {
  if (!session.loaded) return { ok: true, errors: [] }
  const r = await session.dispose()
  state = 'idle'
  modelInfo = null
  if (r && !r.ok) {
    console.warn('[模型] 退出时释放会话部分失败：', r.errors.join('；'))
  }
  return r || { ok: true, errors: [] }
}

/**
 * 「删除下载副本」之前的释放钩子 —— 由 modelManager.deleteModel 在 rmSync **之前**调用。
 *
 * 为什么必须有这一步：llama.cpp 会把 GGUF 内存映射进进程，文件仍被映射时 Windows 上
 * 删除必然失败，报 `EPERM, Permission denied`。只要会话不先释放，"删除模型"就永远失败，
 * 且失败发生在 fs 层，界面只能显示一句"删除失败"，看不出是模型还在内存里。
 *
 * 与 disposeSession 的分工：那个是**退出路径**（不碰档位指针，进程都要结束了）；
 * 这个是**删除路径**，必须顺带把指针挪到"删完之后仍然存在的档位"上，
 * 否则删除当前档位后 currentTierId 会指向一个不存在的档位。
 *
 * @param {string} id 即将被删除下载副本的档位
 * @param {{willRemain?: boolean}} opts willRemain=true 表示删掉这份副本后该档位**依然可用**
 *        （随包里还有一份只读副本）——此时只需卸载，指针不用动。
 * @returns {Promise<{released:boolean, ok:boolean, current:string|null, wasCurrent:boolean}>}
 */
async function releaseTierForRemoval(id, { willRemain = false } = {}) {
  const wasCurrent = currentTierId === id
  let released = false
  let ok = true

  // 加载中的会话如果就是这一档，它映射的正是即将被删的那个文件 —— 必须先卸载。
  if (session.loaded && session.tierId === id) {
    const r = await session.dispose()
    released = true
    if (r && !r.ok) {
      // 释放失败不再静默：文件可能仍被占用，调用方要靠这个结果如实告诉用户
      ok = false
      console.warn('[模型] 删除档位前释放会话部分失败（文件可能仍被占用）：', r.errors.join('；'))
    }
    state = 'idle'
    modelInfo = null
    loadError = ''
  }

  // 随包副本还在 → 档位没有消失，指针原地不动，下次生成会自动从只读那份重新加载。
  if (willRemain) return { released, ok, current: currentTierId, wasCurrent }

  let current = currentTierId
  if (wasCurrent) {
    // 重选档位必须按"删完之后仍然在的档位"来算，两处都不能省：
    //   · 不能直接用 scanTiers(modelRoots()) 的结果 —— 此刻文件还在磁盘上，被删的档位仍报 installed；
    //   · 不能把过滤后的数组原样交给 autoSelectTier —— 它在"一个都没装"时也会返回一个
    //     档位 id（见 ModelRegistry 注释），于是指针又回到刚被删掉的档位上。
    const remaining = scanTiers(modelRoots()).filter(t => t.installed && t.id !== id)
    current = remaining.length ? autoSelectTier(remaining) : null
    currentTierId = current
    state = 'idle'
    loadError = ''
    modelInfo = null
    // 指针变了就要落盘：偏好是"下次启动加载哪个档"的依据，留着旧值会让下次启动
    // 直接去加载一个已经不存在的档位。
    writePref()
  }
  return { released, ok, current, wasCurrent }
}

module.exports = {
  registerLlmIpc,
  getStatus,
  ensureLoaded,
  runSelfVerify,
  listModels,
  switchModel,
  disposeSession,
  releaseTierForRemoval
}
