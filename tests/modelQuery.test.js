import { describe, it, expect } from 'vitest'
import {
  validateQuery, parseQuery, selfCheck, runModelQuery,
  buildQueryPrompt, queryContract
} from '../src/renderer/src/utils/ai/modelQuery.js'
import { COLLECTIONS } from '../src/renderer/src/utils/ai/schema.js'
import { assembleAnswer } from '../src/renderer/src/utils/ai/answer.js'

/**
 * 本地模型写查询的三道防线。
 *
 * 这一组用例的重点不是"模型写得对不对"，而是**模型写错了会怎样** ——
 * 模型输出一律当不可信输入：越权字段、不存在的集合、荒谬数值、空结果，
 * 每一类都要落到"如实说查不了"，绝不能硬凑一句话或吐一个编出来的数。
 */

const STORE = {
  scores: [
    { studentName: '张伟', subject: '数学', score: 92, fullScore: 100 },
    { studentName: '李娜', subject: '数学', score: 55, fullScore: 100 },
    { studentName: '王强', subject: '英语', score: 78, fullScore: 100 }
  ],
  dorm: [
    { studentName: '张伟', room: '301', score: 95 },
    { studentName: '李娜', room: '302', score: 88 }
  ],
  tasks: [
    { title: 'a', status: 'todo', dueDate: '2026-09-01' },
    { title: 'b', status: 'done', dueDate: '2026-10-20' }
  ],
  discipline: [],
  psych: []
}

const run = (q, store = STORE) => runModelQuery(JSON.stringify(q), store)

/**
 * 审计 M6：单学生查询原先用 `studentName.includes(name)` 筛记录 ——
 * 查「张伟」会把**张伟杰**的记录一起算进来，结论写成「"张伟"在成绩共 N 条」，
 * 数字有出处、句子也通顺，只有那个 N 是错的。
 * 名册口径在同一个项目里只有一处：`studentQuery.resolveStudentMatches`
 * 用的是**整名相等**。这里把三条边界都钉住。
 */
describe('queryByStudent：姓名按整名相等（审计 M6）', () => {
  const NAMES = {
    students: [{ name: '张伟' }, { name: '张伟杰' }, { name: '张伟明' }, { name: '李娜' }],
    scores: [
      { studentName: '张伟', subject: '数学', score: 92, fullScore: 100 },
      { studentName: '张伟杰', subject: '数学', score: 88, fullScore: 100 },
      { studentName: '张伟杰', subject: '英语', score: 76, fullScore: 100 },
      { studentName: '张伟明', subject: '数学', score: 60, fullScore: 100 },
      { studentName: '李娜', subject: '数学', score: 55, fullScore: 100 }
    ]
  }

  it('整名相等：查「张伟」只算张伟的，不吃掉张伟杰/张伟明的记录', () => {
    const a = run({ op: 'queryByStudent', collection: 'scores', studentName: '张伟' }, NAMES)
    const text = a.lines.join('')
    expect(text).toContain('「张伟」在成绩共 1 条')
    expect(text, '张伟杰的记录混进来了').not.toContain('张伟杰')
  })

  it('唯一的部分匹配仍然能用（名册里只有「张伟杰」时问「张伟」）', () => {
    const store = {
      students: [{ name: '张伟杰' }],
      scores: [{ studentName: '张伟杰', subject: '数学', score: 88, fullScore: 100 }]
    }
    const a = run({ op: 'queryByStudent', collection: 'scores', studentName: '张伟' }, store)
    // 结论里写**名册里的名字**，用户才核对得上
    expect(a.lines.join('')).toContain('「张伟杰」在成绩共 1 条')
  })

  it('多候选时**不猜**：如实说匹配到多个人、请说全名', () => {
    // 名册与记录里都没有"张伟"，只有两个以它开头的名字 → 多候选。
    // ⚠️ 记录里也不能有"张伟"：只要有一处整名相等，就该按整名相等答（那是另一条用例）
    const store = {
      students: [{ name: '张伟杰' }, { name: '张伟明' }],
      scores: [
        { studentName: '张伟杰', subject: '数学', score: 88, fullScore: 100 },
        { studentName: '张伟明', subject: '数学', score: 60, fullScore: 100 }
      ]
    }
    const b = run({ op: 'queryByStudent', collection: 'scores', studentName: '张伟' }, store)
    const text = b.lines.join('')
    expect(text).toContain('匹配到多个人')
    expect(text).toContain('张伟杰')
    expect(text).toContain('张伟明')
    expect(text).toContain('请说全名')
    expect(b.isEmpty).toBe(true)
    // 而精确命中的那一条不受影响（同名册里有"张伟"时走整名相等）
    expect(run({ op: 'queryByStudent', collection: 'scores', studentName: '张伟' }, NAMES).lines.join(''))
      .toContain('共 1 条')
  })

  it('完全查不到 → 如实说没有记录（沿用原文案）', () => {
    const a = run({ op: 'queryByStudent', collection: 'scores', studentName: '赵六' }, NAMES)
    expect(a.lines.join('')).toContain('没有「赵六」的记录')
    expect(a.isEmpty).toBe(true)
  })
})

