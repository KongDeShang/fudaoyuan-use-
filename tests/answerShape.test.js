import { describe, it, expect } from 'vitest'
import {
  SHAPE_SPECS, renderShape, shapeSupportOf, withShape, shapeNoteLines, reconcileFilters, shapeLenses,
  reconcilePerCapitaFilters, bubbleBars, bubbleNote
} from '../src/renderer/src/utils/ai/answerShape.js'
import { buildHtmlReport } from '../src/renderer/src/utils/ai/htmlReport.js'
import { parseShape } from '../src/renderer/src/utils/ai/queryShape.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 第 3 刀 · 3b：**输出形态的渲染与能力表**。
 *
 * 与 queryShape.test.js 的分工：那边钉"问句听成了什么"，这边钉"听出来之后
 * 算成什么、算不了的时候说什么"。
 *
 * 这一批最容易犯的错不是算错，而是**静默降级**：用户问「各班成绩排名」，
 * 收到的却是一段概览，而屏幕上没有一个字说明为什么 —— 那段概览里有"平均得分率
 * 76.9%"，看起来完全像个正常回答。所以下面的用例一半在钉输出，一半在钉
 * "答不了的时候必须说出来"。
 */

/* ────────────── 一份手工数据：人数少到每步都能心算核验 ────────────── */

const STUDENTS = [
  { name: '张伟', class: '计算机1班', gender: '男' },
  { name: '丁一', class: '计算机1班', gender: '男' },
  { name: '李四', class: '计算机2班', gender: '女' },
  { name: '王芳', class: '计算机2班', gender: '女' }
]
const lookup = (n) => STUDENTS.find(s => s.name === n) || null
/** 固定"现在"，否则趋势的桶会随运行日期漂移 */
const NOW = new Date('2026-10-15T10:00:00')
const opts = { lookup, now: NOW }

// 加权平均分（computeScoreStats，按学分加权、每科取最新一次）：
//   计算机1班 = (80 + 40) / 2 = 60      计算机2班 = (90 + 90) / 2 = 90
//   男生 = 60   女生 = 90   —— 于是"男女差 30 分"和"班级差 30 分"是同一个差，
//   分不清两者就没法用这组数据测对比
const SCORES = [
  { studentName: '张伟', subject: '高等数学（一）', score: 80, fullScore: 100, credit: 4, date: '2026-09-10' },
  { studentName: '丁一', subject: '高等数学（一）', score: 40, fullScore: 100, credit: 4, date: '2026-09-11' },
  { studentName: '李四', subject: '数据结构', score: 90, fullScore: 100, credit: 4, date: '2026-09-12' },
  { studentName: '王芳', subject: '数据结构', score: 90, fullScore: 100, credit: 4, date: '2026-08-12' }
]

// 3c-3：除成绩外，每个域一份**最小可用**的行（字段位置与真数据一致：
// 谈话的行有日期字段，考勤的行是 buildContext 的 ctx「每人一条」，
// 就业的行有 status）。少到能心算，但足以让每个候选视角都真的渲染一次。
const TALKS_FOR_LENS = [
  { studentName: '张伟', date: '2026-10-05', topic: '学业' },
  { studentName: '丁一', date: '2026-09-06', topic: '学业' },
  { studentName: '李四', date: '2026-08-07', topic: '生活' }
]
const ATTR = [
  { name: '张伟', class: '计算机1班', gender: '男', monthAttendanceRate: 95, consecutiveAbsent: 0 },
  { name: '丁一', class: '计算机1班', gender: '男', monthAttendanceRate: 85, consecutiveAbsent: 2 },
  { name: '李四', class: '计算机2班', gender: '女', monthAttendanceRate: 100, consecutiveAbsent: 0 }
]
// 落实率 = 已落实 / 总人数（employmentStats），三态各来一个，免得"升学"被当成没落实
const GRAD = [
  { studentName: '张伟', class: '计算机1班', status: '已签约' },
  { studentName: '丁一', class: '计算机1班', status: '待就业' },
  { studentName: '李四', class: '计算机2班', status: '升学' }
]
const TASK_ROWS = [{ title: '交材料', status: 'todo', priority: 'high', dueDate: '2026-10-08' }]
// 心理/重点关注/预警帮扶都是"按某枚举分组"，默认维度不同，各给一行带该字段的
const PSYCH_ROWS = [
  { studentName: '张伟', class: '计算机1班', level: '关注', date: '2026-09-20' },
  { studentName: '李四', class: '计算机2班', level: '一般', date: '2026-09-21' }
]
const WARN_ROWS = [{ studentName: '丁一', class: '计算机1班', status: '跟进中', date: '2026-09-22' }]

const C1 = { kind: 'class', value: '计算机1班', raw: '计算机1班', label: '计算机1班' }
const C2 = { kind: 'class', value: '计算机2班', raw: '计算机2班', label: '计算机2班' }
const M = { kind: 'gender', value: '男', raw: '男生', label: '男生' }
const F = { kind: 'gender', value: '女', raw: '女生', label: '女生' }

const shapeOf = (q, ctx) => parseShape(q, ctx)
const text = (r) => r.draft.lines.join('\n')

/* ───────────────────────── ① 能力表 ───────────────────────── */

describe('① 能力表：哪些域答得了哪些视角（只看表，不看数据）', () => {
  it('成绩四种齐全', () => {
    for (const mode of ['rank', 'group', 'trend']) {
      expect(shapeSupportOf('scores', { mode }).ok, mode).toBe(true)
    }
    expect(shapeSupportOf('scores', { mode: 'compare', sides: [C1, C2] }).ok).toBe(true)
  })

  it('考勤没有日期字段 → 不做趋势；但排名/分组/对比可以', () => {
    expect(shapeSupportOf('attendance', { mode: 'trend', unit: 'month', buckets: 6 }))
      .toEqual({ ok: false, why: '不支持趋势，只能答概览' })
    expect(shapeSupportOf('attendance', { mode: 'rank' }).ok).toBe(true)
  })

  it('就业：按**人**排不了名（每人只有落实/未落实两态），按班级排可以', () => {
    expect(shapeSupportOf('graduate', { mode: 'rank' }).ok).toBe(false)
    expect(shapeSupportOf('graduate', { mode: 'rank' }).why).toContain('按人排不了名')
    expect(shapeSupportOf('graduate', { mode: 'rank', byGroup: 'class' }).ok).toBe(true)
  })

  it('心理只做分组（等级字段两套 schema 并存，见 SHAPE_SPECS 里的说明）', () => {
    expect(shapeSupportOf('psych', { mode: 'group', key: 'class' }).ok).toBe(true)
    expect(shapeSupportOf('psych', { mode: 'rank' }).ok).toBe(false)
    // 说"不支持"时必须点名是哪个形态 —— 只说"不支持"等于让用户自己猜
    expect(shapeSupportOf('psych', { mode: 'rank' }).why).toContain('排名')
  })

  it('宿舍只做趋势；班会只有分组和趋势', () => {
    expect(SHAPE_SPECS.dorm.shapes).toEqual(['trend'])
    expect(shapeSupportOf('meeting', { mode: 'trend', unit: 'month', buckets: 6 }).ok).toBe(true)
    expect(shapeSupportOf('meeting', { mode: 'rank' }).ok).toBe(false)
  })

  it('没登记能力表的域（往届毕业生、规则告警、本月总结）一律如实说不支持', () => {
    for (const d of ['alumni', 'alerts', 'summary']) {
      const s = shapeSupportOf(d, { mode: 'group', key: null })
      expect(s.ok, d).toBe(false)
      expect(s.why).toContain('不支持')
    }
  })

  it('分组维度不对（请假按科目）在能力层就挡下 —— 不在渲染时才失败', () => {
    expect(shapeSupportOf('scores', { mode: 'rank', byGroup: 'building' }).ok).toBe(false)
    expect(shapeSupportOf('scores', { mode: 'rank', byGroup: 'building' }).why).toContain('楼栋')
  })

  it('没说清跟谁对比 / 说了环比：两种"做不了"要分开说', () => {
    expect(shapeSupportOf('scores', { mode: 'compare', sides: null, rangeCompare: false }).why)
      .toContain('没听出要对比哪两方')
    // 环比也分两种：**没说清是哪两段**（问题缺东西）与**认出来了但没日期字段**
    // （数据缺东西）。前者用解析层给的理由（rangeWhy），后者由能力表自己说 ——
    // 两者对用户下一步完全不同：一个要重问，一个换栏目也问不出来
    expect(shapeSupportOf('scores', { mode: 'compare', sides: null, rangeCompare: true, rangeWhy: '没说清跟哪个时间段比' }).why)
      .toContain('没说清跟哪个时间段比')
    const R1 = { kind: 'range', label: '本月', span: '2026-10', from: '2026-10-01', to: '2026-10-31' }
    const R2 = { kind: 'range', label: '上月', span: '2026-09', from: '2026-09-01', to: '2026-09-30' }
    expect(shapeSupportOf('scores', { mode: 'compare', sides: [R1, R2], rangeCompare: true }).ok).toBe(true)
    // 就业登记有 compare 但**没有日期字段**：拿它比"本月 vs 上月"只会得出两边的
    // 落实率一模一样（行是按人组织的一条），所以必须挡住并说明原因
    expect(shapeSupportOf('graduate', { mode: 'compare', sides: [R1, R2], rangeCompare: true }).why)
      .toContain('没有日期字段')
  })
})

