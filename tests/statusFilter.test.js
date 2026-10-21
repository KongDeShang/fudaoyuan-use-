import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 模块 1b：记录域状态 / 等级筛选。
 *
 * 在 1a（学生档案属性筛）基础上，给各记录域补上状态 / 等级条件：
 * 「未完成的任务 / 高危的心理记录 / 校级的荣誉 / A等困难生 / 预警中的学生」。
 *
 * 三条约定与 1a 同源：
 *   ① 状态词是全域一张表（STATUS_WORDS），取**最长命中**，'率'字统计问法不误筛；
 *   ② 条件回显（"筛选条件：班级 X · 状态 Y"）；
 *   ③ 域吃不下这条状态就说"没有栏目采用"，筛完一条不剩就说"筛完没有记录"。
 */

describe('① 任务：未完成 / 已完成', () => {
  it('未完成的任务（todo + doing 都算）', () => {
    const store = makeStore()
    const a = answerQuestion('未完成的任务有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 未完成')
    expect(a.plain).toContain('工作任务共 2 项')
  })

  it('逾期任务：buildTasks 的逾期是统计指标，不做状态筛', () => {
    const store = makeStore()
    const a = answerQuestion('逾期任务有哪些', store)
    // 不产生"状态"回显（逾期词不进状态表，避免把总数筛成 1）
    expect(a.plain).not.toContain('筛选条件：状态')
    expect(a.plain).toContain('工作任务共 3 项')
    expect(a.plain).toContain('已逾期 1 项')
  })

  it('已完成的，排除未完成', () => {
    const store = makeStore()
    const a = answerQuestion('已完成的任务有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 已完成')
    expect(a.plain).toContain('工作任务共 1 项')
  })
})

describe('② 心理：高危 / 危机由统一统计口径覆盖（不做状态筛，避免砍半）', () => {
  it('心理危机的学生：高危 + 危机一起数（buildPsych 的 isPsychCrisis 契约）', () => {
    const store = makeStore()
    const a = answerQuestion('有没有心理危机的学生', store)
    expect(a.plain).toContain('心理摸排共 2 条记录')
    expect(a.plain).toContain('2 条处于高危或危机状态')
    expect(a.plain).toContain('张伟')
    expect(a.plain).toContain('王芳')
  })
})

describe('③ 学业预警：预警中 / 已解除', () => {
  it('预警中的学生', () => {
    const store = makeStore()
    const a = answerQuestion('预警中的学生有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 预警中')
    expect(a.plain).toContain('学业预警共 1 条')
    expect(a.plain).toContain('丁一')
  })

  it('已解除的预警：没有记录时明说"筛完没有"而不是"本来就没数据"', () => {
    const store = makeStore()
    const a = answerQuestion('已解除的预警有哪些', store)
    expect(a.plain).toContain('状态 已解除')
    expect(a.plain).toContain('筛完没有记录')
  })
})

describe('④ 荣誉：称号与等级', () => {
  it('三好学生（称号命中 title）', () => {
    const store = makeStore()
    const a = answerQuestion('三好学生有谁', store)
    expect(a.plain).toContain('筛选条件：状态 三好学生')
    expect(a.plain).toContain('王芳')
  })

  it('校级的荣誉（等级命中 level）', () => {
    const store = makeStore({ honor: [
      { id: 'h1', studentName: '张伟', title: '优秀班干部', type: '优秀班干部', level: '校级' },
      { id: 'h2', studentName: '李四', title: '三好学生', type: '三好学生', level: '院级' }
    ] })
    const a = answerQuestion('校级的荣誉有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 校级')
    expect(a.plain).toContain('评优榜样共 1 条记录')
    expect(a.plain).toContain('涉及 1 名学生')
  })
})

describe('⑤ 贫困：认定等级', () => {
  it('A等困难生', () => {
    const store = makeStore({ finance: [
      { id: 'f1', studentName: '张伟', type: '贫困认定', level: 'A等', status: '已认定' },
      { id: 'f2', studentName: '李四', type: '贫困认定', level: 'B等', status: '已认定' }
    ] })
    const a = answerQuestion('A等困难生有几个', store)
    expect(a.plain).toContain('筛选条件：状态 A等')
    expect(a.plain).toContain('家庭困难共 1 条记录')
  })

  it('一般困难：文字等级由学生档案属性筛覆盖（1a），不产生状态噪音', () => {
    const store = makeStore()
    const a = answerQuestion('一般困难的有几个', store)
    expect(a.plain).toContain('符合「贫困等级 一般困难」的学生有 1 名')
    expect(a.plain).toContain('李四')
    // 1a 属性已处理，状态表不再重复提取
    expect(a.plain).not.toContain('筛选条件：状态')
  })
})