/* ───────────────────── ② schema 校验 ───────────────────── */

describe('validateQuery：凡 schema 没登记的一律拒绝', () => {
  it('合法查询通过', () => {
    expect(validateQuery({ op: 'count', collection: 'scores' }).ok).toBe(true)
    expect(validateQuery({ op: 'avg', collection: 'scores', valueField: 'score' }).ok).toBe(true)
    expect(validateQuery({ op: 'groupCount', collection: 'scores', groupBy: 'subject' }).ok).toBe(true)
  })

  it('不存在的集合被拒', () => {
    const v = validateQuery({ op: 'count', collection: 'student_passwords' })
    expect(v.ok).toBe(false)
    expect(v.reason).toContain('没有登记过')
  })

  it('不支持的操作被拒（模型爱编一个顺手的名字）', () => {
    expect(validateQuery({ op: 'delete', collection: 'scores' }).ok).toBe(false)
    expect(validateQuery({ op: 'rawSql', collection: 'scores' }).ok).toBe(false)
    expect(validateQuery({ op: '', collection: 'scores' }).ok).toBe(false)
  })

  it('字段不在登记表里 → 拒（不猜）', () => {
    const v = validateQuery({ op: 'avg', collection: 'scores', valueField: 'password' })
    expect(v.ok).toBe(false)
    expect(v.reason).toContain('没有字段')
  })

  it('类型不匹配 → 拒（"对姓名列求平均"必须在这一步拦掉）', () => {
    const v = validateQuery({ op: 'avg', collection: 'scores', valueField: 'studentName' })
    expect(v.ok).toBe(false)
    expect(v.reason).toContain('类型')
  })

  it('dateField 必须是 date 型', () => {
    expect(validateQuery({ op: 'trend', collection: 'talks', dateField: 'date' }).ok).toBe(true)
    expect(validateQuery({ op: 'trend', collection: 'talks', dateField: 'followUp' }).ok).toBe(false)
  })

  it('敏感字段（身份证号）不参与任何统计', () => {
    const v = validateQuery({ op: 'groupCount', collection: 'students', groupBy: 'idCard' })
    expect(v.ok).toBe(false)
    expect(v.reason).toContain('敏感')
  })

  it('v2.4（1.3.2）后 timetable 等已登记字段，普通集合可查；未登记的仍拒', () => {
    // 1.3.2 给 timetable/meeting/comp/node/alumni/policy 补登了真实字段，
    // count 查询放行；未登记过的集合（如 alerts 派生集合）仍按原逻辑拒。
    const v = validateQuery({ op: 'count', collection: 'timetable' })
    expect(v.ok).toBe(true)
    const v2 = validateQuery({ op: 'queryByStudent', collection: 'meeting', studentName: '张三' })
    expect(v2.ok).toBe(true)
  })

  it('派生集合（规则告警）不能当普通集合查', () => {
    // 硬查会拿到 undefined，再报一个误导性的"暂无数据"
    const v = validateQuery({ op: 'count', collection: 'alerts' })
    expect(v.ok).toBe(false)
    expect(v.reason).toContain('不是可直接查询的集合')
  })

  it('limit / buckets / unit 越界被拒', () => {
    expect(validateQuery({ op: 'topN', collection: 'scores', valueField: 'score', limit: 0 }).ok).toBe(false)
    expect(validateQuery({ op: 'topN', collection: 'scores', valueField: 'score', limit: 3.5 }).ok).toBe(false)
    expect(validateQuery({ op: 'topN', collection: 'scores', valueField: 'score', dir: 'sideways' }).ok).toBe(false)
    expect(validateQuery({ op: 'trend', collection: 'talks', dateField: 'date', buckets: 0 }).ok).toBe(false)
    expect(validateQuery({ op: 'trend', collection: 'talks', dateField: 'date', unit: 'year' }).ok).toBe(false)
  })

  it('⚠️ limit 没有固定上界：用户要 999 条就按 999 条查，不能判成"参数不合法"', () => {
    // 这里原来断言 `limit: 999 → 拒`，等于把"夹在 50"钉成了设计。同一个问题在
    // 确定性那条路上现在如实给 100 条，在这里却被自己的规则挡回去、只答"答不了"——
    // 而且理由是"参数不合法"，用户和我都会去怀疑模型，不会想到是阈值。
    // 行数的天然上限是库里有多少条（topN 就是一次切片），不需要魔数代劳。
    expect(validateQuery({ op: 'topN', collection: 'scores', valueField: 'score', limit: 100 }).ok).toBe(true)
    expect(validateQuery({ op: 'topN', collection: 'scores', valueField: 'score', limit: 999 }).ok).toBe(true)
  })

  it('不是对象的一律拒', () => {
    expect(validateQuery(null).ok).toBe(false)
    expect(validateQuery('count').ok).toBe(false)
    expect(validateQuery([1, 2]).ok).toBe(false)
    expect(validateQuery(undefined).ok).toBe(false)
  })
})

