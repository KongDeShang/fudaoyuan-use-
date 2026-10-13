import { describe, it, expect, afterEach, vi } from 'vitest'
import http from 'http'
import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'

/**
 * 下载器里两条**只会以"卡死/静默降级"形式出现**的缺陷（缺陷清单第 9 条）：
 *
 *   ① 302 跟随不校验落点 —— 链路上任何人都能改跳转头，把 https 的下载
 *      悄悄引到 http（或别的协议）上去，写进磁盘的那几百兆全程明文。
 *   ② `fs.renameSync` 裸调用 —— 它抛出在 `out.end()` 的异步回调里，异常回不到
 *      外面那个 PromiseExecutor，于是 resolve/reject 再也不会被调用：下载器
 *      永久停在"正在下载 99%"，`currentDownload` 一直占着，之后每一次点下载
 *      都只得到「已有模型正在下载，请稍候」，只能重启应用。
 *
 * 两条的共同点是**当场看不出来**：①要等到出事才知道，②是"看起来还在跑"。
 * 所以这里一条判规则、一条判"Promise 必须有个结局"。
 *
 * `modelManager` 顶层 require('electron')，用空壳替掉（app.getPath 是调用时
 * 才用，而且本文件自己给路径，不走 modelRoots）。
 */
vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: false },
  shell: { openPath: () => {} }
}))

const { _downloadOne, _resolveRedirectTarget } = await import('../src/main/llm/modelManager.js')

// ---------------------------------------------------------------------------
// ① 跳转落点校验
// ---------------------------------------------------------------------------

describe('302 跟随的落点校验', () => {
  it('https → https 正常放行（HF / 魔搭都是跳到自家 CDN，不能被误伤）', () => {
    expect(_resolveRedirectTarget('https://cdn.example.com/a.gguf', 'https://hf-mirror.com/x'))
      .toBe('https://cdn.example.com/a.gguf')
  })

  it('相对跳转按 base 解析后照常放行', () => {
    expect(_resolveRedirectTarget('/files/a.gguf', 'https://hf-mirror.com/repo/x'))
      .toBe('https://hf-mirror.com/files/a.gguf')
  })

  it('**https → http 一律拒绝**：跳转头在链路上可改，落地就是明文几百兆', () => {
    expect(() => _resolveRedirectTarget('http://evil.example.com/a.gguf', 'https://hf-mirror.com/x'))
      .toThrow(/https 跳到了 http/)
  })

  it('http → http 不拦（本来就没有可降级的加密；本地/内网源也走这条）', () => {
    expect(_resolveRedirectTarget('http://127.0.0.1:8080/a.gguf', 'http://127.0.0.1:9999/x'))
      .toBe('http://127.0.0.1:8080/a.gguf')
  })

  it('非 http(s) 协议一律拒绝（file: / data: / ftp: 不是"下载"）', () => {
    for (const u of ['file:///C:/windows/system32/x.gguf', 'data:application/octet-stream;base64,AAAA', 'ftp://h/a']) {
      expect(() => _resolveRedirectTarget(u, 'https://hf-mirror.com/x'), u).toThrow(/不支持的协议/)
    }
  })

  it('解析不了的 location 报错，而不是当成正常跳转', () => {
    expect(() => _resolveRedirectTarget('http://[', 'https://hf-mirror.com/x')).toThrow(/无法解析/)
  })
})

// ---------------------------------------------------------------------------
// ② 下载必须有个结局（真起一个本地 HTTP 服务，走完整条下载链路）
// ---------------------------------------------------------------------------

const tmpDirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-dl-'))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) { /* Windows 上删不掉就留着 */ }
  }
})

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

/**
 * 起一个本地 http 服务，返回 { url, close }。
 * @param {Buffer|((req,res)=>void)} body 固定字节，或自己处理请求（用来造 302）
 */
function serve(body) {
  return new Promise((resolve) => {
    const handler = typeof body === 'function'
      ? body
      : (req, res) => {
        // 只服务整文件（206 那条路另有用例覆盖，这里不需要）
        res.writeHead(200, {
          'content-length': String(body.length),
          'content-type': 'application/octet-stream'
        })
        res.end(body)
      }
    const server = http.createServer(handler)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({ url: `http://127.0.0.1:${port}/model.gguf`, close: () => new Promise(r => server.close(r)) })
    })
  })
}