/* ───────────────────────── ② 排名 ───────────────────────── */

describe('② 排名：按人 / 按组切堆，按一个度量排序取前 N', () => {
  it('按学生排加权平均分：第一名是 90 分那位，且带出真名 → 不许送叙述层', () => {
    const r = renderShape('scores', SCORES, shapeOf('成绩最好的前3名是谁'), opts)
    expect(r.ok).toBe(true)
    expect(r.draft.lines[0]).toBe('按学生的加权平均分排名（取前 3 名，从高到低）：')
    expect(r.draft.lines[1]).toBe('1. 李四（计算机2班） 90 分')
    expect(r.draft.lines[2]).toBe('2. 王芳（计算机2班） 90 分')
    expect(r.draft.lines[3]).toBe('3. 张伟（计算机1班） 80 分')
    // 姓名密集的文本过不了叙述层的清洗规则（见 answer.js 文件头），必须挡住
    expect(r.draft.containsNames).toBe(true)
    expect(r.draft.narratable).toBe(false)
  })

  it('按班级排（「各班成绩排名」）：没有姓名，可以送叙述层', () => {
    const r = renderShape('scores', SCORES, shapeOf('各班的成绩排名'), opts)
    expect(text(r)).toContain('按班级的加权平均分排名')
    expect(text(r)).toContain('1. 计算机2班 90 分')
    expect(text(r)).toContain('2. 计算机1班 60 分')
    expect(r.draft.containsNames).toBe(false)
    expect(r.draft.narratable).toBe(true)
  })

  it('要的名次多于能排的人：**把缺口说出来**，不把"你要 10 名"悄悄改成"给你 4 名"', () => {
    // 4 个学生，问前 10 名。首行那个 10 是**用户要的数**，所以必须紧跟一句
    // "能排的只有 4 名" —— 不写就是"说了 10 名、只给了 4 行"，用户无从判断是
    // 数据不够还是又被谁悄悄截断了（这行以前正是被 `Math.min(50, n)` 悄悄改掉的那个数，
    // 而且首行还照着改后的 50 印，屏幕上零痕迹）。
    const r = renderShape('scores', SCORES, shapeOf('成绩最好的前10名是谁'), opts)
    expect(r.draft.lines[0]).toBe('按学生的加权平均分排名（取前 10 名，从高到低）：')
    expect(r.draft.lines[1]).toBe('（能排的学生共 4 名，已全部列出）')
    expect(r.draft.lines.filter(l => /^\d\./.test(l))).toHaveLength(4)
  })

  it('要的名次少于能排的人：不加那句缺口说明（够用的时候提它就是噪音）', () => {
    const r = renderShape('scores', SCORES, shapeOf('成绩最好的前2名是谁'), opts)
    expect(r.draft.lines.filter(l => /^\d\./.test(l))).toHaveLength(2)
    expect(text(r)).not.toContain('已全部列出')
  })

  it('按组排名同样说缺口，量词是「个」不是「名」', () => {
    // 2 个班，问前 5 个班。组不是人，写成"能排的班级共 2 名"就成了语病
    const r = renderShape('scores', SCORES, { ...shapeOf('各班的成绩排名'), n: 5 }, opts)
    expect(r.draft.lines[0]).toContain('取前 5 个班级')
    expect(r.draft.lines[1]).toBe('（能排的班级共 2 个，已全部列出）')
  })

  it('升序（挂科最少）：0 的学生**留在榜上**，因为答案正是这批人', () => {
    const r = renderShape('scores', SCORES, shapeOf('谁挂科最少'), opts)
    expect(r.draft.lines[0]).toContain('从少到多')
    // 张伟/李四/王芳 各 0 门，丁一 1 门 —— 4 个人都得在
    expect(r.draft.lines.filter(l => /^\d\./.test(l))).toHaveLength(4)
    expect(text(r)).toContain('张伟（计算机1班） 0 门')
  })

  it('降序（挂科最多）：0 的排掉并写明排了几个 —— 否则榜上"0 门"像在说他也挂科', () => {
    const r = renderShape('scores', SCORES, shapeOf('谁挂科最多'), opts)
    expect(r.draft.lines.filter(l => /^\d\./.test(l))).toEqual(['1. 丁一（计算机1班） 1 门'])
    // 名词用 noneLabel（"不及格记录"），不是度量名（"不及格记录数"）：
    // 后者会写出"没有不及格记录数"这种把量名当物名的句子
    expect(text(r)).toContain('（另有 3 名学生没有不及格记录，未列入）')
  })

  it('按人排"条数"的升序榜要说清分母：一次记录都没有的学生根本不在榜上', () => {
    const TALKS = [
      { studentName: '张伟', date: '2026-09-05' },
      { studentName: '丁一', date: '2026-09-06' },
      { studentName: '李四', date: '2026-09-07' }
    ]
    const r = renderShape('talks', TALKS, shapeOf('谁谈话次数最少'), opts)
    // 王芳一次都没谈过，却不是"最少"的第一名 —— 不说明白就是误导
    expect(text(r)).toContain('只统计有记录的学生')
    expect(text(r)).not.toContain('王芳')
  })


  it('「第一名 / 冠军」只要第 1 名（n=1），不是前 5', () => {
    const r = renderShape('scores', SCORES, shapeOf('谁成绩排第一'), opts)
    expect(r.ok).toBe(true)
    expect(r.draft.lines.filter(l => /^\d\./.test(l))).toEqual(['1. 李四（计算机2班） 90 分'])
  })

  it('一条都算不出来时如实说排不了名，不打印一张空榜', () => {
    const r = renderShape('scores', [{ studentName: '张伟', subject: '高数' }], shapeOf('成绩最好的前3名'), opts)
    expect(text(r)).toContain('没有算得出这个指标的记录，排不了名')
  })
})

/* ───────────────────────── ③ 分组 ───────────────────────── */

