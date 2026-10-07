import { describe, it, expect } from 'vitest'
import {
  currentPeriod, currentPeriodLabelOf, periodKeyOf, periodKeys, periodLabel, periodOf,
  periodStartDate, pendingStudentsOf, psychGranularity, screenedNamesOf
} from '../src/renderer/src/utils/psychPeriod.js'

/**
 * 心理摸排的「期次」口径。
 *
 * 这个模块存在的理由，与 utils/term.js 对学期做的事是同一件：批次 4c 之前，
 * 「哪一期」只在 Psych.vue 里有一份私有实现（`periodOf` / `periodLabel` 两个局部
 * 函数）。加了「导出待摸排名单 / 导入回收」之后，导入那边**也**要回答"这一期是
 * 哪一期"，两处各算一份的下场是页面上算作本期、导入时算作别期。
 *
 * 下面钉三件在实现里真的会写错的事：
 *   ① **键与显示名是两套**（'2026-10' vs 「2026年10月」）。范围里存键、显示时才
 *      转名；两者混用一次，`scopeMatcher` 就再也圈不中老记录（见 ⑦ 那段）。
 *   ② 按周的口径是"那一周的**周一**"，不是星期日（JS 的 getDay() 里周日是 0，
 *      直接用会让每一期错开一天）。
 *   ③ 「这一期谁摸过了」与「谁还没摸」必须是**互补**的两拨人 —— 各算一份的话，
 *      页头说 40 人待摸排、侧边列表却有 41 个。
 */
const MONTH = { psychPeriod: 'month' }
const WEEK = { psychPeriod: 'week' }
const NO_SETTINGS = {}

describe('① 粒度只看一个设置', () => {
  it('写 week 是按周，其余（含没设置）一律按月', () => {
    expect(psychGranularity(WEEK)).toBe('week')
    expect(psychGranularity(MONTH)).toBe('month')
    expect(psychGranularity(NO_SETTINGS)).toBe('month')
    expect(psychGranularity(undefined)).toBe('month')
  })
})

describe('② 一条日期落在哪一期（键）', () => {
  it('按月：就是年月', () => {
    expect(periodOf('2026-10-08', 'month')).toBe('2026-10')
    expect(periodOf('2026-10-01', 'month')).toBe('2026-10')
  })

  it('按周：落在那一周的**周一**，周日不算下一周的开头', () => {
    // 2026-10-05 是周一，10-11 是周日 —— 同一周里的七天要落回同一个键
    expect(periodOf('2026-10-05', 'week')).toBe('2026-10-05')
    expect(periodOf('2026-10-08', 'week')).toBe('2026-10-05')
    expect(periodOf('2026-10-11', 'week'), '周日是这一周的最后一天，不是下一周的头一天').toBe('2026-10-05')
    expect(periodOf('2026-10-12', 'week'), '到了下周一才是新的一期').toBe('2026-10-12')
  })

  it('没有日期、或日期不成样子 → 空键（进不了任何一期，也不会被硬塞进本期）', () => {
    expect(periodOf('', 'month')).toBe('')
    expect(periodOf(null, 'month')).toBe('')
    expect(periodOf(undefined, 'week')).toBe('')
    expect(periodOf('不是日期', 'week')).toBe('')
  })
})

describe('③ 键 → 显示名', () => {
  it('按月「2026年10月」，月份不补零、也不写成 10月', () => {
    expect(periodLabel('2026-10', 'month')).toBe('2026年10月')
    expect(periodLabel('2026-01', 'month')).toBe('2026年1月')
  })

  it('按周「10-05 ~ 10-11」', () => {
    expect(periodLabel('2026-10-05', 'week')).toBe('10-05 ~ 10-11')
  })

  it('空键返回空串（不编一个「NaN年NaN月」出来）', () => {
    expect(periodLabel('', 'month')).toBe('')
    expect(periodLabel(null, 'week')).toBe('')
  })
})

describe('④ 期次键 → 这一期的第一天（导出名单时预填给「摸排日期」）', () => {
  it('按月补 01，按周就是键本身', () => {
    expect(periodStartDate('2026-10')).toBe('2026-10-01')
    expect(periodStartDate('2026-10-05')).toBe('2026-10-05')
  })

  it('认不出的键返回空串，不编一个日期', () => {
    expect(periodStartDate('')).toBe('')
    expect(periodStartDate('这期')).toBe('')
  })
})

