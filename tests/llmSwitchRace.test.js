import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createRequire } from 'module'
import fs from 'fs'
import os from 'os'
import path from 'path'

/**
 * 审计 M17：`switchModel` 的**串行队列**。
 *
 * `doSwitchModel` 里两次 await（先释放旧会话、再加载新档），而 `isGenerating()`
 * 只挡得住"生成中"，挡不住两次切档互相插队 —— 渲染层连点两个档位就能复现。
 * 原先的坏结局（三个地方各说各的）：
 *   · session 里加载的是**后点**的那一档；
 *   · `currentTierId` 被前一次的回滚分支改回**旧档**；
 *   · `model-pref.json` 也被那次回滚写成旧档 —— 下次启动加载的又是另一个。
 * 三者互不一致，而界面上没有任何一处会报错。
 *
 * ── 为什么单开一个文件 ──
 * `tests/llmEngineConcurrency.test.js` 那份夹具只装了一个档位（切档根本走不到加载），
 * 而且它的假会话是"立刻返回"的。这里要的是**两个已装档位** + 一个会让出 tick 的
 * `load`（把插队窗口撑开），所以另起一份，省得改动那份已经绿了的夹具。
 * 预填 `require.cache` 而不是 `vi.mock` 的原因见那份文件头（vi.mock 拦不住 require）。
 */

const req = createRequire(import.meta.url)
const projectRoot = process.cwd()

const PLUS_FILE = 'Qwen3-4B-Q4_K_M.gguf'
const STRONG_FILE = 'Qwen3-8B-Q4_K_M.gguf'

let tmpRoot = ''
const sessionCalls = { load: [], dispose: 0 }

/** 让出几个 tick：真实加载要几秒，插队窗口比"立刻返回"宽得多 */
const tick = (n = 4) => new Promise(resolve => {
  let left = n
  const step = () => (left-- > 0 ? setImmediate(step) : resolve())
  setImmediate(step)
})

class SlowModelSession {
  constructor() { this.loaded = false; this.tierId = null }

  async load(tier) {
    sessionCalls.load.push(tier.id)
    await tick()                      // ← 插队窗口就开在这里
    this.loaded = true
    this.tierId = tier.id
    return { ok: true, tierId: tier.id }
  }

  async dispose() {
    sessionCalls.dispose += 1
    this.loaded = false
    this.tierId = null
    await tick()                      // ← 释放同样是异步的
    return { ok: true, errors: [] }
  }

  generate() { return Promise.resolve({ ok: true, text: '' }) }
}

function seed(absPath, exports) {
  req.cache[absPath] = { id: absPath, filename: absPath, loaded: true, exports }
}

let engine = null
const handlers = new Map()
const call = (channel, payload) => handlers.get(channel)(
  { sender: { isDestroyed: () => false, send: () => {} } },
  payload
)

const seeded = []

beforeAll(async () => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-llm-race-'))
  /**
   * ⚠️ 占位文件的**体积必须精确等于档位声明的 sizeBytes**。
   *
   * `scanTiers` 不是"文件在不在"，而是"体积对不对得上"（防的就是半截残档
   * 被报成已安装）。所以这里用 `truncateSync` 造一个指定长度的空文件 ——
   * 真去 writeFileSync 几百 MB 会把测试跑成分钟级，而 truncate 是瞬间的。
   */
  const { TIERS } = req(path.join(projectRoot, 'src/main/llm/ModelRegistry.js'))
  for (const [id, file] of [['plus', PLUS_FILE], ['strong', STRONG_FILE]]) {
    const dir = path.join(tmpRoot, id)
    fs.mkdirSync(dir, { recursive: true })
    const p = path.join(dir, file)
    fs.writeFileSync(p, 'x') // 先建出来
    const tier = TIERS.find(t => t.id === id)
    expect(tier, `档位表里没有 ${id}`).toBeTruthy()
    fs.truncateSync(p, tier.sizeBytes)
  }

  const electrons = req.resolve('electron')
  const modelManager = path.join(projectRoot, 'src/main/llm/modelManager.js')
  const modelSession = path.join(projectRoot, 'src/main/llm/ModelSession.js')
  seed(electrons, { app: { getPath: () => tmpRoot, isPackaged: false }, shell: {} })
  seed(modelManager, { modelRoots: () => [tmpRoot] })
  seed(modelSession, SlowModelSession)
  seeded.push(electrons, modelManager, modelSession)

  engine = await import('../src/main/llm/llmEngine.js')
  engine.registerLlmIpc({ ipcMain: { handle: (ch, fn) => handlers.set(ch, fn) }, assertTrusted: () => {} })
})