describe('③ 分组：按字段切堆，逐堆报条数与度量', () => {
  it('各科成绩：按科目分组，逐科给条数与加权平均分', () => {
    const r = renderShape('scores', SCORES, shapeOf('各科成绩怎么样'), opts)
    expect(r.draft.lines[0]).toBe('按科目分组（共 2 组，按条数降序）：')
    expect(text(r)).toContain('数据结构：2 条，加权平均分 90 分')
    expect(text(r)).toContain('高等数学（一）：2 条，加权平均分 60 分')
  })

  it('条数类度量不写两遍（"2 次，谈话次数 2"），非条数类才带上度量名', () => {
    const TALKS = [
      { studentName: '张伟', date: '2026-09-05' },
      { studentName: '李四', date: '2026-09-06' }
    ]
    expect(text(renderShape('talks', TALKS, shapeOf('各班的谈话分布'), opts)))
      .toContain('计算机1班：1 次')
    expect(text(renderShape('scores', SCORES, shapeOf('成绩按班级分组'), opts)))
      .toContain('计算机1班：2 条，加权平均分 60 分')
  })

  it('⚠️ 界面上的枚举不许以内部值出现：任务状态必须是中文', () => {
    const tasks = [{ status: 'doing' }, { status: 'todo' }, { status: 'todo' }]
    const r = renderShape('tasks', tasks, shapeOf('各状态的任务分布'), opts)
    expect(text(r)).toContain('待办：2 项')
    expect(text(r)).toContain('进行中：1 项')
    expect(text(r)).not.toContain('doing')
    expect(text(r)).not.toContain('todo')
  })

  it('说的维度这个域没有时，退回该域默认维度并在标题里写明（不静默换维度）', () => {
    // 成绩没有"楼栋"这个维度 → 退回默认的"科目"
    const r = renderShape('scores', SCORES, { mode: 'group', key: 'building' }, opts)
    expect(r.draft.lines[0]).toBe('按科目分组（共 2 组，按条数降序）：')
  })

  it('组太多时截断并说明还有多少组，不打印几十行', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      studentName: '张伟', subject: `科目${i}`, score: 80, fullScore: 100, credit: 1
    }))
    const r = renderShape('scores', many, { mode: 'group', key: 'subject' }, opts)
    expect(r.draft.lines.filter(l => l.startsWith('科目'))).toHaveLength(12)
    expect(text(r)).toContain('…等 20 组')
  })
})

/* ───────────────────────── ④ 趋势 ───────────────────────── */

describe('④ 趋势：按时间切堆，空桶保留', () => {
  it('六个月的桶一个不落，没数据的月份写 0（不是跳过）', () => {
    const r = renderShape('scores', SCORES, shapeOf('最近的成绩趋势'), opts)
    expect(r.draft.lines[0]).toBe('近 6 个月的趋势（2026-05 ~ 2026-10）：共 4 条')
    expect(text(r)).toContain('2026-05：0 条')
    // 9 月三条：80/40/90 → 加权平均 70
    expect(text(r)).toContain('2026-09：3 条，加权平均分 70 分')
    expect(text(r)).toContain('2026-08：1 条，加权平均分 90 分')
    expect(text(r)).toContain('2026-10：0 条')
  })

  it('量词全段统一：谈话趋势不能一处写"1 次"、另一处写"0 条"', () => {
    const TALKS = [{ studentName: '张伟', date: '2026-08-05' }]
    const r = renderShape('talks', TALKS, { mode: 'trend', unit: 'month', buckets: 3 }, opts)
    expect(r.draft.lines[0]).toBe('近 3 个月的趋势（2026-08 ~ 2026-10）：共 1 次')
    expect(text(r)).toContain('2026-08：1 次')
    expect(text(r)).toContain('2026-09：0 次')
    expect(text(r)).not.toContain('0 条')
  })

  it('空桶后面不挂"算不出"：六行里五行都是那句话，真信息会被冲掉', () => {
    const r = renderShape('scores', SCORES, shapeOf('最近的成绩趋势'), opts)
    expect(text(r)).not.toContain('算不出')
  })

  it('两种"零"要分开说：窗口里没有记录 vs 记录压根没填日期', () => {
    // ① 有日期，但都在窗口外
    const old = [{ studentName: '张伟', subject: '高数', score: 80, fullScore: 100, date: '2020-01-01' }]
    expect(text(renderShape('scores', old, shapeOf('最近的成绩趋势'), opts)))
      .toContain('这 6 个月里没有记录')
    // ② 连日期字段都没有 —— 数据在库里，但切不出时间轴
    const undated = [{ studentName: '张伟', subject: '高数', score: 80, fullScore: 100 }]
    expect(text(renderShape('scores', undated, shapeOf('最近的成绩趋势'), opts)))
      .toContain('都没有填日期，切不出时间轴')
  })

  it('没有日期字段的域在能力层就挡下（不靠"数据恰好为空"兜住）', () => {
    const r = renderShape('attendance', [{ name: '张伟' }], shapeOf('最近的考勤趋势'), opts)
    expect(r.ok).toBe(false)
    expect(r.why).toBe('不支持趋势，只能答概览')
    // 能力表的判断先于"有没有日期字段" —— 考勤压根没登记趋势这个形态
  })
})

/* ───────────────────────── ⑤ 对比 ───────────────────────── */

describe('⑤ 对比：切成两堆，报两边度量与差值', () => {
  it('两个班级：两边都列出来，再给差值（低 30 分）', () => {
    const r = renderShape('scores', SCORES, { mode: 'compare', sides: [C1, C2] }, opts)
    expect(r.draft.lines[0]).toBe('计算机1班 与 计算机2班 对比（加权平均分）：')
    expect(text(r)).toContain('计算机1班：2 条，加权平均分 60 分')
    expect(text(r)).toContain('计算机2班：2 条，加权平均分 90 分')
    expect(text(r)).toContain('计算机1班 比 计算机2班 低 30 分')
  })

  it('男女对比：方向跟着问句里谁写在前面（写反了结论就整句说反）', () => {
    expect(text(renderShape('scores', SCORES, { mode: 'compare', sides: [M, F] }, opts)))
      .toContain('男生 比 女生 低 30 分')
    expect(text(renderShape('scores', SCORES, { mode: 'compare', sides: [F, M] }, opts)))
      .toContain('女生 比 男生 高 30 分')
  })

  it('分数的差不说百分比，条数的差才说（"高 18.4%"里的分母是谁没人猜得到）', () => {
    expect(text(renderShape('scores', SCORES, { mode: 'compare', sides: [C1, C2] }, opts)))
      .not.toContain('%（')
    const TALKS = [
      { studentName: '张伟', date: '2026-09-05' },
      { studentName: '丁一', date: '2026-09-06' },
      { studentName: '李四', date: '2026-09-07' }
    ]
    expect(text(renderShape('talks', TALKS, { mode: 'compare', sides: [M, F] }, opts)))
      .toContain('男生 比 女生 多 1 次（多 100%）')
  })

  it('⚠️ 一侧没有数据时不许当 0：当 0 会得出"涨了 100%"这种编出来的结论', () => {
    const only = [{ studentName: '张伟', status: '已签约' }]
    const r = renderShape('graduate', only, { mode: 'compare', sides: [M, F] }, opts)
    expect(text(r)).toContain('女生 没有可用数据，算不出差距')
    expect(text(r)).not.toContain('多 ')
  })

  /**
   * 上面那条的**反面**，同样是空侧、结论却必须相反 —— 区别在度量是什么：
   * 平均分/得分率是"算出来"的，没有记录就算不出来；而**条数是"数出来"的**，
   * 一侧没有记录就是确确实实的 0 条。
   * 不把这两种分开，会写出一句自相矛盾的话（线上真跑出来过）：
   *   「24安全1班：0 条，记录条数 算不出」
   * 同一行前半句说"0 条"、后半句说"算不出"，用户只能理解为系统坏了。
   */
  it('但**条数**这类度量，空的一侧就是 0 —— 且不许把度量名在同行里再说一遍', () => {
    const only = [{ studentName: '张伟', date: '2026-09-05' }]   // 只有男生有谈话
    const r = renderShape('talks', only, { mode: 'compare', sides: [M, F] }, opts)
    const lines = r.draft.lines
    expect(lines[0]).toBe('男生 与 女生 对比（谈话次数）：')
    expect(lines[2]).toBe('女生：0 次')          // 是 0，不是"算不出"
    expect(text(r)).not.toContain('算不出')
    // 度量名只在表头出现一次：条数不必说两遍（"0 条，谈话次数 算不出"）
    expect(lines.filter(l => l.includes('谈话次数'))).toHaveLength(1)
    expect(text(r)).toContain('男生 比 女生 多 1 次')
    // 分母是 0 的百分比不给 —— "多 100%" 的 100% 是谁的百分比没人猜得到
    expect(text(r)).not.toContain('（多 100%）')
  })

  it('两边一样时说"相同"，不说"高 0 分"', () => {
    const same = [
      { studentName: '张伟', subject: '高数', score: 80, fullScore: 100, credit: 4 },
      { studentName: '李四', subject: '高数', score: 80, fullScore: 100, credit: 4 }
    ]
    expect(text(renderShape('scores', same, { mode: 'compare', sides: [C1, C2] }, opts)))
      .toContain('两边的加权平均分相同')
  })
})