describe('⑥ 党团阶段', () => {
  it('正式党员：学生档案按政治面貌答，党团记录按阶段筛', () => {
    const store = makeStore({ party: [
      { id: 'p1', studentName: '张伟', stage: '正式党员' },
      { id: 'p2', studentName: '丁一', stage: '入党积极分子' }
    ] })
    const a = answerQuestion('正式党员有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 正式党员')
    // 学生档案部分：回显只含政治面貌，不混入状态
    expect(a.plain).toContain('符合「政治面貌 党员」的学生有 1 名')
    // 党团记录部分：按 stage 筛
    expect(a.plain).toContain('党团发展共 1 条记录')
  })
})

describe('⑦ 成绩：不及格（分数现算）+ 率不误筛', () => {
  it('不及格的有几个 → 按分数筛', () => {
    const store = makeStore()
    const a = answerQuestion('不及格的有几个', store)
    expect(a.plain).toContain('筛选条件：状态 不及格')
    expect(a.plain).toContain('按当前筛选出的 1 条有分数的成绩计算')
    expect(a.plain).toContain('涉及 1 名学生')
  })

  it('不及格率 → "率"字统计问法，不当筛条件（全量算得分率）', () => {
    const store = makeStore()
    const a = answerQuestion('三班的不及格率怎么样', store)
    expect(a.plain).not.toContain('状态')
    expect(a.plain).toContain('得分率')
  })
})

describe('⑧ 毕业去向：签约状态（待就业归入未签约）', () => {
  it('已签约的', () => {
    const store = makeStore()
    const a = answerQuestion('已签约的学生有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 已签约')
    expect(a.plain).toContain('张伟')
  })

  it('未签约的（待就业也算未签）', () => {
    const store = makeStore()
    const a = answerQuestion('未签约的学生有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 未签约')
    expect(a.plain).toContain('丁一')
  })

  // 共享 fixture 的 graduate 里只有「待就业」没有「未就业」——所以在这条用例存在
  // 之前，"未落实"判据少写一个值也测不出来（全绿）。未就业属于未落实是
  // graduateStats.NOT_EMPLOYED_STATUSES 定的口径，AI 侧必须同源。
  // 判据落在**人数**上：漏了未就业 = 1 人，两值齐 = 2 人（记录域不列姓名，
  // 只报条数，所以这里不能靠姓名断言）。
  //
  // 问法注意：**必须带上域词**（就业）。「未落实的学生有哪些」里的"学生"会先把
  // 问题交给学生档案域，而那片栏目没有"是否落实"这个维度 —— 届时回显是
  // 「符合「在册」的学生有 4 名」外加一句"没有栏目采用"，答的不是用户问的事。
  // 这是域路由的既有毛病（已记入待办），不是这条用例要钉的判据。
  it('未落实的：「未就业」与「待就业」同属未落实，一个都不能漏', () => {
    const store = makeStore({ graduate: [
      { id: 'g1', studentName: '张伟', status: '已签约', signDate: '2026-06-01' },
      { id: 'g2', studentName: '丁一', status: '待就业' },
      { id: 'g3', studentName: '李四', status: '未就业' }
    ] })
    const a = answerQuestion('未落实就业的有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 未落实')
    expect(a.plain).toContain('就业去向共登记 2 人')
    expect(a.plain).toContain('已签约 0 人')
  })

  it('未签约的：未就业也算未签（与未落实同一批人）', () => {
    // 这条原来写成「未签约的学生有哪些」并**通过**了 —— 但那是假通过：
    // "学生"把那句交给学生档案域，而学生档案列的是全部 4 个人，丁一李四自然在内，
    // 断言只查"含不含这两个名字"就恒真，真正被保护的只有毕业去向域那半句。
    // 现在用域词问法 + 人数断言，把已签约的张伟排除掉才算真答案。
    const store = makeStore({ graduate: [
      { id: 'g1', studentName: '张伟', status: '已签约', signDate: '2026-06-01' },
      { id: 'g2', studentName: '丁一', status: '待就业' },
      { id: 'g3', studentName: '李四', status: '未就业' }
    ] })
    const a = answerQuestion('未签约的有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 未签约')
    expect(a.plain).toContain('就业去向共登记 2 人')
    expect(a.plain).toContain('已签约 0 人')
  })
})