afterAll(() => {
  for (const p of seeded) delete req.cache[p]
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }) } catch { /* 临时目录 */ }
})

/** 偏好文件里记的是哪个档（"下次启动加载哪个"的依据） */
function prefTier() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'model-pref.json'), 'utf8'))
    return raw.tierId || raw.id || raw.current || ''
  } catch (_) { return '' }
}

describe('llmEngine —— 连点两个档位（审计 M17）', () => {
  it('旧 light 偏好被归一化为 4B，并回写到 model-pref.json', () => {
    const prefFile = path.join(tmpRoot, 'model-pref.json')
    fs.writeFileSync(prefFile, JSON.stringify({ tierId: 'light' }), 'utf8')
    expect(engine.resolveCurrentTierId()).toBe('plus')
    expect(prefTier()).toBe('plus')
  })

  it('两次切档**串行**跑完，最后点的那一档三处一致（档位指针 / 会话 / 偏好文件）', async () => {
    sessionCalls.load.length = 0
    await call('llm:switchModel', { id: 'strong' })   // 从一个确定的起点开始

    // 连点：不 await 第一个就发第二个（渲染层就是这样）
    const first = call('llm:switchModel', { id: 'plus' })
    const second = call('llm:switchModel', { id: 'strong' })
    const [a, b] = await Promise.all([first, second])

    // 两次都要有明确结局（不许一个把另一个的回话吞掉）
    expect(a.ok, JSON.stringify(a)).toBe(true)
    expect(b.ok, JSON.stringify(b)).toBe(true)

    const st = await call('llm:status')
    // ① 档位指针 = 最后一次点击
    expect(st.currentTierId).toBe('strong')
    // ② 会话里真的加载了那一档（假会话自己记着）
    expect(sessionCalls.load[sessionCalls.load.length - 1]).toBe('strong')
    // ③ 偏好文件也是它 —— 下次启动才加载得对
    expect(prefTier()).toBe('strong')
  })

  it('反过来的顺序同样一致（先 strong 再 plus → 最终是 plus）', async () => {
    sessionCalls.load.length = 0
    const first = call('llm:switchModel', { id: 'strong' })
    const second = call('llm:switchModel', { id: 'plus' })
    const [a, b] = await Promise.all([first, second])
    expect(a.ok, JSON.stringify(a)).toBe(true)
    expect(b.ok, JSON.stringify(b)).toBe(true)

    const st = await call('llm:status')
    expect(st.currentTierId).toBe('plus')
    expect(sessionCalls.load[sessionCalls.load.length - 1]).toBe('plus')
    expect(prefTier()).toBe('plus')
  })

  it('判决时刻的档位与会话**不会**互相矛盾（原先正是这里分家的）', async () => {
    await call('llm:switchModel', { id: 'plus' })
    const st = await call('llm:status')
    expect(st.currentTierId).toBe('plus')
    expect(st.info && st.info.tierId).toBe('plus')
    expect(sessionCalls.load[sessionCalls.load.length - 1]).toBe('plus')
  })

  it('同一档连点两次：第二次是"已在当前档"的早返回，不会重复加载', async () => {
    await call('llm:switchModel', { id: 'plus' })
    sessionCalls.load.length = 0
    const r = await call('llm:switchModel', { id: 'plus' })
    expect(r.ok).toBe(true)
    expect(r.switched).toBe(false)
    expect(sessionCalls.load).toHaveLength(0)
  })
})