/* ───────────── ⑤b 环比 / 同比：两侧是两个**时间段** ───────────── */

describe('⑤b 环比：两侧各由自己的日期区间切行', () => {
  const TALKS = [
    { studentName: '张伟', date: '2026-09-05' },
    { studentName: '丁一', date: '2026-09-06' },
    { studentName: '李四', date: '2026-10-05' }
  ]

  it('本月 vs 上月：条数与差值都按两段各自数出来，区间写在名字后面', () => {
    const s = shapeOf('本月的谈话和上个月比怎么样', { now: NOW })
    const r = renderShape('talks', TALKS, s, opts)
    // 光有"本月""上个月"两个词，用户没法核对"上个月"指的是哪几天
    expect(r.draft.lines[0]).toBe('本月（2026-10） 与 上个月（2026-09） 对比（谈话次数）：')
    expect(text(r)).toContain('本月（2026-10）：1 次')
    expect(text(r)).toContain('上个月（2026-09）：2 次')
    expect(text(r)).toContain('本月（2026-10） 比 上个月（2026-09） 少 1 次（少 50%）')
  })

  it('区间的边界是**闭区间**，9 月 30 日与 10 月 1 日各归各月', () => {
    const edge = [
      { studentName: '张伟', date: '2026-09-30' },   // 上月最后一天
      { studentName: '丁一', date: '2026-10-01' }    // 本月第一天
    ]
    const r = renderShape('talks', edge, shapeOf('本月和上个月对比一下谈话', { now: NOW }), opts)
    expect(text(r)).toContain('本月（2026-10）：1 次')
    expect(text(r)).toContain('上个月（2026-09）：1 次')
    expect(text(r)).toContain('两边的谈话次数相同')
  })

  it('一侧没有记录时是 **0 条**，不是"算不出"（条数是数出来的）', () => {
    const only = [{ studentName: '张伟', date: '2026-09-05' }]
    const r = renderShape('talks', only, shapeOf('本月和上个月比怎么样谈话', { now: NOW }), opts)
    expect(text(r)).toContain('本月（2026-10）：0 次')
    expect(text(r)).not.toContain('算不出')
  })

  it('⚠️ 没有日期字段的域比不了两个时间段 —— 明说，别印出两个一模一样的数', () => {
    // 考勤的行是"每人本月一条"，拿它按日期切，两侧会完全一样：
    // 屏幕上是一句形式完美的"两边相同"，而它什么都没测
    expect(shapeSupportOf('attendance', shapeOf('本月和上个月比怎么样考勤', { now: NOW })).why)
      .toContain('没有日期字段')
  })

  it('⚠️ 端到端：时间范围**不能**同时当"筛条件"——否则上个月那侧恒为 0 条', () => {
    // 这是这一档最隐蔽的坑：「本月和上个月比」里，条件抽取会抓到一个月份
    // （本月）当筛条件，数据先被筛成本月，再按区间切两堆 —— 上个月永远是 0。
    // 屏幕上是一句"上个月没有记录，比上月少 100%"，两个数都对，结论全错。
    const store = makeStore({
      talks: [
        { id: 't1', studentName: '张伟', date: '2026-10-05' },
        { id: 't2', studentName: '丁一', date: '2026-09-05' },
        { id: 't3', studentName: '李四', date: '2026-09-06' }
      ]
    })
    const a = answerQuestion('这个月的谈话和上个月比怎么样', store, { now: NOW })
    expect(a.plain).toContain('本月（2026-10）：1 次')
    expect(a.plain).toContain('上个月（2026-09）：2 次')
    expect(a.plain).not.toContain('筛完没有记录')
    // 两侧都数出来了，所以差值是有意义的：少 1 次
    expect(a.plain).toContain('少 1 次')
  })
})

/* ───────────────────────── ⑥ 与概览的关系 ───────────────────────── */

describe('⑥ 没抽到形态 / 答不了形态 → 概览一个字节都不改', () => {
  it('没有 shape 时原样返回（连对象都是同一个）', () => {
    const ov = { lines: ['原来那段概览'], refs: [], narratable: true }
    expect(withShape('scores', SCORES, {}, ov)).toBe(ov)
    expect(withShape('scores', SCORES, { shape: null }, ov)).toBe(ov)
  })

  it('一条记录都没有时也原样返回（"没数据"由概览那套说法管）', () => {
    const ov = { lines: ['原来那段概览'], refs: [] }
    expect(withShape('scores', [], { shape: { mode: 'group', key: 'subject' } }, ov)).toBe(ov)
  })

  it('这个域答不了这个形态时原样返回，由 shapeNoteLines 负责在末尾点名', () => {
    const ov = { lines: ['原来那段概览'], refs: [] }
    const r = withShape('alumni', SCORES, { shape: { mode: 'group', key: null } }, ov)
    expect(r).toBe(ov)
  })

  it('端到端：没形态词的问法输出里不该出现任何形态字样', () => {
    const store = makeStore()
    for (const q of ['成绩怎么样', '本月谈话情况', '就业落实率怎么样']) {
      const a = answerQuestion(q, store, { now: NOW })
      expect(a.plain, q).not.toMatch(/排名（取前|按.+分组（共|个趋势（|与.+对比（/)
    }
  })

  it('端到端：形态词用不上时**保留概览并说明原因**（静默降级是最坏的失败）', () => {
    const store = makeStore()
    // 心理只支持分组 → "排名"这个形态它答不了，但概览必须还在
    const a = answerQuestion('心理摸排排名', store, { now: NOW })
    expect(a.plain).toContain('心理摸排')
    expect(a.plain).toContain('不支持排名')
    // 本条只命中一个栏目 → 走"合并成一句"的写法（根因在问题本身时不说第二遍）
    expect(a.plain).toContain('上面答的是各栏目的概览')
    // 而且概览本身必须还在：不能因为形态答不了就把那一段也吞掉
    expect(a.plain).toContain('高危或危机状态')
  })

  it('端到端：心理/预警帮扶支持趋势了（记录带日期，随时间累计）', () => {
    const store = makeStore()
    const p = answerQuestion('心理摸排近半年趋势', store, { now: NOW })
    expect(p.shapeMode).toBe('trend')
    expect(p.plain).toContain('近 6 个月的趋势')
    // 条数断言**不能用 fixture 的相对日期**：NOW 钉在 2026-10-15，而 dayOffset(-6)
    // 是按**真实今天**算的 —— 2026-11-07 起它滑出「近 6 个月」，这条断言随即翻红
    // （本用例自己预测过这一天）。把预警日期显式钉进窗口内，断言只测「趋势形态 + 累计条数」。
    const w = answerQuestion('预警帮扶近半年趋势', makeStore({
      warnhelp: [
        { id: 'w1', studentName: '丁一', warnType: '成绩预警', status: '预警中', date: '2026-10-02' },
        { id: 'w2', studentName: '李四', warnType: '学分预警', status: '已帮扶', date: '2026-09-15' }
      ]
    }), { now: NOW })
    expect(w.shapeMode).toBe('trend')
    expect(w.plain).toContain('共 2 条')
    // 「这个月」会把没记录的月份筛空 → 诚实报"筛完没有记录"而不是硬画空趋势。
    //
    // 这一条**必须自己钉死日期**：fixture 里的 dayOffset 是相对**真实今天**算的
    // （riskRadar / workSummarySync 那些用例要靠它才是"本月记录"），而这里的 NOW
    // 钉死在 2026-10-15。平时两者月份相同、看不出问题；一到 2026-10-07，
    // dayOffset(-6) 就滑进十月，本月不再是空的 —— 这条断言会随日历自己翻红。
    // 用一份日期在九月的预警，把"这个月"与"近半年"分开。
    const sept = makeStore({
      warnhelp: [
        { id: 'w1', studentName: '丁一', warnType: '成绩预警', status: '预警中', date: '2026-09-25' },
        { id: 'w2', studentName: '李四', warnType: '学分预警', status: '已帮扶', date: '2026-09-10' }
      ]
    })
    const s = answerQuestion('预警帮扶这个月趋势', sept, { now: NOW })
    expect(s.shapeMode).toBeNull()
    expect(s.plain).toContain('筛完没有记录')
  })
})

