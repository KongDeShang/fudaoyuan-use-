import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createPinia, setActivePinia } from 'pinia'

/**
 * B9 · 删除的"问清楚 + 撤得回来"
 *
 * 改之前这条链是断的：
 *   · 确认框的默认文案是「确定删除吗？」—— 不说删的是哪一条、不说会失去什么、
 *     不说能不能恢复（各页自写的版本好一点，但也只是"确定删除此处分记录吗"）；
 *   · 删就是真删：`splice` 掉就没了，日志里只留一句"删了张伟的处分"，
 *     没有任何地方能把那条记录拿回来 —— 录了一学期的记录，点错一次只能靠备份，
 *     而备份是"最近一次"，中间的手动改动跟着一起回退；
 *   · 还有四处删除**根本不问**：历史总结、宿舍安全记录、假期名单、赛事通知文件。
 *
 * 三层护栏：
 *   A. 真 store 上的 `restoreDeleted`（快照放回原处、防重复、认不出的集合要说原因）
 *      —— 外加一条**不变量**：快照里凡是数组的键，撤销表里都必须有它。
 *   B. `useCrud.confirmDelete` 的真实行为（文案、深拷贝、取消不删、级联失败不回滚提示）
 *   C. 源码级：四个"以前不问就删"的入口必须先 confirmDanger 再动数据；
 *      每个 useCrud 调用都要声明 subject；日志页的撤销按钮接着 store。
 *
 * 组件挂不了（仓库只有 node 环境，没有 jsdom / @vue/test-utils），所以 C 是源码级的；
 * B 能真跑，因为 useCrud 只用到 vue 的 ref/reactive 和 element-plus 的提示，
 * 这两样在 node 里都能用（提示接口按下面的 mock 替换）。
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

// element-plus 的提示/确认框：只用到四个提示入口与一个 confirm
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))

const { ElMessage, ElMessageBox } = await import('element-plus')
const { useCrud } = await import('../src/renderer/src/utils/useCrud.js')
const { confirmDanger } = await import('../src/renderer/src/utils/confirmDanger.js')
const { useAppStore } = await import('../src/renderer/src/stores/appStore.js')

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

// ───────────────────────────── A · store 侧 ─────────────────────────────

/**
 * 造一条"删除日志"，形状与 useCrud 现在写进去的完全一致。
 *
 * `addLog` 收的是**已经组装好的日志条目**（`{id, timestamp, ...entry}`），
 * `undoDelete` 就挂在条目本身那一层 —— 这里是 `{ extra: ... }` 的话，
 * 存进去的会是一个叫 `extra` 的字段，而真正的快照字段是空的。
 */
function seedDeleteLog(store, { collection, record, index }) {
  store.addLog({
    module: '测试',
    action: '删除',
    target: record.name || record.studentName || record.id || '（无名）',
    undoDelete: { collection, record, index }
  })
  return store.logs[0].id
}

