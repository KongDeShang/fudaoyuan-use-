import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join, relative } from 'node:path'

// element-plus 在 node 环境下没有 DOM（useCrud 的保存路径要弹提示）
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))

const { useCrud } = await import('../src/renderer/src/utils/useCrud.js')
const { useAppStore } = await import('../src/renderer/src/stores/appStore.js')

/**
 * `dataRevision` —— App.vue 通知重扫的触发信号（第 5 批）。
 *
 * 背景：App.vue 原来 `watch(() => store.$state, cb, { deep: true })`。
 * deep 会让 Vue 递归遍历**全部集合的每一个字段**来注册依赖（成绩 5000 条、
 * 心理近 2000 条……），等于每写一条记录就把几万条数据摸一遍，而回调里又是
 * 一次全量预警扫描。改成盯一个 `ref` 计数器后，依赖注册是 O(1)。
 *
 * 这个改法把"什么时候该重扫"从 Vue 的深度遍历换成了**一个约定**：
 * 数据变了 → markDirty 被调用 → 计数器 +1。约定比机制脆弱，所以这里测三层：
 *   1. 计数器本身的行为（每次写入 +1、只读不 +1）；
 *   2. 真实写入路径确实会 +1（useCrud 保存、日志、导入备份）；
 *   3. **源码守卫**：每个直接改 store 集合的地方后面都跟着 markDirty
 *      —— 也就是把"markDirty 是唯一写入漏斗"这句话钉成一条可执行的断言。
 *      谁以后新写一条 `store.xxx.push(...)` 忘了 markDirty，这里先红
 *      （那条数据本来也不会落盘，是更严重的 bug，只是它同时还会让通知失灵）。
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const RENDERER_SRC = resolve(HERE, '../src/renderer/src')

/** markDirty 对非同步集合用的是 setTimeout(flushNow, 0)，等它跑完再拆环境 */
const settle = () => new Promise(r => setTimeout(r, 30))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  globalThis.localStorage = {
    getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {}
  }
})

afterEach(async () => {
  // 先让挂起的落盘跑完，再把 localStorage 换成空实现。
  // 不删它：删掉之后，万一还有一次防抖落盘排在后面，会在 afterEach 之后抛
  // ReferenceError，测试输出里就会出现一段"读取本地数据失败"的红字——
  // 那是测试自己的时序，不是产品行为，但读日志的人分辨不出来。
  await settle()
  vi.restoreAllMocks()
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} }
})

describe('计数器本身', () => {
  it('初始为 0，暴露在 store 上（App.vue 的 watch 取的就是它）', () => {
    const store = useAppStore()
    expect(store.dataRevision).toBe(0)
  })

  it('每次 markDirty 恰好 +1', () => {
    const store = useAppStore()
    store.markDirty('talks')
    expect(store.dataRevision).toBe(1)
    store.markDirty('scores')
    expect(store.dataRevision).toBe(2)
  })

  it('同一个 part 连着标两次是 +2，不做去重', () => {
    // 计的是"写了几次"，不是"有几个脏集合"。去重的话，连续两次改动只算一次，
    // 通知就会漏——而这个箭头是给通知用的，宁可多扫一次。
    const store = useAppStore()
    store.markDirty('tasks')
    store.markDirty('tasks')
    expect(store.dataRevision).toBe(2)
  })

  it('别名写法（compAwards / comp_awards）照样 +1', () => {
    const store = useAppStore()
    store.markDirty('compAwards')
    expect(store.dataRevision).toBe(1)
    store.markDirty('comp_awards')
    expect(store.dataRevision).toBe(2)
  })

  it('同步落盘的 part（settings / logs）也 +1', () => {
    const store = useAppStore()
    store.markDirty('settings')
    store.markDirty('logs')
    expect(store.dataRevision).toBe(2)
  })

  it('只读操作不 +1', () => {
    const store = useAppStore()
    store.students = [{ id: 's1', name: '张伟', class: '计算机1班' }]
    store.markDirty('students')
    const before = store.dataRevision

    // 这些都是渲染路径上每行都会调的东西，不能顺手把通知打起来
    store.studentByName('张伟')
    store.studentLabel('张伟')
    store.classOf('张伟')
    store.genderOf('张伟')
    void store.classList
    store.getSnapshot()

    expect(store.dataRevision).toBe(before)
  })
})