/* ───────────────────── ⑥b 结构化卡片（3c-2）───────────────────── */

describe('⑥b 卡片：与正文是**同一批数字的两种摆法**', () => {
  const cardsOf = (r) => r.draft.cards || []

  it('卡片上的每个数都能在正文里找到同一串字（图和字不许对不上）', () => {
    // 这是这一批最要紧的一条：两处渲染同一件事时，最坏的失败不是画错，
    // 而是**画对了却和正文差一位小数** —— 用户不知道该信哪个，而且看不出来
    const cases = [
      renderShape('scores', SCORES, shapeOf('成绩最好的前5名是谁'), opts),
      renderShape('scores', SCORES, shapeOf('各科成绩怎么样'), opts),
      renderShape('scores', SCORES, shapeOf('男生和女生的成绩哪个好'), opts)
    ]
    for (const r of cases) {
      const lines = r.draft.lines
      for (const c of cardsOf(r)) {
        const rows = c.kind === 'bars' ? c.rows : c.points
        expect(rows.length, c.title).toBeGreaterThan(0)
        for (const row of rows) {
          expect(row.text, `${c.title} / ${row.label}`).toBeTruthy()
          expect(
            lines.some(l => l.includes(row.label) && l.includes(row.text)),
            `${row.label} ${row.text} 不在正文里`
          ).toBe(true)
        }
        // 标题就是正文第一行去掉冒号，不另写一句
        expect(c.title).toBe(lines[0].replace(/[：:]\s*$/, ''))
      }
    }
  })

  it('卡片新带的 rank / meta / metric 也都能在正文里找到（约定 ④ 的另一半）', () => {
    // `answerLayout.displayLines` 靠这三样来判断"正文那一行可以去掉"：
    // 卡片把那一行的每一样都画出来了，去掉才不丢东西。所以它们必须**来自正文**，
    // 不能是卡片自己编的 —— 编一个数出来，正文那边就会照着它把那行删掉。
    const cases = [
      renderShape('scores', SCORES, shapeOf('成绩最好的前5名是谁'), opts),
      renderShape('scores', SCORES, shapeOf('各科成绩怎么样'), opts),
      renderShape('scores', SCORES, shapeOf('男生和女生的成绩哪个好'), opts)
    ]
    for (const r of cases) {
      const lines = r.draft.lines
      for (const c of cardsOf(r)) {
        for (const row of c.kind === 'bars' ? c.rows : c.points) {
          const owner = lines.find(l => l.includes(row.label) && l.includes(row.text))
          expect(owner, `${c.title} / ${row.label}`).toBeTruthy()
          if (row.rank != null) expect(owner.startsWith(`${row.rank}. `), `${row.label} 的名次 ${row.rank}`).toBe(true)
          if (row.meta) expect(owner, `${row.label} 的样本量 ${row.meta}`).toContain(row.meta)
        }
        if (c.metric) expect(lines.some(l => l.includes(c.metric)), c.metric).toBe(true)
      }
    }
    // 条数类度量的 text 本身就是"2 条"，不必再挂一份 meta
    const countCase = renderShape('talks', [
      { studentName: '张伟', date: '2026-10-05' }
    ], shapeOf('按班级分组', { now: NOW }), opts)
    for (const c of cardsOf(countCase)) {
      for (const row of c.rows || []) expect(row.meta).toBeUndefined()
    }
  })

  it('排名：柱子取的是榜上那几个人，值就是榜上那个值', () => {
    const r = renderShape('scores', SCORES, shapeOf('成绩最好的前5名是谁'), opts)
    const c = cardsOf(r)[0]
    expect(c.kind).toBe('bars')
    expect(c.unit).toBe('分')
    expect(c.rows.map(x => x.label)).toEqual(['李四（计算机2班）', '王芳（计算机2班）', '张伟（计算机1班）', '丁一（计算机1班）'])
    expect(c.rows[0]).toMatchObject({ value: 90, text: '90 分' })
  })

  it('对比：两根柱子 + 差值那一句**原样**取自正文的最后一行', () => {
    const r = renderShape('scores', SCORES, shapeOf('男生和女生的成绩哪个好'), opts)
    const c = cardsOf(r)[0]
    expect(c.rows.map(x => x.label)).toEqual(['男生', '女生'])
    expect(c.delta).toBe(r.draft.lines[r.draft.lines.length - 1])
    expect(c.delta).toContain('比')
  })

  it('趋势：空桶画成 0 高，一根不能少（少了就成了另一条曲线）', () => {
    const rows = [{ studentName: '张伟', date: '2026-10-05' }, { studentName: '丁一', date: '2026-09-05' }]
    const c = renderShape('talks', rows, shapeOf('近6个月的谈话趋势', { now: NOW }), opts).draft.cards[0]
    expect(c.kind).toBe('trend')
    expect(c.points).toHaveLength(6)
    expect(c.points.filter(p => p.value === 0)).toHaveLength(4)
    expect(c.unit).toBe('次')
  })

  it('全是 0 的趋势不给卡片：一条贴着轴的直线不说明任何事，正文已经说了"没有记录"', () => {
    const rows = [{ studentName: '张伟', date: '2020-01-05' }]
    const r = renderShape('talks', rows, shapeOf('近6个月的谈话趋势', { now: NOW }), opts)
    expect(cardsOf(r)).toHaveLength(0)
    expect(text(r)).toContain('没有记录')
  })

  it('算不出的一侧照样是一行，只是没有柱子（写成"算不出"，不是 0 分）', () => {
    // 一侧没有记录时是"算不出"，不是 0 分；卡片把他画成 0 就是凭空造了一个数。
    // 界面那边拿到 value: null 会画 0 宽 —— 所以这里必须钉住"是 null 而不是 0"
    const rows = [{ studentName: '张伟', subject: '高数', score: 80, fullScore: 100, credit: 4 }]
    const c = renderShape('scores', rows, shapeOf('男生和女生的成绩哪个好'), opts).draft.cards[0]
    expect(c.rows).toHaveLength(2)
    const none = c.rows.find(x => x.label === '女生')
    expect(none.text).toBe('算不出')
    expect(none.value).toBeNull()
    expect(c.rows.find(x => x.label === '男生').value).toBe(80)
  })

  it('榜单很长时卡片带**全部**行；截到 12 条是气泡的事，报告页全画', () => {
    // 这里原来断言卡片自己被截到 12 条、note 里写"完整数字见上面的文字"。
    // 那个截断在**数据层**，于是报告页（"看全"就是它存在的理由）拿到的是同一份
    // 12 条：一张标题写着「取前 20 名」的图只画 12 根柱子，页面上没有任何一处
    // 能让人察觉少了 8 条。截多少根柱子是视图的事 —— 卡片给全，谁画得少谁自己截。
    const many = Array.from({ length: 20 }, (_, i) => ({
      studentName: `学生${i}`, subject: '高数', score: 60 + i, fullScore: 100, credit: 4
    }))
    const c = renderShape('scores', many, shapeOf('成绩最好的前20名是谁'), opts).draft.cards[0]
    expect(c.rows).toHaveLength(20)
    expect(c.note).toBeUndefined()
    // 气泡只画前 12 条，并给一句不含数字的说明
    expect(bubbleBars(c)).toHaveLength(12)
    expect(bubbleNote(c)).toContain('完整数字见上面的文字')
    expect(bubbleNote(c)).not.toMatch(/\d/)
    // 报告页看到的是全部 20 条
    const html = buildHtmlReport({ authority: 'x', cards: [c] })
    expect((html.match(/class="bar-row"/g) || [])).toHaveLength(20)
  })

  it('短榜不截，气泡也不多嘴', () => {
    const few = Array.from({ length: 3 }, (_, i) => ({
      studentName: `学生${i}`, subject: '高数', score: 60 + i, fullScore: 100, credit: 4
    }))
    const c = renderShape('scores', few, shapeOf('成绩最好的前3名是谁'), opts).draft.cards[0]
    expect(bubbleBars(c)).toHaveLength(3)
    expect(bubbleNote(c)).toBe('')
  })

  it('形态答不了时不产生卡片（概览的卡片一张都不许漏到界面上）', () => {
    const ov = { lines: ['原来那段概览'], refs: [], cards: [{ kind: 'bars', title: '旧的', rows: [] }] }
    const out = withShape('alumni', SCORES, { shape: { mode: 'group', key: null } }, ov)
    expect(out).toBe(ov)
  })

  it('形态生效时卡片是**顶掉**概览的卡片，不是追加', () => {
    const ov = { lines: ['原来那段概览'], refs: [], cards: [{ kind: 'bars', title: '旧的', rows: [{ label: 'x', value: 1, text: '1 分' }] }] }
    const out = withShape('scores', SCORES, { shape: shapeOf('各科成绩怎么样') }, ov)
    expect(out.cards).toHaveLength(1)
    expect(out.cards[0].title).not.toBe('旧的')
  })

  it('端到端：卡片要一路活到 answer 上（draft 里有、answer 里没有 = 界面上什么都没有）', () => {
    const a = answerQuestion('各科成绩怎么样', makeStore(), { now: NOW })
    expect(a.cards).toHaveLength(1)
    const c = a.cards[0]
    expect(c.kind).toBe('bars')
    // 穿到最外层之后仍然和正文对得上 —— 中间任何一层把 text 丢掉，
    // 界面就只剩一排没有数字的柱子
    for (const row of c.rows) {
      expect(row.text, row.label).toBeTruthy()
      expect(a.plain, `${row.label} ${row.text}`).toContain(row.text)
    }
  })

  it('一句话问到三个域时，三张卡片各画各的 —— 标题一样也不许合掉', () => {
    // 「成绩、考勤、谈话按班级分组」三个域都按班级切，标题逐字相同。
    // 按标题去重能把三张合成一张：图上只有一组柱子，而正文有三段，
    // 用户会以为另外两段没有图可看。
    const a = answerQuestion('成绩、考勤、谈话按班级分组', makeStore(), { now: NOW })
    expect(a.ids).toEqual(['scores', 'attendance', 'talks'])
    expect(a.cards).toHaveLength(3)
    expect(new Set(a.cards.map(c => c.title)).size).toBe(1)
    // 每张的名字确实是那个域的（分组名都是班级，但取值来自各自的记录）
    for (const c of a.cards) expect(c.rows.length).toBeGreaterThan(0)
  })
})

