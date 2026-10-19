import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createRequire } from 'module'
import fs from 'fs'
import os from 'os'
import path from 'path'

/**
 * 主进程生成的**并发与取消**（审查 C1）。
 *
 * 修之前的三个毛病，都在这一份用例里钉住：
 *   1. 没有并发守卫 —— `activeController` 是个单槽，第二次 llm:generate 直接覆盖它，
 *      单会话的 llama 上下文被两条 generateCompletion 轮流用；
 *   2. `cancel()` 因此只能命中后注册的那一条，前一条**永远停不下来**，
 *      而且它照样会走到 llm:done，看起来像正常结束；
 *   3. `switchModel` 会把正在被这次生成使用的会话 dispose 掉，报出来的错
 *      "模型加载失败"，离真正的原因（我刚切了档）很远。
 *
 * ── 为什么要用 require.cache 预填，而不是 vi.mock ──
 * 主进程这几个文件是 CJS，被 `require()` 加载，而 **vi.mock 拦不住 require**：
 * 实测 `require('electron')` 在 vitest 下拿到的仍是真实包导出的那个字符串路径，
 * `app` 是 undefined（现有几份测试里的 `vi.mock('electron')` 因此从来没有生效过，
 * 它们只是恰好没走到 `app.isPackaged` 那一步 —— 本用例要走到）。
 * 预填 `require.cache[<解析后的绝对路径>]` 是原生 require 认的做法，实测可行，
 * 而且只替掉两个模块：搜索根（否则会去扫真实的 resources/）与模型会话（否则会真加载 llama.cpp）。
 * 状态机、IPC 形状、取消语义全是 llmEngine 与 ModelSession 的真实代码。
 */

const req = createRequire(import.meta.url)
const projectRoot = process.cwd()

/** 只装了一个档位的假搜索根；真正的 GGUF 不存在，用同名空文件顶替 */
let tmpRoot = ''
const TIER_FILE = 'qwen2.5-0.5b-instruct-q4_k_m.gguf'

/** 由测试控制的"这次生成什么时候结束" */
let pendingResolve = null
/** 每一次 generateCompletion 的入参（prompt 是组装好的 chat 模板） */
const generateCalls = []
/** 真实 ModelSession 的替代品：只保留 llmEngine 用到的那几个成员 */
const sessionCalls = { load: [], dispose: 0 }

class FakeModelSession {
  constructor() {
    this.loaded = false
    this.tierId = null
  }

  async load(tier) {
    sessionCalls.load.push(tier.id)
    this.loaded = true
    this.tierId = tier.id
    return { ok: true, tierId: tier.id }
  }

  /**
   * 不自己结束：把 resolve 交出去，测试来决定"跑完"还是"被取消"。
   * 只有让第一条真的挂着，才谈得上并发与取消。
   */
  generate(prompt, onChunk, signal, opts = {}) {
    generateCalls.push({ prompt, signal, opts })
    return new Promise((resolve, reject) => {
      pendingResolve = (text = '本月谈话 7 人次。') => resolve({ ok: true, text, tierId: this.tierId })
      const abort = () => {
        const err = new Error('生成已被取消')
        err.name = 'AbortError'
        reject(err)
      }
      if (!signal) return
      if (signal.aborted) abort()
      else signal.addEventListener('abort', abort)
    })
  }

  async dispose() {
    sessionCalls.dispose += 1
    this.loaded = false
    this.tierId = null
    return { ok: true, errors: [] }
  }
}

/** 把假模块塞进原生 require 的缓存（见文件头说明） */
function seed(absPath, exports) {
  req.cache[absPath] = { id: absPath, filename: absPath, loaded: true, exports }
}

let engine = null
const handlers = new Map()
let sent = []

/** 走真正的注册口，调用形状与渲染端一致 */
const call = (channel, payload) => handlers.get(channel)(
  { sender: { isDestroyed: () => false, send: (c, d) => sent.push({ channel: c, data: d }) } },
  payload
)

