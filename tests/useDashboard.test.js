import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useDashboard } from '../src/renderer/src/utils/useDashboard.js'
import { toMonthStr, shiftMonth, toDateStr } from '../src/renderer/src/utils/dates.js'

/**
 * 首页仪表盘的统计口径。
 *
 * 这一层以前是 Home.vue 里 300 行 script，页面组件没法单独测；抽出来之后
 * 给定一个 store 就能逐项断言。下面几条是真正踩过的坑，不是凑覆盖率。
 *
 * 注意 scanAlerts 会走 buildContext，而后者在 try/catch 之外读了十来个集合
 * ——少给一个数组就会抛，所以假 store 必须是完整的。
 */
function makeStore(overrides = {}) {
  const store = {
    students: [],
    alumni: [],
    tasks: [],
    talks: [],
    focus: [],
    psych: [],
    warnhelp: [],
    attendance: [],
    discipline: [],
    safety: [],
    scores: [],
    graduate: [],
    settings: {},
    markDirty: vi.fn(),
    ...overrides
  }
  // 与 appStore.studentByName 同口径：在读优先，再查往届。"人员口径"那几条
  // 要用它判断记录指向的学生是否还在名录里，所以假 store 不能再省这一项。
  if (!store.studentByName) {
    store.studentByName = (name) =>
      (name
        ? store.students.find(s => s.name === name) || store.alumni.find(s => s.name === name) || null
        : null)
  }
  return store
}

/** 把时间钉死，否则 greeting / 逾期 / 本月统计都跟着真实时钟跑 */
function freezeAt(y, m, d, hh = 10, mm = 0) {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(y, m - 1, d, hh, mm, 0))
}

afterEach(() => {
  vi.useRealTimers()
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useDashboard —— 时间与问候', () => {
  it('按小时给出问候语', () => {
    const store = makeStore()
    const cases = [
      [3, '凌晨好'],
      [9, '上午好'],
      [13, '中午好'],
      [15, '下午好'],
      [20, '晚上好']
    ]
    for (const [hour, expected] of cases) {
      freezeAt(2026, 10, 8, hour)
      const dash = useDashboard(store)
      expect(dash.greeting.value).toBe(expected)
      vi.useRealTimers()
    }
  })

  it('今日日期串带年月日和星期', () => {
    freezeAt(2026, 10, 8)
    const dash = useDashboard(makeStore())
    expect(dash.todayDateStr.value).toBe('10月8日 · 周四')
  })
})

describe('useDashboard —— 本地月份（回归：曾用 toISOString 算成上个月）', () => {
  it('toMonthStr 取本地月份，而不是 UTC 月份', () => {
    // 本地 1 月 1 日 00:30。东八区此刻 UTC 还停在去年 12 月 31 日。
    const d = new Date(2026, 0, 1, 0, 30)
    expect(toMonthStr(d)).toBe('2026-01')

    // 旧实现就是 toISOString().slice(0,7)。在东八区它会把这个时刻算成 2025-12，
    // 于是「本月谈话」在每月 1 号早上会去数上个月的数据。
    // 只有东半球（时区偏移为负）才会暴露这个差异，所以在条件里断言。
    if (d.getTimezoneOffset() < 0) {
      expect(d.toISOString().slice(0, 7)).not.toBe('2026-01')
    }
  })

  it('shiftMonth 能跨年回退', () => {
    expect(shiftMonth(-1, new Date(2026, 0, 15))).toBe('2025-12')
    expect(shiftMonth(-1, new Date(2026, 2, 15))).toBe('2026-02')
    expect(shiftMonth(1, new Date(2026, 11, 15))).toBe('2027-01')
  })

  it('本月谈话只数本地当月', () => {
    freezeAt(2026, 10, 8)
    const store = makeStore({
      talks: [
        { id: 'a', date: '2026-10-01', studentName: '甲' },
        { id: 'b', date: '2026-10-31', studentName: '乙' },
        { id: 'c', date: '2026-09-30', studentName: '丙' },
        { id: 'd', date: '', studentName: '丁' }
      ]
    })
    expect(useDashboard(store).monthTalkCount.value).toBe(2)
  })
})