/* ────────────── ⑥c 「换个视角」的候选清单（3c-3）────────────── */

describe('⑥c shapeLenses：换视角的按钮由能力表说了算', () => {
  const labels = (id, cur) => shapeLenses(id, cur, NOW).map(l => l.label)

  it('成绩五种形态齐全 → 五个候选，名字就是用户看得懂的那几个动作', () => {
    // 人均排在排名之后：先去点"按人排名"看谁是第一名，再点"人均不及格记录数"
    // 看整体摊开是多少 —— 顺过来是"先看极端，再看平均"，反过来读着别扭。
    expect(labels('scores')).toEqual([
      '按人排名', '人均不及格记录数', '按科目分组', '看近半年趋势', '和上个月比'
    ])
  })

  it('当前已经在看的这个视角不再列一遍（点了等于原样重问）', () => {
    const l = shapeLenses('scores', 'rank', NOW)
    expect(l.map(x => x.mode)).toEqual(['percapita', 'group', 'trend', 'compare'])
    expect(labels('scores', 'rank')).not.toContain('按人排名')
  })

  it('心理：人均 + 分组 + 趋势三个视角（记录带日期，随时间累计），当前是分组时不给分组', () => {
    expect(labels('psych')).toEqual(['人均记录条数', '按班级分组', '看近半年趋势'])
    expect(shapeLenses('psych', 'group', NOW).map(x => x.mode)).toEqual(['percapita', 'trend'])
  })

  it('没有日期字段的域不给趋势、也不给环比，对比退成男女 —— 按钮点了要有东西看', () => {
    const l = shapeLenses('attendance', null, NOW)
    expect(l.map(x => x.mode)).toEqual(['rank', 'percapita', 'group', 'compare'])
    expect(labels('attendance')).not.toContain('看近半年趋势')
    expect(labels('attendance')).not.toContain('和上个月比')
    expect(labels('attendance')).toContain('男生和女生比')
  })

  it('按人排不了名的域（就业）→ 排名按钮改成按班级排', () => {
    const rank = shapeLenses('graduate', null, NOW).find(l => l.mode === 'rank')
    expect(rank.label).toBe('按班级排名')
    expect(rank.shape.byGroup).toBe('class')
  })

  it('没登记的域一个按钮都不给（宁可没有，也不给个点了没反应的）', () => {
    expect(shapeLenses('不存在', null, NOW)).toEqual([])
    expect(shapeLenses(null, null, NOW)).toEqual([])
  })

  it('环比的候选自带你这一段：本月 与 上个月，两个月都写出来了', () => {
    const c = shapeLenses('scores', null, NOW).find(l => l.mode === 'compare')
    const [cur, prev] = c.shape.sides
    expect([cur.label, prev.label]).toEqual(['本月', '上个月'])
    // 区间来自 parseTimeRange / prevOf（与用户亲手打「本月和上个月比」同一套日历）
    expect(cur.span).toBe('2026-10')
    expect(prev.span).toBe('2026-09')
    expect(cur.from).toBe('2026-10-01')
    expect(prev.from).toBe('2026-09-01')
    // 顺序是【本月, 上个月】：差值要能读成"比上月多了还是少了"
    expect(cur.from > prev.from).toBe(true)
  })

  it('⚠️ 每一个候选都必须真的答得出来（按钮点了不能是"没反应"）', () => {
    // 界面上没有任何办法区分"按钮没用"和"点了但结果一样" ——
    // 所以这条把每个域的每个候选都喂给 renderShape 走一遍，跟真正渲染同一条路
    const rows = {
      scores: SCORES, talks: TALKS_FOR_LENS, attendance: ATTR,
      graduate: GRAD, tasks: TASK_ROWS, psych: PSYCH_ROWS,
      focus: PSYCH_ROWS, warnhelp: WARN_ROWS
    }
    for (const id of Object.keys(SHAPE_SPECS)) {
      for (const l of shapeLenses(id, null, NOW)) {
        const r = renderShape(id, rows[id] || [], l.shape, opts)
        expect(r.ok, `${id} / ${l.label}：${r.why || ''}`).toBe(true)
      }
    }
  })

  it('⚠️ 端到端：每个候选点下去都答得出**那一种视角**，而且会记下自己用的是哪一种', () => {
    // renderShape 能过只是"渲染器不挑数据"。这里走的是界面真正的顺序：
    // **拿原问句重问一遍**，只把视角换成点中的那一个（chatSession.sendLens）——
    // 于是要确认两件事：答案确实换了形态（不是"概览原样返回"），
    // 以及 shapeMode 落了回来（否则界面不知道该把哪个按钮藏掉）。
    const store = makeStore({ scores: SCORES })
    const q = '成绩怎么样'
    // 用户没说要哪种视角 → 概览，shapeMode 必须是 null（不能顺手记成一个默认视角）
    expect(answerQuestion(q, store, { now: NOW }).shapeMode).toBeNull()
    for (const l of shapeLenses('scores', null, NOW)) {
      const a = answerQuestion(q, store, { now: NOW, shape: l.shape })
      expect(a.shapeMode, `${l.label} 没记住视角`).toBe(l.mode)
      // 概览的第一句是"平均得分率 …"，形态生效时整份顶掉，一个字都不该剩下
      expect(a.plain, `${l.label} 答的还是概览`).not.toContain('平均得分率')
      // 正文与渲染器逐字相同：把渲染器那几行原样搬进 answer 的是 withShape，
      // 这条路上**没有第二处格式化**，所以每一行都应当逐字出现在 plain 里
      for (const ln of renderShape('scores', SCORES, l.shape, opts).draft.lines) {
        expect(a.plain, `${l.label} 少了「${ln}」`).toContain(ln)
      }
    }
  })

  it('shapeMode 只在**真的换了视角**时才算数（答不了形态时不能声称在按某视角看）', () => {
    // 按钮藏掉的依据就是这个字段：若"答不了"也写上一个视角，界面会把
    // 那个按钮藏起来，而屏幕上还是概览 —— 用户再没有别的入口能回到那个视角
    const store = makeStore({ scores: SCORES })
    const a = answerQuestion('成绩怎么样', store, { now: NOW, shape: { mode: 'trend', unit: 'month', buckets: 6 } })
    // 成绩有 dateField，趋势答得了，所以这条只是把"答得了"钉住 ——
    // 真正的"答不了"用考勤（无日期字段）测
    expect(a.shapeMode).toBe('trend')
    const b = answerQuestion('考勤怎么样', store, { now: NOW, shape: { mode: 'trend', unit: 'month', buckets: 6 } })
    expect(b.shapeMode).toBeNull()
  })
})