/** 等主进程内部的 promise 链跑完（一次生成从挂起到收尾跨了多个 tick） */
const tick = (n = 6) => new Promise(resolve => {
  let left = n
  const step = () => (left-- > 0 ? setImmediate(step) : resolve())
  setImmediate(step)
})

const seeded = []

beforeAll(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-llm-'))
  const lightDir = path.join(tmpRoot, 'light')
  fs.mkdirSync(lightDir, { recursive: true })
  // 文件名必须与档位表一致：resolveModelFile 是按 <root>/<id>/<file> 拼的
  fs.writeFileSync(path.join(lightDir, TIER_FILE), 'not a real gguf')

  const electrons = req.resolve('electron')
  const modelManager = path.join(projectRoot, 'src/main/llm/modelManager.js')
  const modelSession = path.join(projectRoot, 'src/main/llm/ModelSession.js')
  seed(electrons, {
    app: { getPath: () => tmpRoot, isPackaged: false },
    shell: {}
  })
  // 不替搜索根的话，modelRoots() 会去读真实 resources/ 并撞上 app.isPackaged
  seed(modelManager, { modelRoots: () => [tmpRoot] })
  seed(modelSession, FakeModelSession)
  seeded.push(electrons, modelManager, modelSession)

  engine = await import('../src/main/llm/llmEngine.js')
  engine.registerLlmIpc({ ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) }, assertTrusted: () => {} })
})

afterAll(() => {
  // 撤掉预填：同进程里其它测试文件可能真的要 require 这些模块（vitest 的
  // 模块隔离按文件算，但 require.cache 是进程级的，不留垃圾。）
  for (const p of seeded) delete req.cache[p]
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }) } catch { /* 临时目录，删不掉也不影响 */ }
})

describe('llmEngine —— 生成的并发守卫', () => {
  it('第二条生成被挡下，且**根本没有进到模型**里', async () => {
    generateCalls.length = 0
    const first = call('llm:generate', { prompt: '第一句', requestId: 'r1' })
    await tick()

    const second = await call('llm:generate', { prompt: '第二句', requestId: 'r2' })
    expect(second.ok).toBe(false)
    expect(second.busy).toBe(true)
    expect(second.error).toContain('一次只能处理一条')
    // 关键：不是"两条都跑、只是后一条报错"，而是后一条连 generate 都没碰到
    expect(generateCalls).toHaveLength(1)
    expect(generateCalls[0].prompt).toContain('第一句')

    pendingResolve()
    expect((await first).ok).toBe(true)
  })

  it('被挡下的那条不改状态、不发 llm:done（不会装成正常结束）', async () => {
    sent = []
    const first = call('llm:generate', { prompt: '第一句' })
    await tick()
    await call('llm:generate', { prompt: '第二句' })

    expect((await call('llm:status')).state).toBe('generating')
    expect(sent.filter(s => s.channel === 'llm:done')).toHaveLength(0)

    pendingResolve()
    await first
    expect(sent.filter(s => s.channel === 'llm:done')).toHaveLength(1)
  })

  it('上一条跑完之后下一条照常放行（守卫不是"一档只能生成一次"）', async () => {
    const a = call('llm:generate', { prompt: '甲' })
    await tick()
    pendingResolve('甲的结果')
    expect((await a).text).toBe('甲的结果')

    const b = call('llm:generate', { prompt: '乙' })
    await tick()
    pendingResolve('乙的结果')
    expect((await b).ok).toBe(true)

    const empty = await call('llm:generate', { prompt: '' })
    expect(empty.ok).toBe(false)
    // 空提示词走的是参数校验那条分支，不该被误报成 busy（渲染端要分开处理）
    expect(empty.busy).toBeUndefined()
  })

  it('noThink 走快速模式：提示词带 /no_think，且不再注入思考标记', async () => {
    generateCalls.length = 0
    const fast = call('llm:generate', { prompt: '快速回答', noThink: true })
    await tick()
    expect(generateCalls[0].prompt).toContain('快速回答')
    expect(generateCalls[0].prompt).toContain('/no_think')
    expect(generateCalls[0].prompt).not.toContain('<|thinking_start|>')
    expect(generateCalls[0].opts.noThink).toBe(true)
    pendingResolve('快速结果')
    expect((await fast).ok).toBe(true)

    const normal = call('llm:generate', { prompt: '正常思考' })
    await tick()
    expect(generateCalls[1].prompt).toContain('<|thinking_start|>')
    expect(generateCalls[1].prompt).not.toContain('/no_think')
    expect(generateCalls[1].opts.noThink).toBe(false)
    pendingResolve('正常结果')
    expect((await normal).ok).toBe(true)
  })
})