describe('真实写入路径会 +1', () => {
  it('useCrud 新增一条记录（记录 + 自动日志 = 两个集合，所以是 +2）', () => {
    const store = useAppStore()
    const crud = useCrud(store, {
      collection: 'discipline',
      idPrefix: 'disc',
      defaults: { studentName: '', type: '警告', reason: '' }
    })
    const before = store.dataRevision
    crud.onSubmit({ studentName: '张伟', type: '警告', reason: '旷课' })
    expect(store.discipline).toHaveLength(1)
    // 批次四（4A）把 useCrud 接到了操作日志上 —— 日志页那句「操作会自动记录」
    // 从"UI 说了代码没做"变成了真的会记。于是一次 onSubmit 改了**两个**
    // 持久化集合：discipline 和 logs。
    //
    // dataRevision 数的是"有几次改动要落盘"（见上面「addLog（非 silent）」
    // 那条：写日志本来就会 +1），所以这里本来就是 +2，不是计数器多跳了一下。
    // 反过来想就清楚了：这条日志必须走 markDirty('logs') 才会被落盘
    // （logs 在 SAVE_SYNC_PARTS 里，markDirty 就是它的保存触发），
    // 所以不存在"把它改成 silent 就回到 +1"的选项 —— 那等于日志不存盘。
    expect(store.logs).toHaveLength(1)
    expect(store.dataRevision).toBe(before + 2)
  })

  it('addLog（非 silent）', () => {
    const store = useAppStore()
    store.addLog({ action: '测试' })
    expect(store.dataRevision).toBe(1)
    // silent 的那次不该打扰通知
    store.addLog({ action: '静默' }, { silent: true })
    expect(store.dataRevision).toBe(1)
  })

  it('导入备份 restoreFromSnapshot（不走 markDirty，但必须补一次计数）', async () => {
    const store = useAppStore()
    const before = store.dataRevision
    await store.restoreFromSnapshot({ students: [{ id: 's1', name: '张伟' }], talks: [{ id: 't1' }] })
    // 这条曾经漏过：restoreFromSnapshot 为了不写 35 次库，直接往 pendingParts
    // 里塞了 35 个 part，绕开了 markDirty —— 于是"全量换数据"这个最该重扫的动作
    // 反而不触发重扫。
    expect(store.dataRevision).toBe(before + 1)
    expect(store.students).toHaveLength(1)
  })

  it('allParts 覆盖 getSnapshot 的每一个键（否则导入备份会静默丢集合）', () => {
    // 回归：allParts 曾漏了 comp_works 与 workSummaries —— restoreFromSnapshot
    // 明明赋了值，却没把它们排进待写入队列，重启后这两块静默回退成旧值。
    const store = useAppStore()
    const alias = { compAwards: 'comp_awards', compWorks: 'comp_works' }
    const expected = Object.keys(store.getSnapshot()).map(k => alias[k] || k)
    const src = readFileSync(join(RENDERER_SRC, 'stores/appStore.js'), 'utf8')
    const m = src.match(/const allParts = \[([\s\S]*?)\]/)
    expect(m).toBeTruthy()
    const parts = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1])
    for (const k of expected) {
      expect(parts, `allParts 应包含 ${k}`).toContain(k)
    }
  })
})

/**
 * 源码守卫：直接改 store 集合的地方必须紧跟 markDirty。
 *
 * 局限（写下来免得高估它）：只认字面上的 `store.X.…` 改动。形如
 * `const t = store.tasks.find(…)` 之后 `t.status = 'done'` 的**别名改法**它看不见
 * —— 目前全仓库只有 Tasks.vue 的 toggleTask 一处这么写，且它下一行就是 markDirty。
 * 新写这种代码时，靠的不是这个测试，而是 review。
 */