describe('useDashboard —— 今日待办', () => {
  const store = () =>
    makeStore({
      tasks: [
        { id: 't1', title: '已完成', status: 'done', dueDate: '2026-10-01' },
        { id: 't2', title: '后天到期', status: 'todo', dueDate: '2026-10-10' },
        { id: 't3', title: '已逾期', status: 'doing', dueDate: '2026-10-01' },
        { id: 't4', title: '今天到期', status: 'todo', dueDate: '2026-10-08' },
        { id: 't5', title: '没有截止日期', status: 'todo', dueDate: '' }
      ]
    })

  it('排除已完成，逾期的排最前，其余按截止日排序', () => {
    freezeAt(2026, 10, 8)
    const titles = useDashboard(store()).todayTasks.value.map(t => t.title)
    expect(titles).toEqual(['已逾期', '今天到期', '后天到期', '没有截止日期'])
  })

  it('最多 8 条', () => {
    freezeAt(2026, 10, 8)
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: `t${i}`,
      title: `任务${i}`,
      status: 'todo',
      dueDate: `2026-11-${String(i + 1).padStart(2, '0')}`
    }))
    expect(useDashboard(makeStore({ tasks: many })).todayTasks.value).toHaveLength(8)
  })

  /** 「最后一厘米」批次 3.2：勾选后的计数反馈（没这个数字，用户只看到一条消失）。 */
  it('今天勾掉的条数按 completedAt 计，昨天/没时间戳的不算', () => {
    freezeAt(2026, 10, 8)
    const dash = useDashboard(makeStore({
      tasks: [
        { id: 'a', title: '今天完成', status: 'done', completedAt: '2026-10-08' },
        { id: 'b', title: '昨天完成', status: 'done', completedAt: '2026-10-07' },
        { id: 'c', title: '没有完成时间', status: 'done' },
        { id: 'd', title: '还没做', status: 'todo', dueDate: '2026-10-08' }
      ]
    }))
    expect(dash.doneTodayCount.value).toBe(1)
    // 首页列表只摆未完成的；标题里「已完成 N/M」的 M 由两者相加得到
    expect(dash.todayTasks.value).toHaveLength(1)
  })

  it('逾期判定与逾期天数', () => {
    freezeAt(2026, 10, 8)
    const dash = useDashboard(store())
    expect(dash.overdueCount.value).toBe(1)
    // 名字带 Task：dates.js 里另有一个 isOverdue(date)，签名不同。
    expect(dash.isTaskOverdue({ dueDate: '2026-10-01', status: 'todo' })).toBe(true)
    // 已完成的即使过期也不算逾期
    expect(dash.isTaskOverdue({ dueDate: '2026-10-01', status: 'done' })).toBe(false)
    expect(dash.isTaskOverdue({ dueDate: '', status: 'todo' })).toBe(false)
  })
})

/**
 * 人员口径。这四个数字是首页「学生分布」和两个工作流卡片的全部输入，
 * 以前只按记录条数数，于是删掉学生后 KPI 不下降、还会被 Math.max(0,…)
 * 把负数盖住。下面每条都对应一个具体踩过的坑。
 */
describe('useDashboard —— 人员口径', () => {
  const store = () =>
    makeStore({
      students: [
        { id: 's1', name: '张三' },
        { id: 's2', name: '李四' },
        { id: 's3', name: '王五' },
        { id: 's4', name: '赵六' }
      ],
      focus: [
        { id: 'f0', studentName: '赵六', level: 'L0' },
        { id: 'f1', studentName: '张三', level: 'L1' },
        { id: 'f2', studentName: '李四', level: 'L2' },
        { id: 'f3', studentName: '王五', level: '' }
      ],
      psych: [
        { id: 'p1', studentName: '张三', riskLevel: '高危' },
        { id: 'p2', studentName: '李四', riskLevel: '高危', relieved: true },
        { id: 'p3', studentName: '王五', riskLevel: '中危' }
      ]
    })

  it('重点学生只算非 L0 且 level 非空', () => {
    expect(useDashboard(store()).focusCount.value).toBe(2)
  })

  it('心理危机只算未解除的', () => {
    expect(useDashboard(store()).crisisCount.value).toBe(1)
  })

  // 心理摸排表单写的是 riskLevel（高危/中危/低危/正常），只有示例数据写
  // level: '危机'。原先这里只认后者，用户自己录入的记录一条都算不上。
  it('心理危机认表单的 riskLevel=高危（原先只认示例数据的 level=危机，恒为 0）', () => {
    const dash = useDashboard(makeStore({
      students: [{ id: 's1', name: '张三' }],
      psych: [{ id: 'p1', studentName: '张三', riskLevel: '高危' }]
    }))
    expect(dash.crisisCount.value).toBe(1)
  })

  it('同一个人留多条记录只算一个人', () => {
    const dash = useDashboard(makeStore({
      students: [{ id: 's1', name: '张三' }, { id: 's2', name: '李四' }],
      focus: [
        { id: 'f1', studentName: '张三', level: 'L1' },
        { id: 'f2', studentName: '张三', level: 'L2' }
      ]
    }))
    expect(dash.focusCount.value).toBe(1)
  })

  // 删学生走 detachStudent({ cascade: false })：只清 studentId、保留 studentName。
  // 不查名录的话，被删掉的学生会一直计进「重点关注」。
  it('删掉的学生不再计进重点学生', () => {
    const dash = useDashboard(makeStore({
      students: [{ id: 's1', name: '张三' }],
      focus: [
        { id: 'f1', studentName: '张三', level: 'L1' },
        { id: 'f2', studentName: '已经删掉的人', level: 'L1' }
      ]
    }))
    expect(dash.focusCount.value).toBe(1)
  })

  it('毕业生仍算（studentByName 会查往届），只有真删掉才掉出统计', () => {
    const dash = useDashboard(makeStore({
      students: [],
      alumni: [{ id: 'a1', name: '张三' }],
      focus: [{ id: 'f1', studentName: '张三', level: 'L1' }]
    }))
    expect(dash.focusCount.value).toBe(1)
  })

  it('其余在读 = 学生总数 - 被标记的人，且三块相加等于总数', () => {
    const dash = useDashboard(store())
    const total = dash.focusOnlyCount.value + dash.crisisCount.value + dash.normalCount.value
    expect(total).toBe(4)
  })

  it('既是重点关注又是心理危机的人只算进危机那一块（互斥，否则饼图会重复计）', () => {
    const dash = useDashboard(makeStore({
      students: [{ id: 's1', name: '张三' }],
      focus: [{ id: 'f1', studentName: '张三', level: 'L1' }],
      psych: [{ id: 'p1', studentName: '张三', riskLevel: '高危' }]
    }))
    expect(dash.focusCount.value).toBe(1)
    expect(dash.crisisCount.value).toBe(1)
    expect(dash.focusOnlyCount.value).toBe(0)
    expect(dash.normalCount.value).toBe(0)
  })

  it('其余在读数不出负数，也不靠 Math.max 掩盖', () => {
    const dash = useDashboard(makeStore({
      students: [{ id: 's1', name: '张三' }, { id: 's2', name: '李四' }],
      focus: [
        { id: 'f1', studentName: '张三', level: 'L1' },
        { id: 'f2', studentName: '张三', level: 'L2' }
      ]
    }))
    expect(dash.normalCount.value).toBe(1)
  })
})