describe('A · 撤销删除（store.restoreDeleted）', () => {
  it('按删除时的下标插回原位，而不是甩到末尾', () => {
    const store = useAppStore()
    store.students = [
      { id: 'a', name: '甲', studentNo: '2024001' },
      { id: 'b', name: '乙', studentNo: '2024002' },
      { id: 'c', name: '丙', studentNo: '2024003' }
    ]
    // 删掉中间那个
    const gone = store.students.splice(1, 1)[0]
    const logId = seedDeleteLog(store, { collection: 'students', record: gone, index: 1 })

    const r = store.restoreDeleted(logId)

    expect(r.ok).toBe(true)
    expect(store.students.map(s => s.id)).toEqual(['a', 'b', 'c'])
  })

  it('位置越界（中间又删了别的）就追加到末尾，不吞掉', () => {
    const store = useAppStore()
    store.students = [{ id: 'a', name: '甲', studentNo: '2024001' }]
    const logId = seedDeleteLog(store, {
      collection: 'students', record: { id: 'z', name: '被删的', studentNo: '2024099' }, index: 47
    })

    expect(store.restoreDeleted(logId).ok).toBe(true)
    expect(store.students.map(s => s.id)).toEqual(['a', 'z'])
  })

  it('恢复会落盘（标脏）并且自己记一条「恢复」日志', () => {
    const store = useAppStore()
    store.discipline = []
    const logId = seedDeleteLog(store, {
      collection: 'discipline', record: { id: 'd1', studentName: '张伟' }, index: 0
    })
    const before = store.logs.length

    store.restoreDeleted(logId)

    // 一条「恢复」日志 + 原来那条删除日志还在
    expect(store.logs.length).toBe(before + 1)
    expect(store.logs[0].action).toBe('恢复')
    expect(store.logs[0].module).toBe('测试')
  })

  it('同一条日志点第二次：说"已经在列表里了"，不会放进去两份', () => {
    const store = useAppStore()
    store.org = []
    const logId = seedDeleteLog(store, {
      collection: 'org', record: { id: 'o1', studentName: '李四' }, index: 0
    })

    expect(store.restoreDeleted(logId).ok).toBe(true)
    const again = store.restoreDeleted(logId)

    expect(again.ok).toBe(false)
    expect(again.reason).toContain('已经在列表里')
    expect(store.org.length).toBe(1)
  })

  it('日志上没有快照 / 集合名认不出来 → 如实说原因，不静默', () => {
    const store = useAppStore()
    store.addLog({ module: '测试', action: '删除', target: '无快照的一条' })
    const noSnap = store.restoreDeleted(store.logs[0].id)
    expect(noSnap.ok).toBe(false)
    expect(noSnap.reason).toContain('没有可恢复的记录')

    const logId = seedDeleteLog(store, {
      collection: '并不存在的集合', record: { id: 'x' }, index: 0
    })
    const unknown = store.restoreDeleted(logId)
    expect(unknown.ok).toBe(false)
    expect(unknown.reason).toContain('找不到数据集合')

    expect(store.restoreDeleted('根本没有这条日志').ok).toBe(false)
  })

  it('已撤销的那条日志会被盖戳（日志页据此把按钮换成「已撤销」）', () => {
    const store = useAppStore()
    store.safety = []
    const logId = seedDeleteLog(store, {
      collection: 'safety', record: { id: 's1', title: '夜不归宿' }, index: 0
    })
    const entry = store.logs.find(l => l.id === logId)
    expect(entry.restoredAt).toBeUndefined()

    store.restoreDeleted(logId)

    expect(typeof store.logs.find(l => l.id === logId).restoredAt).toBe('string')
  })

  /**
   * **不变量**：快照里凡是数组的键，撤销表（DATA_REFS）里都必须有它。
   *
   * 手抄的清单迟早会漏掉新集合 —— 本项目已经栽过一次（`allParts` 漏了
   * `comp_works`，恢复备份后静默回退）。所以这条断言遍历快照，而不是照抄
   * 一份名字：新加一个集合却忘了加进 DATA_REFS，这里当场红。
   */
  it('快照里每个数组集合都能撤销（没有落在表外的新集合）', () => {
    const store = useAppStore()
    const arrays = Object.entries(store.getSnapshot())
      .filter(([, v]) => Array.isArray(v))
      .map(([k]) => k)
    expect(arrays.length).toBeGreaterThan(30) // 防空转

    const 认不出 = []
    for (const key of arrays) {
      store[key] = []
      const logId = seedDeleteLog(store, {
        collection: key, record: { id: `undo-${key}`, name: `撤销测试-${key}` }, index: 0
      })
      const r = store.restoreDeleted(logId)
      if (!r.ok || !(store[key] || []).some(x => x && x.id === `undo-${key}`)) {
        认不出.push(`${key}: ${r.reason || '未放回'}`)
      }
    }
    expect(认不出).toEqual([])
  })
})

// ───────────────────── B · useCrud.confirmDelete 的真实行为 ─────────────────────

function fakeStore(collection, records = []) {
  const logs = []
  return {
    [collection]: records,
    logs,
    markDirty: vi.fn(),
    addLog: (e) => { logs.push(e) }
  }
}

/** 从这次调用的 undoDelete 里取快照 */
function undoOf(store) {
  const del = store.logs.find(l => l.action === '删除')
  return del && del.undoDelete
}