/**
 * 给一个"再怎么等也不会变"的等待加个上限，好在卡死时说得出话。
 *
 * ⚠️ 调用时传的 label **不能包含断言要匹配的字眼**。第一版这里给
 * renameSync 那条传的是「落盘失败的下载」，而断言是 `/落盘失败/` ——
 * 于是超时那条消息自己就把断言满足了：修复撤掉以后用例照样绿，
 * 消融白跑（撤掉修复、跑出 8 秒超时、然后"通过"）。判据和"用来判断的措辞"
 * 撞车，是这类兜底计时器最容易踩的坑。
 */
function withDeadline(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error(`永久卡死：${label}（${ms}ms 内 Promise 从未 settle）`)), ms))
  ])
}

describe('下载完成的落盘', () => {
  it('正常下载 + 校验通过 → 落盘、.part 消失', async () => {
    const body = Buffer.from('这是一个假的 gguf 内容'.repeat(100))
    const srv = await serve(body)
    const dir = tmpDir()
    const dest = path.join(dir, 'light', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    try {
      const r = await withDeadline(
        _downloadOne(srv.url, dest, { expectedSha: sha256(body), retries: 1 }),
        8000, '正常下载'
      )
      expect(r.ok).toBe(true)
      expect(r.sha256).toBe(sha256(body))
      expect(fs.readFileSync(dest, 'utf8')).toBe(body.toString('utf8'))
      expect(fs.existsSync(dest + '.part')).toBe(false)
    } finally {
      await srv.close()
    }
  })

  /**
   * 规则本身单测过了，这里要证明它**真的接在跟随重定向那一步上** ——
   * 抽了个函数出来却没人调用，是这类修复最常见的失败形态。
   * 用本地 http 服务回一个 `location: file:///…` 的 302，走完整条
   * resolveWithRedirects → downloadAttempt → downloadOne。
   */
  it('跳转被改到 file: 时下载当场失败，而不是跟着走', async () => {
    const srv = await serve((req, res) => {
      res.writeHead(302, { location: 'file:///C:/windows/win.ini' })
      res.end()
    })
    const dir = tmpDir()
    const dest = path.join(dir, 'light', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    try {
      await expect(
        withDeadline(_downloadOne(srv.url, dest, { retries: 1 }), 8000, '跳转到 file:')
      ).rejects.toThrow(/不支持的协议/)
    } finally {
      await srv.close()
    }
  })

  it('**renameSync 失败时 Promise 必须 reject，不能把下载器永远吊着**', { timeout: 15000 }, async () => {
    // 让改名失败：destFile 位置上放一个**目录**。rename(文件 → 目录) 在
    // Windows 与 POSIX 上都报错，而且是真机上会遇到的同类（目标被占 / 无权）。
    const body = Buffer.from('gguf'.repeat(50))
    const srv = await serve(body)
    const dir = tmpDir()
    const dest = path.join(dir, 'light', 'x.gguf')
    fs.mkdirSync(dest, { recursive: true })   // ← 同名目录：改名必失败

    try {
      await expect(
        withDeadline(
          _downloadOne(srv.url, dest, { expectedSha: sha256(body), retries: 1 }),
          8000, '这条下载的结局'
        )
      ).rejects.toThrow(/落盘失败[\s\S]*请重试/)
    } finally {
      await srv.close()
    }
  })

  it('SHA 不符时删掉残档并 reject（原有行为不许被上面的改动带坏）', async () => {
    const body = Buffer.from('真正的模型内容')
    const srv = await serve(body)
    const dir = tmpDir()
    const dest = path.join(dir, 'light', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    try {
      await expect(
        withDeadline(
          _downloadOne(srv.url, dest, { expectedSha: 'f'.repeat(64), retries: 1 }),
          8000, 'SHA 不符'
        )
      ).rejects.toThrow(/SHA-256 校验失败/)
      expect(fs.existsSync(dest + '.part')).toBe(false)
      expect(fs.existsSync(dest)).toBe(false)
    } finally {
      await srv.close()
    }
  })
})

// ---------------------------------------------------------------------------
// F7：下载取消
// ---------------------------------------------------------------------------

describe('下载取消（F7）', () => {
  it('shouldStop 命中时 downloadOne 立刻抛 CANCELED，不进重试也不换源', async () => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'content-length': 1000 })
      res.write(Buffer.alloc(500))
      // 剩下的字节故意不发：等取消来收尸
    })
    await new Promise((r) => srv.listen(0, r))
    try {
      const dest = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dl-cancel-')), 'm.gguf')
      await expect(_downloadOne(`http://127.0.0.1:${srv.address().port}/f`, dest, {
        retries: 3,
        shouldStop: () => true   // 一上来就"已取消"
      })).rejects.toMatchObject({ code: 'CANCELED' })
    } finally {
      srv.close()
    }
  })

  it('shouldStop 在流中途命中：就地掐断且 .part 保留（断点续传的起点）', async () => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'content-length': 100000 })
      // 持续吐数据：shouldStop 是在客户端 data 事件里查的，服务端不发新数据就永远轮不到它
      const iv = setInterval(() => {
        try { res.write(Buffer.alloc(1000)) } catch (_) { clearInterval(iv) }
      }, 20)
      res.on('close', () => clearInterval(iv))
    })
    await new Promise((r) => srv.listen(0, r))
    try {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-mid-'))
      const dest = path.join(dir, 'm.gguf')
      let stopped = false
      const p = _downloadOne(`http://127.0.0.1:${srv.address().port}/f`, dest, {
        retries: 1,
        shouldStop: () => stopped
      })
      // 等 .part 真的收到一点字节，再发出取消
      await vi.waitFor(() => expect(fs.existsSync(dest + '.part') && fs.statSync(dest + '.part').size > 0).toBe(true))
      stopped = true
      await expect(p).rejects.toMatchObject({ code: 'CANCELED' })
      // 取消 ≠ 作废：.part 留在磁盘上，下次下载接着它续
      expect(fs.existsSync(dest + '.part')).toBe(true)
      expect(fs.existsSync(dest)).toBe(false)  // 完整文件不该出现
    } finally {
      srv.close()
    }
  })
})