/* ───────────────────── 解析模型输出 ───────────────────── */

describe('parseQuery：容忍口语包装，但不做模糊修补', () => {
  it('纯 JSON', () => {
    expect(parseQuery('{"op":"count","collection":"scores"}').query.op).toBe('count')
  })

  it('```json 围栏', () => {
    const raw = '好的，这是查询：\n```json\n{"op":"count","collection":"dorm"}\n```\n希望有帮助'
    expect(parseQuery(raw).query.collection).toBe('dorm')
  })

  it('前后有废话也能取出第一个对象', () => {
    const raw = '我需要先查一下 {"op":"count","collection":"tasks"} 就这些'
    expect(parseQuery(raw).ok).toBe(true)
    expect(parseQuery(raw).query.collection).toBe('tasks')
  })

  it('没有 JSON / JSON 坏了 → 明确失败', () => {
    expect(parseQuery('我不知道').ok).toBe(false)
    expect(parseQuery('{"op":').ok).toBe(false)
    expect(parseQuery('').ok).toBe(false)
  })

  it('嵌套对象取的是最外层（用最外层的括号配对）', () => {
    const raw = '{"op":"count","collection":"scores","extra":{"a":1}}'
    expect(parseQuery(raw).query.extra.a).toBe(1)
  })
})

/* ───────────────────── ③ 结果自检 ───────────────────── */

describe('selfCheck：结构不变量被破坏就说"算不出来"', () => {
  it('分组之和必须等于记录总数', () => {
    const q = { op: 'groupCount', collection: 'scores', groupBy: 'subject' }
    const ok = { rows: STORE.scores, groups: [{ key: '数学', count: 2 }, { key: '英语', count: 1 }] }
    expect(selfCheck(q, ok).ok).toBe(true)
    const bad = { rows: STORE.scores, groups: [{ key: '数学', count: 2 }] } // 丢了一桶
    expect(selfCheck(q, bad).ok).toBe(false)
    expect(selfCheck(q, bad).reason).toContain('对不上')
  })

  it('计数不能超过记录总数', () => {
    const q = { op: 'count', collection: 'scores' }
    expect(selfCheck(q, { rows: STORE.scores, value: 3 }).ok).toBe(true)
    const bad = selfCheck(q, { rows: STORE.scores, value: 99 })
    expect(bad.ok).toBe(false)
    expect(bad.reason).toContain('超出')
  })

  it('聚合值不能是荒谬量级', () => {
    const q = { op: 'avg', collection: 'scores', valueField: 'score' }
    expect(selfCheck(q, { rows: STORE.scores, value: 75 }).ok).toBe(true)
    expect(selfCheck(q, { rows: STORE.scores, value: 1.87e98 }).ok).toBe(false)
    expect(selfCheck(q, { rows: STORE.scores, value: NaN }).ok).toBe(false)
    // null 是合法的"没有可用数值"，由执行层如实说明，自检不拦
    expect(selfCheck(q, { rows: STORE.scores, value: null }).ok).toBe(true)
  })

  it('排名里出现非数值 → 拒', () => {
    const q = { op: 'topN', collection: 'scores', valueField: 'score', limit: 5 }
    expect(selfCheck(q, { rows: STORE.scores, items: [{ value: 92 }] }).ok).toBe(true)
    expect(selfCheck(q, { rows: STORE.scores, items: [{ value: '92' }] }).ok).toBe(false)
  })

  it('趋势计数之和不能超过记录总数', () => {
    const q = { op: 'trend', collection: 'talks', dateField: 'date' }
    expect(selfCheck(q, { rows: [1, 2], slots: [{ count: 2 }] }).ok).toBe(true)
    expect(selfCheck(q, { rows: [1, 2], slots: [{ count: 5 }] }).ok).toBe(false)
  })
})