describe('⑤ 今天这一期', () => {
  it('把 now 传进来就与真实时钟无关（测试与"跨零点那一刻"都不用碰系统时间）', () => {
    const now = new Date('2026-10-08T09:00:00')
    expect(currentPeriod(MONTH, now)).toBe('2026-10')
    expect(currentPeriod(WEEK, now)).toBe('2026-10-05')
    expect(currentPeriodLabelOf(MONTH, now)).toBe('2026年10月')
    expect(currentPeriodLabelOf(WEEK, now)).toBe('10-05 ~ 10-11')
  })
})

describe('⑥ 一条记录算在哪一期 —— 返回的是**键**', () => {
  it('键是导入范围里的那套值（2026-10），不是显示名（「2026年10月」）', () => {
    // 这一条是**回归**：`periodKeyOf` 曾经返回 periodLabel 的结果（显示名）。
    // 范围里存的是键，`scopeMatcher` 拿显示名去比键 → 一条老记录都圈不进来 →
    // 导一次名单，每个铺过底的学生都凭空多出一条。
    expect(periodKeyOf({ date: '2026-10-08' }, MONTH)).toBe('2026-10')
    expect(periodKeyOf({ date: '2026-10-08' }, WEEK)).toBe('2026-10-05')
    expect(periodKeyOf({}, MONTH), '没有日期的记录不属于任何一期').toBe('')
  })

  it('它与页面上显示的用的是同一个键：periodLabel(periodKeyOf(r)) 就是页面上那句话', () => {
    const rec = { date: '2026-10-08' }
    expect(periodLabel(periodKeyOf(rec, MONTH), 'month')).toBe('2026年10月')
  })
})

describe('⑦ 期次下拉的候选项', () => {
  const now = new Date('2026-10-08T09:00:00')

  it('本期排最前，其余是数据里出现过的期次（从近到远），不列将来的、不列空的', () => {
    const dates = ['2026-09-03', '2026-08-01', '2026-09-20', '', null, '2026-10-02']
    expect(periodKeys(MONTH, dates, now)).toEqual(['2026-10', '2026-09', '2026-08'])
  })

  it('老记录的期次由日期算 —— 所以传日期进来就够，不需要传记录', () => {
    expect(periodKeys(MONTH, [], now)).toEqual(['2026-10'])
  })
})

describe('⑧ 「这一期谁摸过了」与「谁还没摸」是互补的两拨人', () => {
  const records = [
    { studentName: '张三', date: '2026-10-02' },   // 本期
    { studentName: '李四', date: '2026-09-15' },   // 上一期
    { studentName: '王五', date: '' }              // 没有日期，哪一期都不算
  ]
  const students = [
    { id: 's1', name: '张三', class: '计算机2班' },
    { id: 's2', name: '李四', class: '计算机1班' },
    { id: 's3', name: '王五', class: '计算机1班' },
    { id: 's4', name: '赵六', class: '计算机1班' }
  ]

  it('已摸排 = 只数本期的（上一期的、没日期的都不算）', () => {
    expect([...screenedNamesOf(records, '2026-10', 'month')]).toEqual(['张三'])
  })

  it('待摸排 = 学生名单减去已摸排，按班级排（同班挨着，名单好按班裁开发下去）', () => {
    const pending = pendingStudentsOf(students, records, '2026-10', 'month')
    expect(pending.map(s => s.name)).toEqual(['李四', '王五', '赵六'])
  })

  it('两拨人加起来就是整个名单，不多不少', () => {
    const done = screenedNamesOf(records, '2026-10', 'month')
    const pending = pendingStudentsOf(students, records, '2026-10', 'month')
    expect([...done].length + pending.length).toBe(students.length)
    for (const s of pending) expect(done.has(s.name)).toBe(false)
  })

  it('按周时同样成立（口径换一个粒度，互补关系不变）', () => {
    const wk = [{ studentName: '张三', date: '2026-10-08' }]
    expect([...screenedNamesOf(wk, '2026-10-05', 'week')]).toEqual(['张三'])
    expect(pendingStudentsOf(students, wk, '2026-10-05', 'week').map(s => s.name)).toEqual(['李四', '王五', '赵六'])
  })
})