describe('B · 删除确认（useCrud.confirmDelete）', () => {
  it('默认文案点名对象、说明影响、给出撤销去处；标题也带对象名', async () => {
    ElMessageBox.confirm.mockResolvedValue('confirm')
    const store = fakeStore('discipline', [{ id: 'd1', studentName: '张伟', type: '警告' }])
    const { confirmDelete } = useCrud(store, {
      collection: 'discipline', idPrefix: 'disc', subject: '处分记录',
      describe: (r) => `${r.studentName} · ${r.type}`
    })

    await confirmDelete(store.discipline[0])

    const [text, title] = ElMessageBox.confirm.mock.calls[0]
    expect(title).toBe('确认删除处分记录')
    expect(text).toContain('处分记录「张伟 · 警告」')
    expect(text).toContain('操作日志')
    // 确认框的正文不能带换行：`\n` 在弹窗里只会塌成一个空格
    expect(text).not.toContain('\n')
  })

  it('没配 describe 也要有名字（退回日志那套 describeTarget 取人名）', async () => {
    ElMessageBox.confirm.mockResolvedValue('confirm')
    const store = fakeStore('honor', [{ id: 'h1', studentName: '李四', title: '三好学生' }])
    const { confirmDelete } = useCrud(store, { collection: 'honor', idPrefix: 'honor', subject: '荣誉记录' })

    await confirmDelete(store.honor[0])

    expect(ElMessageBox.confirm.mock.calls[0][0]).toContain('荣誉记录「李四」')
  })

  it('各页自写的文案会被补上"怎么撤销"；自己写全了就不重复', async () => {
    ElMessageBox.confirm.mockResolvedValue('confirm')
    const a = fakeStore('tasks', [{ id: 't1', title: '交材料' }])
    await useCrud(a, {
      collection: 'tasks', idPrefix: 'task', subject: '备忘录',
      confirmText: (t) => `确定删除备忘录「${t.title}」吗？`
    }).confirmDelete(a.tasks[0])
    const textA = ElMessageBox.confirm.mock.calls[0][0]
    expect(textA).toContain('操作日志')
    expect(textA.match(/操作日志/g).length).toBe(1)

    ElMessageBox.confirm.mockClear()
    const b = fakeStore('policy', [{ id: 'p1', title: '奖学金办法' }])
    await useCrud(b, {
      collection: 'policy', idPrefix: 'pol', subject: '政策文件',
      confirmText: () => '记录可从「操作日志」撤销，附件删了找不回来。'
    }).confirmDelete(b.policy[0])
    const textB = ElMessageBox.confirm.mock.calls[0][0]
    expect(textB.match(/操作日志/g).length).toBe(1)
  })

  it('取消 → 什么都不发生（不删、不记日志、不标脏）', async () => {
    ElMessageBox.confirm.mockRejectedValue(new Error('cancel'))
    const store = fakeStore('org', [{ id: 'o1', studentName: '王五' }])
    const { confirmDelete } = useCrud(store, { collection: 'org', idPrefix: 'org', subject: '任职记录' })

    await confirmDelete(store.org[0])

    expect(store.org.length).toBe(1)
    expect(store.logs.length).toBe(0)
    expect(store.markDirty).not.toHaveBeenCalled()
    expect(ElMessage.success).not.toHaveBeenCalled()
  })

  it('确认 → 删掉、记日志（带深拷贝快照）、提示里带名字', async () => {
    ElMessageBox.confirm.mockResolvedValue('confirm')
    const original = { id: 'w1', studentName: '赵六', warnType: '学业预警' }
    const store = fakeStore('warnhelp', [original])
    const { confirmDelete } = useCrud(store, {
      collection: 'warnhelp', idPrefix: 'warn', subject: '预警记录',
      describe: (r) => r.studentName
    })

    await confirmDelete(store.warnhelp[0])

    expect(store.warnhelp.length).toBe(0)
    expect(store.markDirty).toHaveBeenCalledWith('warnhelp')
    const u = undoOf(store)
    expect(u).toMatchObject({ collection: 'warnhelp', index: 0 })
    expect(u.record.studentName).toBe('赵六')
    // **深拷贝**：调用方手里那个 record 对象删完还在（列表渲染、级联回调都握着它），
    // 存引用的话"日志里的快照"会跟着它一起变
    original.studentName = '被改过的'
    expect(u.record.studentName).toBe('赵六')
    expect(ElMessage.success.mock.calls[0][0]).toContain('赵六')
  })

  it('记录已不在列表里 → 提示"可能已在别处被删除"，不假装成功', async () => {
    ElMessageBox.confirm.mockResolvedValue('confirm')
    const store = fakeStore('focus', [])
    const { confirmDelete } = useCrud(store, { collection: 'focus', idPrefix: 'focus', subject: '关注记录' })

    await confirmDelete({ id: 'f-gone', studentName: '某人' })

    expect(ElMessage.warning).toHaveBeenCalled()
    expect(ElMessage.success).not.toHaveBeenCalled()
    expect(store.logs.length).toBe(0)
  })

  it('级联回调抛错：记录确实删了，要说清是"关联数据没清干净"而不是"删除失败"', async () => {
    ElMessageBox.confirm.mockResolvedValue('confirm')
    const store = fakeStore('stay', [{ id: 's1', studentName: '钱七' }])
    const { confirmDelete } = useCrud(store, {
      collection: 'stay', idPrefix: 'stay', subject: '住宿记录',
      onAfterDelete: () => { throw new Error('级联炸了') }
    })

    await confirmDelete(store.stay[0])

    expect(store.stay.length).toBe(0)                 // 删是真的删了
    expect(ElMessage.success).toHaveBeenCalled()      // 也不能让用户以为没删
    expect(ElMessage.warning).toHaveBeenCalled()
    expect(ElMessage.warning.mock.calls[0][0]).toContain('关联数据清理失败')
  })
})