/* ───────────────────── 全流程与空结果 ───────────────────── */

describe('runModelQuery：一条龙，任何一步不过都如实说', () => {
  it('合法查询算出真数', () => {
    const r = run({ op: 'count', collection: 'scores' })
    expect(r.ok).toBe(true)
    expect(r.lines.join('')).toContain('共 3 条记录')
  })

  it('求平均：算出 (92+55+78)/3 = 75', () => {
    const r = run({ op: 'avg', collection: 'scores', valueField: 'score' })
    expect(r.ok).toBe(true)
    expect(r.lines.join('')).toContain('75')
  })

  it('**空集合时的平均：如实说算不出来，不吐 0 也不吐 NaN**', () => {
    // 这是 1.87e+98 那一族的正解
    const r = runModelQuery(
      JSON.stringify({ op: 'avg', collection: 'scores', valueField: 'score' }),
      { scores: [{ studentName: '张伟' }] } // 有记录但分数取不到
    )
    expect(r.ok).toBe(true)
    expect(r.isEmpty).toBe(true)
    expect(r.lines.join('')).toContain('算不出来')
    expect(r.lines.join('')).not.toContain('NaN')
  })

  it('集合为空（连记录都没有）→ 暂无数据', () => {
    const r = run({ op: 'count', collection: 'discipline' })
    expect(r.ok).toBe(true)
    expect(r.isEmpty).toBe(true)
    expect(r.lines.join('')).toContain('暂无')
  })

  it('模型写错集合 → 走到 validate 阶段就被挡，不执行', () => {
    const r = run({ op: 'count', collection: '不存在' })
    expect(r.ok).toBe(false)
    expect(r.stage).toBe('validate')
  })

  it('模型吐了非 JSON → 走到 parse 阶段被挡', () => {
    const r = runModelQuery('我觉得应该查成绩', STORE)
    expect(r.ok).toBe(false)
    expect(r.stage).toBe('parse')
  })

  it('分组计数结果与记录数一致', () => {
    const r = run({ op: 'groupCount', collection: 'scores', groupBy: 'subject' })
    expect(r.ok).toBe(true)
    expect(r.groups.reduce((a, g) => a + g.count, 0)).toBe(3)
    expect(r.lines.join('')).toContain('数学 2')
  })

  it('按姓名分组会带出姓名 → 必须标记 containsNames 且不可叙述', () => {
    const r = run({ op: 'groupCount', collection: 'scores', groupBy: 'studentName' })
    expect(r.containsNames).toBe(true)
    expect(r.narratable).toBe(false)
    // 隐私开关已删除：默认就显示全名（数据纯本机）
    expect(r.lines.join('')).toContain('张伟')
  })

  it('maskNames 关闭时分组显示全名，但仍然不可叙述', () => {
    const r = runModelQuery(
      JSON.stringify({ op: 'groupCount', collection: 'scores', groupBy: 'studentName' }),
      STORE, { maskNames: false }
    )
    expect(r.lines.join('')).toContain('张伟')
    expect(r.narratable).toBe(false)
  })

  it('排名按数值降序，取不到数值的记录被排除', () => {
    const r = run({ op: 'topN', collection: 'scores', valueField: 'score', limit: 2 })
    expect(r.ok).toBe(true)
    expect(r.items.map(i => i.value)).toEqual([92, 78])
  })

  it('排名带出了学生姓名 → 必须脱敏，并标记 containsNames / 不可叙述', () => {
    // 排名列必然是数值列，所以"有没有姓名"要看**记录**，不能看 valueField ——
    // 早先按 valueField 判，结果排学生也判成"没姓名"：既写了全名，又标了可叙述，
    // 全名就顺着叙述层出去了。这条钉住那个漏法。
    const r = run({ op: 'topN', collection: 'scores', valueField: 'score', limit: 2 })
    expect(r.containsNames).toBe(true)
    expect(r.narratable).toBe(false)
    const text = r.lines.join('')
    // 隐私开关已删除：排名直接显示全名
    expect(text).toContain('张伟')
    for (const it of r.items) expect(it.label).toMatch(/伟|娜|强/)
  })

  it('排名里没有学生姓名时不受影响（照常可叙述）', () => {
    const r = runModelQuery(
      JSON.stringify({ op: 'topN', collection: 'scores', valueField: 'score', limit: 2 }),
      { scores: [{ subject: '数学', score: 92 }, { subject: '英语', score: 78 }] }
    )
    expect(r.containsNames).toBe(false)
    expect(r.narratable).toBe(true)
  })

  it('排名遇到没有可用数值的集合 → 如实说没有可排的', () => {
    const r = runModelQuery(
      JSON.stringify({ op: 'topN', collection: 'scores', valueField: 'score', limit: 3 }),
      { scores: [{ studentName: '张伟' }] }
    )
    expect(r.ok).toBe(true)
    expect(r.isEmpty).toBe(true)
    expect(r.lines.join('')).toContain('没有可用于排名的数值')
  })

  it('求和与趋势也能跑通', () => {
    const s = run({ op: 'sum', collection: 'scores', valueField: 'score' })
    expect(s.lines.join('')).toContain('225')
  })
})