/* ───────────────────────── ⑦ 末尾的说明行 ───────────────────────── */

describe('⑦ shapeNoteLines：答不了的形态必须在末尾说出来', () => {
  const hits = (...ids) => ids.map(id => ({ id, title: `栏目-${id}` }))

  it('没有形态 / 全都答得了 → 一句都不加', () => {
    expect(shapeNoteLines(hits('scores'), {})).toEqual([])
    expect(shapeNoteLines(hits('scores'), { shape: { mode: 'group', key: 'subject' } })).toEqual([])
  })

  it('只有个别栏目答不了 → 逐个点名是哪个栏目', () => {
    const lines = shapeNoteLines(hits('attendance', 'tasks'), { shape: { mode: 'trend', unit: 'month', buckets: 6 } })
    expect(lines).toEqual(['⚠️ 「栏目-attendance」不支持趋势，只能答概览，那一段答的是概览'])
  })

  it('所有栏目都说同一句话时合并成一句 —— 根因在问题本身，逐个复述像十件事都坏了', () => {
    const lines = shapeNoteLines(hits('psych', 'focus', 'warnhelp'), { shape: { mode: 'rank' } })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('不支持排名')
    expect(lines[0]).toContain('上面答的是各栏目的概览')
  })
})

/* ───────────────────────── ⑧ 对比与筛条件抢维度 ───────────────────────── */

describe('⑧ reconcileFilters：对比的两侧与筛条件抢同一个维度时，纬度让给对比', () => {
  it('两个班对比 → 把 class 筛条件让出去（否则先筛成一班，二班那侧永远是空的）', () => {
    const out = reconcileFilters({ mode: 'compare', sides: [C1, C2] }, { class: '计算机1班', gender: null })
    expect(out.class).toBeNull()
  })

  it('男女对比 → 让出 gender', () => {
    const out = reconcileFilters({ mode: 'compare', sides: [M, F] }, { class: null, gender: '男' })
    expect(out.gender).toBeNull()
  })

  it('不是对比（或没说清两侧）时一个条件都不动', () => {
    const f = { class: '计算机1班', gender: '男' }
    expect(reconcileFilters(null, f)).toEqual(f)
    expect(reconcileFilters({ mode: 'compare', sides: null }, f)).toEqual(f)
    expect(reconcileFilters({ mode: 'rank', n: 3, dir: 'desc' }, f)).toEqual(f)
  })

  it('环比/同比 → 让出 range（三个维度各让各的，班级条件仍留着）', () => {
    const rng = { key: 'month:2026-10', label: '本月', start: '2026-10-01', end: '2026-10-31' }
    const shape = shapeOf('本月的谈话和上个月比怎么样', { now: NOW })
    const out = reconcileFilters(shape, { range: rng, class: '计算机1班', gender: null })
    expect(out.range).toBeNull()
    // 时间让出去只是因为两侧要靠它切；班级这类条件与两侧无关，不该跟着丢
    expect(out.class).toBe('计算机1班')
  })
})

/* ───────────────────────── ⑨ 人均：把记录摊到人头上 ───────────────────────── */