describe('useDashboard —— 工作流状态（回归：这两个键以前全项目没人写过）', () => {
  it('从没备份过就显示「从未」，而不是写死的「手动」', () => {
    freezeAt(2026, 10, 8)
    expect(useDashboard(makeStore()).backupStatus.value).toBe('从未')
    expect(useDashboard(makeStore()).recentImportCount.value).toBe('从未')
  })

  it('记录过就显示相对时间', () => {
    freezeAt(2026, 10, 8, 12, 0)
    const threeDaysAgo = new Date(2026, 9, 5, 12, 0).toISOString()
    const store = makeStore({
      settings: {
        lastBackupAt: threeDaysAgo,
        importHistory: [{ at: threeDaysAgo, students: 42 }]
      }
    })
    const dash = useDashboard(store)
    expect(dash.backupStatus.value).toBe('3天前')
    expect(dash.recentImportCount.value).toBe('3天前')
  })

  it('importHistory 不是数组时不炸', () => {
    const dash = useDashboard(makeStore({ settings: { importHistory: 'oops' } }))
    expect(dash.recentImportCount.value).toBe('从未')
  })
})

describe('useDashboard —— 数据洞察', () => {
  it('谈话覆盖率封顶 100%（谈话对象可能不在花名册上）', () => {
    freezeAt(2026, 10, 8)
    const store = makeStore({
      students: [{ id: 's1' }, { id: 's2' }],
      talks: [
        { id: 'k1', date: toDateStr(), studentName: '甲' },
        { id: 'k2', date: toDateStr(), studentName: '乙' },
        { id: 'k3', date: toDateStr(), studentName: '丙' }
      ]
    })
    const coverage = useDashboard(store).insights.value[1]
    // 3 个谈话对象 / 2 个在册学生 —— 以前会显示 150%
    expect(coverage.value).toBe('100%')
    expect(coverage.desc).toBe('覆盖 3 / 2 人')
    expect(coverage.note).toBe('有谈话对象不在花名册，建议补建档')
    expect(coverage.level).toBe('warn')
  })

  it('没有学生时占比类指标是 0 而不是 NaN', () => {
    freezeAt(2026, 10, 8)
    const list = useDashboard(makeStore()).insights.value
    expect(list.map(i => i.value)).toEqual(['0%', '0%', '0%'])
  })

  it('逾期率超过 30% 标红', () => {
    freezeAt(2026, 10, 8)
    const store = makeStore({
      tasks: [
        { id: 't1', status: 'todo', dueDate: '2026-10-01' },
        { id: 't2', status: 'todo', dueDate: '2026-10-02' },
        { id: 't3', status: 'todo', dueDate: '2026-12-01' }
      ]
    })
    const first = useDashboard(store).insights.value[0]
    expect(first.value).toBe('67%')
    expect(first.level).toBe('danger')
  })
})