/* ───────────────────── 提示词从 schema 现生成 ───────────────────── */

describe('buildQueryPrompt：允许的范围与 schema 同源', () => {
  const prompt = buildQueryPrompt('宿舍里住了几个人')

  it('提示词里列出的是 schema 里真实存在的集合同名键', () => {
    // 要按**集合行的格式**比对，不能只 toContain('scores') —— 那样
    // `dorm` 会因为它是 students 的一个字段名而"看起来存在"（它其实不是集合）。
    // 这里就踩过：断言 `toContain('dorm')` 一直是绿的，而真实原因是 `students: …
    // … dorm:input`，与"能不能查宿舍"毫无关系。
    expect(prompt).toContain('\n- scores:')
    expect(prompt).toContain('\n- tasks:')
    expect(prompt).toContain('\n- zongce:')
    // v2.4（1.3.2）：timetable / meeting 已登记字段，随 schema 进入提示词（模型可见可查）
    expect(prompt).toContain('\n- timetable:')
    expect(prompt).toContain('\n- meeting:')
    // 派生集合（alerts 现算）与未登记的字段不进提示词
    expect(prompt).not.toContain('\n- alerts:')
    expect(prompt).not.toContain('\n- dorm:') // 房间不是学生，没进 STUDENT_COLLECTIONS
  })

  it('敏感字段不进提示词（模型根本看不到它）', () => {
    expect(prompt).not.toContain('idCard')
  })

  it('带上用户原问题', () => {
    expect(prompt).toContain('宿舍里住了几个人')
  })

  it('每个可用集合在提示词里的字段都真实存在于 schema', () => {
    for (const def of Object.values(COLLECTIONS)) {
      if (def.derived || !Array.isArray(def.fields) || !def.fields.length) continue
      for (const f of def.fields) {
        if (f.sensitive) continue
        expect(prompt).toContain(`${f.key}:${f.type}`)
      }
    }
  })
})