describe('⑨ 人均形态：摊到人头上，并把分母是谁写出来', () => {
  const P = { mode: 'percapita', metric: null }
  // 4 人各一条成绩，只有丁一不及格 → 合计 1 门 ÷ 4 人 = 0.25 → 印 0.3
  const scoreCtx = { ...opts, roster: STUDENTS }

  it('成绩：合计 ÷ 人数，并把"按几个人算的"写在下一行', () => {
    const r = renderShape('scores', SCORES, P, scoreCtx)
    expect(r.ok).toBe(true)
    expect(r.draft.lines[0]).toBe('不及格记录数人均：平均每人 0.3 门')
    // 分母必须看得见 —— 只说"平均每人 0.3 门"，用户没法判断它是不是把
    // 没记录的人也算进了分母（那会把数压低一大截）
    expect(r.draft.lines[1]).toBe('（按 4 名有记录的学生算：合计 1 门 ÷ 4 人）')
  })

  it('人人都有记录时不提"另有 N 人"（没有缺口就不编一句缺口出来）', () => {
    const r = renderShape('scores', SCORES, P, scoreCtx)
    expect(text(r)).not.toContain('另有')
  })

  it('有缺口时把在册总数一起报出来；说法是"没有符合条件的记录"', () => {
    // 3 条谈话分属 3 人，在册 4 人 → 王芳没有谈话记录
    const store = makeStore()
    const r = renderShape('talks', store.talks, P, { ...opts, roster: store.students })
    expect(r.draft.lines[0]).toBe('谈话次数人均：平均每人 1 次')
    expect(r.draft.lines[2]).toBe('（在册 4 人中另有 1 人没有符合条件的记录，未计入分母）')
  })

  it('两端一样时不写"最多…最少…"（那是句废话，还会让人以为榜上只有一个人）', () => {
    const rows = [{ studentName: '张伟' }, { studentName: '丁一' }]
    const r = renderShape('talks', rows, P, opts)
    expect(text(r)).not.toContain('最多的')
    // 没写人名 → 允许送叙述层润色；写上人名就必须挡住（姓名密集文本过不了清洗规则）
    expect(r.draft.containsNames).toBe(false)
    expect(r.draft.narratable).toBe(true)
  })

  it('两端不一样时写出来，并因此不许送叙述层', () => {
    const r = renderShape('scores', SCORES, P, scoreCtx)
    expect(text(r)).toContain('最少的 王芳 0 门')
    expect(r.draft.containsNames).toBe(true)
    expect(r.draft.narratable).toBe(false)
  })

  it('人均是一条数，不配卡片（主体是个标量，画成条形图是另一件事）', () => {
    expect(renderShape('scores', SCORES, P, scoreCtx).draft.cards).toEqual([])
  })

  it('一条记录都没有 → 明说算不出，不写"人均 0"（0 是编出来的结论）', () => {
    const r = renderShape('scores', [], P, scoreCtx)
    expect(r.ok).toBe(true)
    expect(r.draft.lines).toEqual(['没有可用的记录，算不出不及格记录数的人均'])
    expect(r.draft.narratable).toBe(false)
  })

  it('⚠️ 平均分 / 得分率这类"已经平均过一次"的量摊不了，且说清为什么', () => {
    // 各人考的科目数不同：把各人的平均分加起来除以人数，得到的数
    // 既不等于全班加权平均分，也不是任何一个人的分 —— 它谁都不是。
    const r = renderShape('scores', SCORES, { mode: 'percapita', metric: 'avg' }, scoreCtx)
    expect(r.ok).toBe(false)
    expect(r.why).toContain('平均出来的量')
    expect(r.why).toContain('换')
  })

  it('没有学生字段的域（任务/宿舍）根本不支持人均', () => {
    expect(shapeSupportOf('tasks', P).ok).toBe(false)
    expect(shapeSupportOf('dorm', P).ok).toBe(false)
  })

  it('暂不支持按班级算人均 —— 与其算一个口径没定的数，不如说没做', () => {
    const r = shapeSupportOf('scores', { ...P, byGroup: 'class' })
    expect(r.ok).toBe(false)
    expect(r.why).toContain('按全体学生')
  })

  it('从「换个视角」点进去的人均候选，点下去真的答得出人均', () => {
    const lens = shapeLenses('scores', null, NOW).find(l => l.mode === 'percapita')
    expect(lens.label).toBe('人均不及格记录数')
    expect(renderShape('scores', SCORES, lens.shape, scoreCtx).ok).toBe(true)
  })
})

describe('⑨b reconcilePerCapitaFilters：点名的量不是筛条件', () => {
  it('「不及格」在人均问法里是**度量**，不是筛条件 —— 留着它分母只剩一个人', () => {
    // 留着 status='不及格' 会把记录筛成"只有不及格的那几条"，
    // 于是分母从 4 人掉到 1 人，算出"平均每人 1 门"——
    // 数字自洽、口径也写着，看起来完全正常，但它是**答了另一件事**
    const out = reconcilePerCapitaFilters({ mode: 'percapita' }, { status: { value: '不及格' }, class: '计算机1班' })
    expect(out.status).toBeNull()
    // 班级是正儿八经的筛条件（问的就是这个班），不能跟着丢
    expect(out.class).toBe('计算机1班')
  })

  it('不是人均、或状态是别的值时，一个条件都不动', () => {
    const f = { status: { value: '及格' } }
    expect(reconcilePerCapitaFilters({ mode: 'rank' }, f)).toEqual(f)
    expect(reconcilePerCapitaFilters(null, f)).toEqual(f)
    expect(reconcilePerCapitaFilters({ mode: 'percapita' }, f)).toEqual(f)
  })
})

describe('⑨c 端到端：人均问法一路走到答案上', () => {
  it('「每人平均几门不及格」答的是人均，分母是全体有记录的学生', () => {
    const store = makeStore({ scores: SCORES })
    const a = answerQuestion('每人平均几门不及格', store, { now: NOW })
    expect(a.shapeMode).toBe('percapita')
    expect(a.plain).toContain('人均：平均每人 0.3 门')
    expect(a.plain).toContain('按 4 名有记录的学生算')
    // 概览那一句必须被整份顶掉，一个字都不剩（否则两句话说的是两件事）
    expect(a.plain).not.toContain('平均得分率')
  })

  it('⚠️ 没有形态词的问法逐字不变 —— 加了人均不能改动任何老问法的答案', () => {
    const store = makeStore({ scores: SCORES })
    const a = answerQuestion('成绩怎么样', store, { now: NOW })
    expect(a.shapeMode).toBeNull()
    expect(a.plain).toContain('平均得分率')
  })
})

/* ────────────── ⑩ 档位门控：形态是一层视角，关掉就整个退回概览 ────────────── */

describe('⑩ ai.advancedQuery 档位门控（引擎入口）', () => {
  const OFF = { features: { advancedQuery: false } }

  it('不传 features = 全都放开（一条老测试都不会因为这次改动变红）', () => {
    const store = makeStore({ scores: SCORES })
    expect(answerQuestion('成绩最好的前3名', store, { now: NOW }).shapeMode).toBe('rank')
    expect(answerQuestion('成绩最好的前3名', store, { now: NOW, features: { advancedQuery: true } }).shapeMode).toBe('rank')
  })

  it('关掉之后：退回概览、shapeMode 为 null，并**说清为什么**少了一层视角', () => {
    // 悄悄换回概览是最坏的一种：屏幕上还是"平均得分率 76.9%"，
    // 用户以为他问的排行榜就长这样。所以必须留一句话。
    const store = makeStore({ scores: SCORES })
    const a = answerQuestion('成绩最好的前3名', store, { now: NOW, ...OFF })
    expect(a.shapeMode).toBeNull()
    expect(a.plain).toContain('平均得分率')
    expect(a.plain).toContain('当前版本没有按人/按班摊开看')
    expect(a.plain).not.toContain('更高档位')
    // 2026-10-20 起：如实说"当前版本没有这个视角"，不说"更高档位/升级"
    expect(a.plain).not.toMatch(/无权|没有权限|权限不足/)
  })

  it('没有形态词的问法在关掉前后逐字相同（不能白搭一句提示）', () => {
    const store = makeStore({ scores: SCORES })
    const on = answerQuestion('成绩怎么样', store, { now: NOW })
    const off = answerQuestion('成绩怎么样', store, { now: NOW, ...OFF })
    expect(off.plain).toBe(on.plain)
    expect(off.plain).not.toContain('更高档位')
  })

  it('按姓名取数那条路也挡得住（门控在入口，不在各个 build 里）', () => {
    const store = makeStore({ scores: SCORES })
    const a = answerQuestion('张伟的成绩最好的一门', store, { now: NOW, ...OFF })
    expect(a.shapeMode).toBeNull()
    expect(a.plain).toContain('当前版本没有按人/按班摊开看')
    expect(a.plain).not.toContain('更高档位')
  })

  it('门控只管形态，筛选条件照常生效（班级条件不该被一起关掉）', () => {
    const store = makeStore({ scores: SCORES })
    const a = answerQuestion('计算机1班的成绩最好的前3名', store, { now: NOW, ...OFF })
    expect(a.plain).toContain('计算机1班')
  })
})