// ---------------------------------------------------------------------------
// S8：完整 .part 的死档、Range 被忽略、体积失控
// ---------------------------------------------------------------------------

/**
 * 审计 S8。三条都属于"**只会以卡死/白下几百兆的形式出现**"：
 *
 *   ① `.part` 已经是完整的（SHA 过了但 rename 失败 / 进程在 end 与 rename 之间退出），
 *      下一轮拿**全长**当 Range 起点 → 服务端 416 → 三个源 × 三次重试全是 416 →
 *      **这个档位再也下不下来**（安装包不带模型，下载是唯一途径）；
 *   ② 服务端忽略 Range 回了 200 全量，而写流固定 `flags:'a'` → 接在已有字节后面，
 *      内容重复、摘要必然不符（自愈，但白下一整份，最大 4.7GB）；
 *   ③ 体积没有上限：源站/镜像异常时会一直写到磁盘满，失败要到最后的 SHA 才暴露。
 */
describe('S8：完整 .part / 416 / 忽略 Range / 体积上限', () => {
  it('**完整的 .part 直接被收编**：不花一次请求就把最后一个字节的活补上', async () => {
    const body = Buffer.from('早已下完但没来得及改名'.repeat(80))
    let hits = 0
    const srv = await serve((req, res) => { hits++; res.writeHead(500); res.end() })
    const dir = tmpDir()
    const dest = path.join(dir, 'strong', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    // 模拟"下完了、SHA 也过了、rename 没成功"留下的残档
    fs.writeFileSync(dest + '.part', body)
    try {
      const r = await withDeadline(
        _downloadOne(srv.url, dest, { expectedSha: sha256(body), expectedBytes: body.length, retries: 1 }),
        8000, '完整残档的收编'
      )
      expect(r.ok).toBe(true)
      expect(r.sha256).toBe(sha256(body))
      expect(fs.readFileSync(dest)).toEqual(body)
      expect(fs.existsSync(dest + '.part')).toBe(false)
      expect(hits, '完整的残档不该再去请求一次').toBe(0)
    } finally {
      await srv.close()
    }
  })

  it('完整但**内容不对**的 .part → 删掉重下，不拿它当起点', async () => {
    const body = Buffer.from('真正的模型内容'.repeat(50))
    const junk = Buffer.alloc(body.length, 7)   // 一样长、内容全错
    let rangeHeader = null
    const srv = await serve((req, res) => {
      rangeHeader = req.headers.range || null
      res.writeHead(200, { 'content-length': String(body.length) })
      res.end(body)
    })
    const dir = tmpDir()
    const dest = path.join(dir, 'strong', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest + '.part', junk)
    try {
      const r = await withDeadline(
        _downloadOne(srv.url, dest, { expectedSha: sha256(body), expectedBytes: body.length, retries: 1 }),
        8000, '残档内容不符'
      )
      expect(r.ok).toBe(true)
      expect(fs.readFileSync(dest)).toEqual(body)
      // 长度够但摘要不符 ⇒ 起点归零，而不是从 junk 的长度接着要
      expect(rangeHeader).toBe('bytes=0-')
    } finally {
      await srv.close()
    }
  })

  it('**服务端回 416 时从 0 重来**，而不是把这个档位彻底卡死', async () => {
    const body = Buffer.from('模型内容'.repeat(200))
    const seenRanges = []
    const srv = await serve((req, res) => {
      const range = req.headers.range || ''
      seenRanges.push(range)
      // 起点 > 0 一律 416（模拟"我们的起点超出文件长度"）
      if (range && range !== 'bytes=0-') {
        res.writeHead(416, { 'content-range': `bytes */${body.length}` })
        res.end()
        return
      }
      res.writeHead(200, { 'content-length': String(body.length) })
      res.end(body)
    })
    const dir = tmpDir()
    const dest = path.join(dir, 'plus', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    // 一段比目标文件还长的残档（会被服务端判 416）
    fs.writeFileSync(dest + '.part', Buffer.alloc(body.length + 500, 3))
    try {
      const r = await withDeadline(
        _downloadOne(srv.url, dest, { expectedSha: sha256(body), expectedBytes: body.length, retries: 1 }),
        8000, '416 之后重来'
      )
      expect(r.ok).toBe(true)
      expect(fs.readFileSync(dest)).toEqual(body)
      // 第一次带的是超出长度的起点，第二次必须归零
      expect(seenRanges.some(x => x === 'bytes=0-')).toBe(true)
    } finally {
      await srv.close()
    }
  })

  it('服务端忽略 Range 回 200 全量 → **从 0 重写**，不接在残档后面', async () => {
    const body = Buffer.from('完整内容'.repeat(120))
    const srv = await serve((req, res) => {
      // 无视 Range，永远回整份（200）
      res.writeHead(200, { 'content-length': String(body.length) })
      res.end(body)
    })
    const dir = tmpDir()
    const dest = path.join(dir, 'plus', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest + '.part', Buffer.from('半截残档'))
    try {
      const r = await withDeadline(
        _downloadOne(srv.url, dest, { expectedSha: sha256(body), expectedBytes: body.length, retries: 1 }),
        8000, '忽略 Range'
      )
      expect(r.ok).toBe(true)
      // 追加写的话这里会是「半截残档 + 完整内容」，摘要必然不符
      expect(fs.readFileSync(dest)).toEqual(body)
    } finally {
      await srv.close()
    }
  })

  it('体积失控（源站吐了远超预期的东西）→ 中止并删残档，而不是写到磁盘满', async () => {
    const expected = 1024
    const srv = await serve((req, res) => {
      res.writeHead(200, { 'content-length': String(expected + 4 * 1024 * 1024) })
      // 持续吐 2MB+：超过 expected + 1MB 的上限就应当被掐断
      const iv = setInterval(() => {
        try { res.write(Buffer.alloc(64 * 1024)) } catch (_) { clearInterval(iv) }
      }, 5)
      res.on('close', () => clearInterval(iv))
    })
    const dir = tmpDir()
    const dest = path.join(dir, 'light', 'x.gguf')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    try {
      await expect(
        withDeadline(
          _downloadOne(srv.url, dest, { expectedBytes: expected, retries: 1 }),
          8000, '体积异常'
        )
      ).rejects.toThrow(/体积异常/)
      expect(fs.existsSync(dest + '.part'), '失控的残档不该留在磁盘上').toBe(false)
    } finally {
      await srv.close()
    }
  })
})