describe('useDashboard —— 趋势与 KPI', () => {
  it('趋势图固定 6 个月，两条曲线长度与 x 轴一致', () => {
    freezeAt(2026, 10, 8)
    const data = useDashboard(makeStore()).trendChartData.value
    expect(data.series).toHaveLength(2)
    expect(data.xAxis.data).toEqual(['5月', '6月', '7月', '8月', '9月', '10月'])
    expect(data.series[0].data).toHaveLength(6)
    expect(data.series[1].data).toHaveLength(6)
  })

  it('趋势图落在正确的月份桶里', () => {
    freezeAt(2026, 10, 8)
    const store = makeStore({
      talks: [{ id: 'k', date: '2026-08-15', studentName: '甲' }],
      tasks: [{ id: 't', status: 'done', completedAt: '2026-10-02' }]
    })
    const data = useDashboard(store).trendChartData.value
    // x 轴是 5..10 月，8 月是第 4 个（下标 3），10 月是最后一个
    expect(data.series[0].data[3]).toBe(1)
    expect(data.series[1].data[5]).toBe(1)
  })

  it('KPI 四张卡，首屏只保留能指向行动的状态', () => {
    freezeAt(2026, 10, 8)
    const dash = useDashboard(makeStore())
    const items = dash.kpiItems.value
    expect(items.map(i => i.label)).toEqual(['逾期未办', '在办任务', '重点学生', '心理危机'])
    expect(items[1].trend).toBe(0)
  })

  it('没有逾期或心理危机时使用中性色，不用绿色制造“正常也是警报”的感觉', () => {
    freezeAt(2026, 10, 8)
    const items = useDashboard(makeStore()).kpiItems.value
    expect(items[0].color).toBe('var(--text-3)')
    expect(items[0].bg).toBe('var(--card-2)')
    expect(items[3].color).toBe('var(--text-3)')
    expect(items[3].bg).toBe('var(--card-2)')
    for (const item of items) {
      expect(item.color).not.toMatch(/^#/)
      expect(item.bg).not.toMatch(/^rgba?\(/)
    }
  })

  it('逾期或心理危机数量大于 0 时才使用危险色', () => {
    freezeAt(2026, 10, 8)
    const overdueStore = makeStore({
      students: [{ id: 's1', name: '甲' }],
      tasks: [{ id: 't1', name: '甲', status: 'todo', dueDate: '2026-10-01' }]
    })
    const riskItem = useDashboard(overdueStore).kpiItems.value[0]
    expect(riskItem.color).toBe('var(--danger-ink)')
    expect(riskItem.bg).toBe('var(--danger-soft)')

    const crisisStore = makeStore({
      students: [{ id: 's2', name: '乙' }],
      psych: [{ id: 'p1', studentName: '乙', riskLevel: '高危' }]
    })
    const crisisItem = useDashboard(crisisStore).kpiItems.value[3]
    expect(crisisItem.color).toBe('var(--danger-ink)')
    expect(crisisItem.bg).toBe('var(--danger-soft)')
  })
})

describe('useDashboard —— 今日待办勾选', () => {
  it('勾选写入 completedAt 并落盘，取消则清空', () => {
    freezeAt(2026, 10, 8)
    const store = makeStore({ tasks: [{ id: 't1', title: '甲', status: 'todo', completedAt: '' }] })
    const dash = useDashboard(store)
    const task = store.tasks[0]

    dash.toggleTask(task)
    expect(task.status).toBe('done')
    expect(task.completedAt).toBe('2026-10-08')
    expect(store.markDirty).toHaveBeenCalledWith('tasks')

    dash.toggleTask(task)
    expect(task.status).toBe('todo')
    expect(task.completedAt).toBe('')
  })
})

describe('useDashboard —— 预警', () => {
  it('按严重度排序，默认只显示前 5 条，可展开', () => {
    const store = makeStore({
      students: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, name: `学生${i}` })),
      // focus 必须带 studentId —— buildContext 是按 studentId 找关注记录的
      // （alertRules.js 的 focus.find(f => f.studentId === sid)），只给 level 命不中，
      // 「一级心理关注」这条 critical 规则就不会触发。
      focus: Array.from({ length: 9 }, (_, i) => ({ id: `f${i}`, studentId: `s${i}`, level: 'L1', category: 'psych' }))
    })
    const dash = useDashboard(store)
    expect(dash.alerts.value.length).toBeGreaterThan(5)
    expect(dash.displayedAlerts.value).toHaveLength(5)
    expect(dash.displayedAlerts.value[0].severity).toBe('critical')
    dash.showAllAlerts.value = true
    expect(dash.displayedAlerts.value).toHaveLength(dash.alerts.value.length)
    expect(dash.criticalCount.value).toBeGreaterThan(0)
  })
})