describe('B · confirmDanger 的返回值就是"用户点没点确认"', () => {
  it('点了确认回 true，取消回 false（取消不是错误）', async () => {
    ElMessageBox.confirm.mockResolvedValueOnce('confirm')
    expect(await confirmDanger('正文', '标题')).toBe(true)

    ElMessageBox.confirm.mockRejectedValueOnce(new Error('cancel'))
    expect(await confirmDanger('正文', '标题')).toBe(false)

    // 标题与正文原样传下去
    expect(ElMessageBox.confirm.mock.calls[1][0]).toBe('正文')
    expect(ElMessageBox.confirm.mock.calls[1][1]).toBe('标题')
  })

  it('危险按钮是红的（type 只改图标，不管颜色）', async () => {
    ElMessageBox.confirm.mockResolvedValueOnce('confirm')
    await confirmDanger('正文', '标题', { confirmButtonText: '删除' })
    const opts = ElMessageBox.confirm.mock.calls[0][2]
    expect(opts.confirmButtonClass).toContain('danger')
    expect(opts.confirmButtonText).toBe('删除')
  })
})

// ───────────────────────── C · 源码级接线护栏 ─────────────────────────

describe('C · 各页接线（源码级）', () => {
  /**
   * 四个"以前不问就删"的入口。判据是**顺序**：confirmDanger 必须出现在
   * 真正改数据那一句之前 —— 只断言"文件里有 confirmDanger"是恒真的，
   * 把它写在删除之后照样通过。
   */
  const 先问再删 = [
    {
      name: '宿舍安全记录',
      file: 'src/renderer/src/views/Dorm.vue',
      fn: 'async function removeSafety(',
      // P0-3：删除改为 patch 写入 mutation（留痕可撤销），不再直接 splice。
      act: "writeDormPatch(room, { safety: nextSafety }, 'dorm:删除安全记录')"
    },
    {
      name: '自定义假期',
      file: 'src/renderer/src/views/Leave.vue',
      fn: 'async function removeHoliday(',
      act: 'list.splice'
    },
    {
      name: '历史总结',
      file: 'src/renderer/src/components/work/WorkSummaryPanel.vue',
      fn: 'async function removeHistory(',
      act: "mutation.deleteRecord({"
    },
    {
      name: '赛事通知文件',
      file: 'src/renderer/src/components/comp/CompDetailDrawer.vue',
      fn: 'async function removeNotice(',
      act: 'record.notice = null'
    }
  ]

  for (const c of 先问再删) {
    it(`${c.name}：先弹确认（带对象名），按了确认才动数据`, () => {
      const src = read(c.file)
      const start = src.indexOf(c.fn)
      expect(start).toBeGreaterThan(-1)
      const body = src.slice(start, src.indexOf('\n}\n', start))
      const at = body.indexOf('await confirmDanger(')
      const act = body.indexOf(c.act)
      expect(at).toBeGreaterThan(-1)
      expect(act).toBeGreaterThan(-1)
      expect(at).toBeLessThan(act)
      // 取消就 return —— 少了这一句，确认框只是个装饰
      expect(body).toContain(') return')
      // 标题里得有对象名，否则一屏好几个确认框分不清（「确认删除宿舍」而不是「确认」）
      expect(body).toMatch(/'确认[^']+'\)\s*\)\s*return/)
    })
  }

  it('每个 useCrud 调用都声明了 subject（不然标题退化成「确认删除记录」）', () => {
    const dir = path.join(ROOT, 'src/renderer/src/views')
    const 漏的 = []
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.vue')) continue
      const src = read(`src/renderer/src/views/${f}`)
      const n = (src.match(/useCrud\(store/g) || []).length
      if (!n) continue
      const m = (src.match(/subject:\s*'/g) || []).length
      if (m < n) 漏的.push(`${f}（${n} 处 useCrud，只有 ${m} 处写了 subject）`)
    }
    expect(漏的).toEqual([])
  })

  it('日志页：撤销按钮接着 store.restoreDeleted，且失败要把原因说出来', () => {
    const src = read('src/renderer/src/views/Logs.vue')
    expect(src).toContain('store.restoreDeleted(log.id)')
    expect(src).toContain('@click.stop="undoDelete(log)"')
    expect(src).toContain('log.undoDelete')
    // 已撤销的要变成「已撤销」，不能还挂着可点的按钮
    expect(src).toContain('log.restoredAt')
    expect(src).toContain('已撤销')
    // 失败时用 store 给的 reason，不是一句"撤销失败"
    expect(src).toMatch(/ElMessage\.warning\(\(r && r\.reason\)/)
  })

  it('历史总结的删除也进了日志（否则确认框里那句"可以在操作日志里撤销"是假的）', () => {
    const src = read('src/renderer/src/components/work/WorkSummaryPanel.vue')
    expect(src).toContain("collection: 'workSummaries'")
    expect(src).toContain('undoDelete')
  })

  it('useCrud 的成功提示带名字（连删几条时才知道刚删的是谁）', () => {
    const src = read('src/renderer/src/utils/useCrud.js')
    expect(src).toMatch(/messages\.deleted \|\| `已删除\$\{who \? `「\$\{who\}」` : ''\}，可在/)
  })
})

// ─────────────── D · 快照不许跟着诊断包出门 ───────────────

describe('D · 撤销快照只在本地，不进导出', () => {
  it('导出日志时 undoDelete 被丢掉（里面是整条记录，含心理/谈话这类敏感内容）', async () => {
    const { desensitizeLogs } = await import('../src/main/desensitize.js')
    const entry = {
      id: 'l1', timestamp: '2026-10-06T00:00:00.000Z', module: '心理摸排',
      action: '删除', target: '张伟', count: 1, source: 'manual',
      // 快照里是**整条**心理记录：量表、评估、干预措施全在里面
      undoDelete: {
        collection: 'psych', index: 3,
        record: { id: 'p1', studentName: '张伟', phone: '13800138000', assessment: '有自伤念头' }
      }
    }

    const [out] = desensitizeLogs([entry])

    expect(out.undoDelete).toBeUndefined()
    expect(out.id).toBe('l1')          // 白名单里那几项照旧
    expect(out.action).toBe('删除')
    // 保底再扫一遍：序列化之后不许出现快照里的任何特征串
    const dumped = JSON.stringify(out)
    expect(dumped).not.toContain('自伤')
    expect(dumped).not.toContain('13800138000')
    expect(dumped).not.toContain('undo')
  })
})