describe('⑪ 处分：改过报告状态（三套词表合并后的判据）', () => {
  // reportStatus 的值历史上分裂成三套（constants/status 的 DISCIPLINE_REFLECTION、
  // Discipline.vue 表单、AI 的问法用词）。AI 侧漏了表单里真实存在的「未按时上交」，
  // 表现是问"未交的处分"少答一批人。这三条把表单用词逐个钉住。
  //
  // 问法用「处分」而不是「报告」：报告/简报在词表里归本月总结（DOMAINS.summary），
  // 「未上交的报告」会被 summary 截走，答成一段工作概况 + 一句"没有栏目采用"。
  const DISC = [
    { id: 'd1', studentName: '张伟', type: '警告', reportStatus: '未按时上交' },
    { id: 'd2', studentName: '丁一', type: '警告', reportStatus: '待上交' },
    { id: 'd3', studentName: '李四', type: '警告', reportStatus: '逾期未交' },
    { id: 'd4', studentName: '王芳', type: '警告', reportStatus: '已按时上交' }
  ]

  it('未按时上交 / 待上交 / 逾期未交 都属于「未上交」（表单里的值一个不漏）', () => {
    const a = answerQuestion('未上交的处分记录有哪些', makeStore({ discipline: DISC }))
    expect(a.plain).toContain('筛选条件：状态 未上交')
    // 判据在条数上：只认两套词表里 AI 自己那套 = 2 条，表单值算全 = 3 条
    expect(a.plain).toContain('共 3 条记录')
  })

  it('已上交只认已按时上交；「未要求」两边都不算', () => {
    const store = makeStore({ discipline: [
      { id: 'd1', studentName: '王芳', type: '警告', reportStatus: '已按时上交' },
      { id: 'd2', studentName: '张伟', type: '警告', reportStatus: '未要求' },
      { id: 'd3', studentName: '李四', type: '警告', reportStatus: '待上交' }
    ] })
    const done = answerQuestion('已上交的处分记录有哪些', store)
    expect(done.plain).toContain('筛选条件：状态 已上交')
    expect(done.plain).toContain('共 1 条记录')
    // 没要求交报告的人不能反向算成"没交"，也不能算成"已交"
    const undone = answerQuestion('未上交的处分记录有哪些', store)
    expect(undone.plain).toContain('共 1 条记录')
  })

  it('问句里说「未按时上交的处分」也认（表单用词不只是数据里的值）', () => {
    // 这句曾经答成「没有找到叫「按时上交」的学生档案」：'的' 前面的状态词
    // 被 detectMissingStudent 当成了人名（见 answerFilters 那一组）。
    const a = answerQuestion('未按时上交的处分有哪些', makeStore({ discipline: DISC }))
    expect(a.plain).toContain('状态 未按时上交')
    expect(a.plain).toContain('共 3 条记录')
    expect(a.plain).not.toContain('没有找到叫')
  })
})

describe('⑨ 校外住宿 / 科创 / 班会 / 安全', () => {
  it('校外住宿中：记录没有状态字段时按"正在校外住"处理', () => {
    const store = makeStore()
    const a = answerQuestion('校外住宿中的有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 校外住宿中')
    expect(a.plain).toContain('校外住宿共 2 条记录')
  })

  it('省级竞赛获奖：老数据只写 award 时按包含匹配', () => {
    const store = makeStore()
    const a = answerQuestion('省级竞赛获奖的有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 省级')
    expect(a.plain).toContain('科创竞赛共 1 条记录')
    expect(a.plain).toContain('涉及 1 名学生')
  })

  it('团日活动：班会记录按 type 筛', () => {
    const store = makeStore({ meeting: [
      { id: 'm1', title: '学雷锋主题团日', type: '团日活动', class: '计算机1班', date: '2026-09-10' },
      { id: 'm2', title: '安全教育班会', type: '辅导员主题班会', class: '计算机2班', date: '2026-09-11' }
    ] })
    const a = answerQuestion('团日活动有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 团日活动')
    expect(a.plain).toContain('主题班会共 1 条记录')
  })

  it('宿舍矛盾记录：安全事件按 type 筛', () => {
    const store = makeStore({ safety: [
      { id: 's1', studentName: '张伟', type: '宿舍矛盾', level: '一般', date: '2026-09-01' }
    ] })
    const a = answerQuestion('宿舍矛盾记录有哪些', store)
    expect(a.plain).toContain('筛选条件：状态 宿舍矛盾')
    expect(a.plain).toContain('安全事件共 1 条记录')
    expect(a.plain).toContain('涉及 1 名学生')
  })
})

describe('⑩ 组合与回显契约', () => {
  it('班级 + 状态组合：条件回显按「班级 · 状态」', () => {
    const store = makeStore()
    const a = answerQuestion('计算机1班的预警中记录', store)
    expect(a.plain).toContain('筛选条件：班级 计算机1班 · 状态 预警中')
    expect(a.plain).toContain('学业预警共 1 条')
  })

  it('域吃不下这条状态时点名说明（宿舍没有状态维度）', () => {
    const store = makeStore()
    const a = answerQuestion('未完成的宿舍记录', store)
    // 宿舍域 dims 没有 status → 点名说明"不适用"，数字仍是全量
    expect(a.plain).toContain('不适用')
  })

  it('用上了但筛完是空的 → "筛完没有记录"（含条件回显）', () => {
    const store = makeStore()
    const a = answerQuestion('校级的预警记录', store)
    expect(a.plain).toContain('状态 校级')
    expect(a.plain).toContain('筛完没有记录')
  })
})