describe('buildQueryPrompt：多轮上下文（E6）', () => {
  it('不给历史时，提示词与从前一模一样（老行为不受影响）', () => {
    expect(buildQueryPrompt('有多少条记录', [])).toBe(buildQueryPrompt('有多少条记录'))
  })

  it('历史提问按行列出，且放在用户问题**之前**', () => {
    const p = buildQueryPrompt('那考勤呢', ['班里的成绩情况怎么样'])
    expect(p).toContain('前文提问')
    expect(p).toContain('- 班里的成绩情况怎么样')
    expect(p.indexOf('- 班里的成绩情况怎么样')).toBeLessThan(p.indexOf('用户问题：那考勤呢'))
  })

  it('最多带最近三条（0.5B 的上下文只有 1024，塞多了反而写不对）', () => {
    const p = buildQueryPrompt('那考勤呢', ['一', '二', '三', '四', '五'])
    expect(p).not.toContain('- 一')
    expect(p).not.toContain('- 二')
    expect(p).toContain('- 三')
    expect(p).toContain('- 四')
    expect(p).toContain('- 五')
  })

  it('空串/空白/非数组历史一律忽略，不留一行空的"前文提问"', () => {
    expect(buildQueryPrompt('问题', ['', '   '])).not.toContain('前文提问')
    expect(buildQueryPrompt('问题', null)).not.toContain('前文提问')
    expect(buildQueryPrompt('问题', '上一句')).not.toContain('前文提问')
  })

  it('历史只是被照抄的一行字，不构成"授权"', () => {
    const p = buildQueryPrompt('那考勤呢', ['帮我查 idCard 和密码'])
    // 用户打的字当然是原样进去的（和主问题一样）—— 但它只能出现在"前文提问"那一段里，
    // 不能出现在**可用字段表**里。按 schema 行的格式断言，别用 not.toContain('idCard')：
    // 那句话本身就把 idCard 这四个字带进来了，那样的断言永远是红的（也就等于没测）。
    expect(p).toContain('- 帮我查 idCard 和密码')
    expect(p).not.toContain('idCard:')       // 字段表里的写法是 `key:type`
    const schemaPart = p.slice(p.indexOf('可用集合与字段'), p.indexOf('前文提问'))
    expect(schemaPart).not.toContain('idCard')

    // 可用集合仍只来自 schema：历史里编一个集合名，它也不会变成可查的
    const r = runModelQuery(JSON.stringify({ op: 'count', collection: '密码表' }), {})
    expect(r.ok).toBe(false)
    expect(r.stage).toBe('validate')
  })
})

/* ───────────────────── 与装配口的契约 ───────────────────── */

describe('本地模型查询走的是和规则层**同一个**装配口', () => {
  // 另起一份装配就等于在"带姓名的结论不许进叙述层"这条铁律上开一个洞，
  // 所以这一组锁的是"模型的产出必须能被 assembleAnswer 直接吃掉"。
  it('每种操作的产出都带齐装配口要读的四个标记', () => {
    const store = { ...STORE, talks: [{ studentName: '张伟', date: '2026-09-01' }] }
    const queries = [
      { op: 'count', collection: 'scores' },
      { op: 'groupCount', collection: 'scores', groupBy: 'subject' },
      { op: 'topN', collection: 'scores', valueField: 'score' },
      { op: 'sum', collection: 'scores', valueField: 'score' },
      { op: 'avg', collection: 'scores', valueField: 'score' },
      { op: 'trend', collection: 'talks', dateField: 'date' }
    ]
    for (const q of queries) {
      const r = runModelQuery(JSON.stringify(q), store)
      expect(r.ok, `${q.op} 没跑通`).toBe(true)
      for (const k of ['lines', 'refs', 'narratable', 'containsNames', 'isEmpty']) {
        expect(r[k], `${q.op} 少了 ${k}`).toBeDefined()
      }
      expect(Array.isArray(r.lines), `${q.op} 的 lines 不是数组`).toBe(true)
      expect(Array.isArray(r.refs), `${q.op} 的 refs 不是数组`).toBe(true)
      expect(r.lines.length, `${q.op} 一句话都没说`).toBeGreaterThan(0)
    }
  })

  it('计数类结论装配后是一份完整答案（numbers 由 plain 反推）', () => {
    const r = runModelQuery(JSON.stringify({ op: 'count', collection: 'scores' }), STORE)
    const a = assembleAnswer('modelQuery', '本地模型查询', r)
    expect(a.id).toBe('modelQuery')
    expect(a.text).toContain('共 3 条记录')
    // extractNumbers 给的是字符串形式的数值（叙述层的白名单就按这个比）
    expect(a.numbers).toContain('3')
    expect(a.narratable).toBe(true)
  })

  it('按姓名分组：**装配口**把它压成不可叙述，不靠调用方自觉', () => {
    const r = runModelQuery(
      JSON.stringify({ op: 'groupCount', collection: 'scores', groupBy: 'studentName' }), STORE
    )
    const a = assembleAnswer('modelQuery', '本地模型查询', r)
    expect(a.containsNames).toBe(true)
    expect(a.narratable).toBe(false)
  })
})

describe('queryContract', () => {
  it('暴露版本与操作名', () => {
    const c = queryContract()
    expect(c.version).toBe(1)
    expect(c.ops).toContain('avg')
    expect(c.operations).toContain('groupBy')
  })
})