describe('llmEngine —— 取消', () => {
  it('真的中止了进行中的那条，并如实回 true', async () => {
    const first = call('llm:generate', { prompt: '要取消的一句' })
    await tick()

    expect(await call('llm:cancel')).toEqual({ ok: true })

    const r = await first
    expect(r.aborted).toBe(true)
    expect(r.ok).toBe(false)
  })

  it('没有生成在跑时 cancel 回 false —— 界面才不会谎报「已取消」', async () => {
    expect(await call('llm:cancel')).toEqual({ ok: false })
  })

  it('同一条不会被报两次取消', async () => {
    const first = call('llm:generate', { prompt: '再取消一次' })
    await tick()
    expect(await call('llm:cancel')).toEqual({ ok: true })
    expect(await call('llm:cancel')).toEqual({ ok: false })
    await first
  })

  it('cancel 回话之后立刻重发，不会被并发守卫挡住', async () => {
    generateCalls.length = 0
    const first = call('llm:generate', { prompt: '先起一条' })
    await tick()
    // 关键：这个 await 不只是"发出了 abort"，而是等引擎真的空出来
    expect(await call('llm:cancel')).toEqual({ ok: true })
    await first

    const next = call('llm:generate', { prompt: '马上重发' })
    await tick()
    expect(generateCalls).toHaveLength(2)
    expect(generateCalls[1].prompt).toContain('马上重发')

    pendingResolve('重发的结果')
    expect((await next).ok).toBe(true)
  })
})

describe('llmEngine —— 生成中不许切档 / 删档', () => {
  it('生成中切档被拒绝，档位指针不动，状态仍是 generating', async () => {
    const first = call('llm:generate', { prompt: '生成中' })
    await tick()

    const before = await call('llm:status')
    const r = await call('llm:switchModel', { id: 'strong' })
    expect(r.ok).toBe(false)
    expect(r.switched).toBe(false)
    expect(r.error).toContain('正在生成')
    expect(r.current).toBe(before.currentTierId)
    expect((await call('llm:status')).state).toBe('generating')

    pendingResolve()
    await first
  })

  it('生成结束后切档恢复可用（守卫是「此刻在跑」，不是永久开关）', async () => {
    const first = call('llm:generate', { prompt: '跑完再说' })
    await tick()
    pendingResolve()
    await first

    // 同一档位：走的是"已在当前档"的早返回；能返回 ok 就说明守卫已经松开
    const cur = (await call('llm:status')).currentTierId
    const r = await call('llm:switchModel', { id: cur })
    expect(r.ok).toBe(true)
    expect(r.switched).toBe(false)
  })

  it('删档前先中止生成，再释放会话（文件要能解除映射）', async () => {
    sessionCalls.dispose = 0
    const first = call('llm:generate', { prompt: '正在用这个档' })
    await tick()

    const r = await engine.releaseTierForRemoval('light', { willRemain: true })
    expect(r.aborted).toBe(true)
    expect(r.released).toBe(true)
    expect(sessionCalls.dispose).toBe(1)
    // 生成收到的是中断，而不是"模型加载失败"那种假故障
    expect((await first).aborted).toBe(true)
  })
})