describe('源码守卫：markDirty 是数据写入的唯一漏斗', () => {
  /** 持久化的集合名（与 store 里 restoreFromSnapshot 的 allParts 同一批） */
  const DATA_PARTS = new Set([
    'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
    'warnhelp', 'scores', 'zongce', 'timetable', 'finance', 'honor', 'comp',
    'compAwards', 'compWorks', 'comp_awards', 'comp_works',
    'party', 'org', 'focus', 'psych', 'meeting', 'safety', 'tasks', 'talks', 'node',
    'graduate', 'alumni', 'policy', 'material', 'learning',
    'settings', 'custom', 'seatPlan', 'logs', 'conversations', 'drafts'
  ])

  // demo.js 是批量造数器：它一次写几十个集合，末尾统一 `forEach(p => store.markDirty(p))`，
  // 逐条标脏反而是几百个 flush。这是有意的例外，不是漏网的。
  const EXCLUDE = ['utils/demo.js']

  function walk(dir) {
    const out = []
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) out.push(...walk(p))
      else if (/\.(vue|js)$/.test(e.name)) out.push(p)
    }
    return out
  }

  /** 去掉行尾注释后的代码部分；整行都是注释则返回空 */
  function code(line) {
    const t = line.trim()
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return ''
    const i = line.indexOf('//')
    return i >= 0 ? line.slice(0, i) : line
  }

  /** 这一行是不是在改 store 的某个数据集合 */
  function mutationPart(line) {
    const src = code(line)
    if (!src) return null
    let m = src.match(/store\.([A-Za-z_]+)\.(?:push|splice|unshift|pop|shift)\s*\(/)
    if (!m) m = src.match(/Object\.assign\(\s*store\.([A-Za-z_]+)\s*\[/)
    if (!m) m = src.match(/store\.([A-Za-z_]+)\s*=[^=]/)
    if (!m) return null
    return DATA_PARTS.has(m[1]) ? m[1] : null
  }

  /**
   * 往前看多少行算"附近"。
   *
   * 不做花括号配对（SFC 里的模板字符串、正则都会让计数跑偏，一个会误报的
   * 精确解析还不如一个说清楚的窗口）。16 是量出来的：最远的正常例子是
   * Timetable.vue 的 onSubmit —— `Object.assign` 在 200 行，两个分支各自的
   * `ElMessage` 之后，函数末尾 214 行才 markDirty 一次（一个函数一次足够，
   * 本来就该这样）。真要超过这个窗口，报错里会指名道姓，改窗口还是改代码
   * 由当时的人判断。
   */
  const WINDOW = 16

  it('每个直接改数据集合的地方，后面 16 行内都有 markDirty', () => {
    const offenders = []
    for (const file of walk(RENDERER_SRC)) {
      const rel = relative(RENDERER_SRC, file).replace(/\\/g, '/')
      if (rel.startsWith('stores/')) continue // 漏斗自己
      if (EXCLUDE.includes(rel)) continue
      const lines = readFileSync(file, 'utf8').split(/\r?\n/)
      lines.forEach((line, i) => {
        const part = mutationPart(line)
        if (!part) return
        const window = lines.slice(i, i + WINDOW).map(code).join('\n')
        if (!/markDirty\s*\(/.test(window)) {
          offenders.push(`${rel}:${i + 1} 改了 ${part} 但附近没有 markDirty`)
        }
      })
    }
    expect(offenders).toEqual([])
  })

  it('守卫本身没有退化成空跑（确实扫到了若干处直接写入）', () => {
    // 没有这条的话，正则一旦写错（比如 DATA_PARTS 名字对不上、code() 把所有行
    // 都吃掉了），上面那条会永远通过 —— 一个恒真的守卫比没有守卫更坏。
    let hits = 0
    for (const file of walk(RENDERER_SRC)) {
      const rel = relative(RENDERER_SRC, file).replace(/\\/g, '/')
      if (rel.startsWith('stores/') || EXCLUDE.includes(rel)) continue
      for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        if (mutationPart(line)) hits++
      }
    }
    expect(hits).toBeGreaterThanOrEqual(10)
  })
})
