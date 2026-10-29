import { describe, it, expect } from 'vitest'
import {
  COLLECTIONS, METRICS, DIVERGENCES, CONVERGED, OPERATIONS,
  SHAPE_CAPABILITIES, SHAPE_CONVENTIONS, FILTER_CAPABILITIES,
  fieldsOf, isKnownCollection, isKnownField, metricOf, calibersOf,
  describeCaliber, divergenceOf, convergedOf
} from '../src/renderer/src/utils/ai/schema.js'
import { SHAPE_SPECS } from '../src/renderer/src/utils/ai/answerShape.js'
import { FILTER_SPECS } from '../src/renderer/src/utils/ai/answer.js'
import { DOMAINS } from '../src/renderer/src/utils/ai/entities.js'
import { RECORD_EDITOR_FIELDS } from '../src/renderer/src/utils/recordEditorFields.js'
import { STUDENT_COLLECTIONS } from '../src/renderer/src/utils/studentDataHealth.js'
import * as query from '../src/renderer/src/utils/ai/query.js'

/**
 * 口径登记表的结构约束。
 *
 * 这里不验证"公式算得对不对"（那由各视图/意图的单测负责），验证的是
 * **登记表本身是否可信**：字段是否与唯一来源一致、未登记的项是否如实标成
 * "不知道"而不是编一个、已登记的口径分叉是否还在册。
 */

describe('COLLECTIONS：字段来自唯一来源，不重抄', () => {
  it('记录域的字段与 recordEditorFields 逐字一致（抄一份必然漂移）', () => {
    const domains = Object.keys(RECORD_EDITOR_FIELDS)
    expect(domains.length).toBeGreaterThan(0)
    for (const key of domains) {
      expect(COLLECTIONS[key], `记录域 ${key} 未登记`).toBeTruthy()
      // 编辑器字段引用同一份数组，不是内容相同的副本 —— 副本会在上游改动时静默分叉
      expect(COLLECTIONS[key].editorFields).toBe(RECORD_EDITOR_FIELDS[key].fields)
      expect(COLLECTIONS[key].label).toBe(RECORD_EDITOR_FIELDS[key].title)
      expect(COLLECTIONS[key].viaEditor).toBe(true)
      // 可查询字段必须以编辑器字段**逐个同一对象、同序**开头，补登记项只能接在后面。
      // 这样"补登记"不会顺手把某个编辑器字段换成内容相同的副本。
      RECORD_EDITOR_FIELDS[key].fields.forEach((f, i) => {
        expect(COLLECTIONS[key].fields[i], `${key}[${i}] 不是同一个字段对象`).toBe(f)
      })
    }
  })

  it('挂到学生名下的记录域都登记了 studentName，且不多不少', () => {
    // 记录上有 studentName / studentId，但 recordEditorFields 是**抽屉**的字段表 ——
    // 抽屉里"这条记录属于谁"已经定了，不含学生选择器，那是各栏目页自己拼的。
    // 查询要的是记录上真实存在的键，所以按 studentDataHealth 的清单补登记。
    const linked = new Set(STUDENT_COLLECTIONS.map(c => c.key))
    for (const key of linked) {
      expect(COLLECTIONS[key], `关联集合 ${key} 未登记`).toBeTruthy()
      expect(isKnownField(key, 'studentName'), `${key} 少了 studentName`).toBe(true)
      // 补在编辑器字段之后，不是插进去打乱位置
      const editorLen = (COLLECTIONS[key].editorFields || []).length
      expect(COLLECTIONS[key].fields[editorLen].key).toBe('studentName')
    }
    // 反向：没挂学生的集合不该冒出 studentName（多登记会让校验层放行不存在的字段）。
    // v2.4 例外：comp（科创竞赛）按 comp View 的真实表单登记了 studentName /
    // authorOrder —— 竞赛记录与学生关联，字段在编辑器里真实存在，属有意登记。
    const namedNonLinked = new Set(['comp'])
    for (const key of Object.keys(COLLECTIONS)) {
      if (linked.has(key) || namedNonLinked.has(key)) continue
      expect(isKnownField(key, 'studentName'), `${key} 不该有 studentName`).toBe(false)
    }
    expect(isKnownField('comp', 'studentName')).toBe(true)
  })

  it('关联清单与 studentDataHealth 同源（这张表恰好覆盖记录域全体）', () => {
    expect(STUDENT_COLLECTIONS.length).toBeGreaterThan(0)
    expect(new Set(STUDENT_COLLECTIONS.map(c => c.key)))
      .toEqual(new Set(Object.keys(RECORD_EDITOR_FIELDS)))
  })

  it('studentId 不登记 —— 内部主键，分组只会输出一屏 id，且存量数据可能缺', () => {
    expect(isKnownField('scores', 'studentId')).toBe(false)
    expect(isKnownField('scores', 'studentName')).toBe(true)
  })

  it('学生 / 任务是补登记的（recordEditorFields 里没有）', () => {
    expect(RECORD_EDITOR_FIELDS.students).toBeUndefined()
    expect(RECORD_EDITOR_FIELDS.tasks).toBeUndefined()
    expect(Array.isArray(COLLECTIONS.students.fields)).toBe(true)
    expect(Array.isArray(COLLECTIONS.tasks.fields)).toBe(true)
    expect(COLLECTIONS.students.fields.some(f => f.key === 'name')).toBe(true)
    expect(COLLECTIONS.tasks.fields.some(f => f.key === 'dueDate')).toBe(true)
  })

  it('v2.4（1.3.2）补登记的集合字段真实可查：timetable/meeting 等不再返回 null', () => {
    // 1.3.2 之前这六个集合字段未登记（fields 为 null，校验层一律拒绝 = AI 黑盒）；
    // 现在按各 View / 规范化器的真实字段登记，查询校验可以放心用。
    expect(Array.isArray(COLLECTIONS.timetable.fields)).toBe(true)
    expect(COLLECTIONS.timetable.fields.some(f => f.key === 'course')).toBe(true)
    expect(Array.isArray(COLLECTIONS.meeting.fields)).toBe(true)
    expect(COLLECTIONS.meeting.fields.some(f => f.key === 'host')).toBe(true)
    expect(COLLECTIONS.node.fields.some(f => f.key === 'startDate')).toBe(true)
    expect(COLLECTIONS.alumni.fields.some(f => f.key === 'graduateBatch')).toBe(true)
    // 挂到学生名下的竞赛记录：studentName 是真实字段（comp View 表单里就有）
    expect(isKnownField('comp', 'studentName')).toBe(true)
    expect(fieldsOf('timetable')).not.toBeNull()
    expect(fieldsOf('meeting')).not.toBeNull()
  })

  it('派生集合标了 derived —— 它不是 store 上的键', () => {
    // 规则告警由 scanAlerts 现算，取 store.alerts 会得到 undefined，
    // 而它看起来又像普通集合名。标出来是为了让取数层不把它当 store 集合读
    expect(COLLECTIONS.alerts.derived).toBe(true)
    // 非派生的不该有 derived 标记（避免误标导致取数走错路）
    expect(COLLECTIONS.students.derived).toBeUndefined()
    expect(isKnownField('alerts', 'severity')).toBe(false)
  })

  it('每个登记项都有 label；身份证/电话/宿舍/籍贯都标了 sensitive', () => {
    for (const [key, c] of Object.entries(COLLECTIONS)) {
      expect(typeof c.label, `${key} 缺 label`).toBe('string')
      expect(c.label.length).toBeGreaterThan(0)
    }
    for (const key of ['idCard', 'phone', 'dorm', 'nativePlace']) {
      expect(COLLECTIONS.students.fields.find(f => f.key === key).sensitive, `${key} 未标 sensitive`).toBe(true)
    }
  })
})

describe('校验辅助：拿不准就给保守答案', () => {
  it('isKnownCollection', () => {
    expect(isKnownCollection('students')).toBe(true)
    expect(isKnownCollection('psych')).toBe(true)
    expect(isKnownCollection('nope')).toBe(false)
    // 原型链上的键不算合法集合（'constructor' 之类不该被当成数据集）
    expect(isKnownCollection('constructor')).toBe(false)
    expect(isKnownCollection('toString')).toBe(false)
  })

  it('isKnownField 在字段已登记时按字段表判', () => {
    expect(isKnownField('tasks', 'dueDate')).toBe(true)
    expect(isKnownField('tasks', 'title')).toBe(true)
    expect(isKnownField('tasks', '不存在的字段')).toBe(false)
  })

  it('isKnownField 对未登记的集合一律 false；登记过的按字段表判（1.3.2 后 timetable/meeting 已登记）', () => {
    // "没法确认它合法"和"它不合法"在这里必须是同一个答案
    expect(isKnownField('timetable', 'course')).toBe(true)
    expect(isKnownField('meeting', 'date')).toBe(true)
    expect(isKnownField('timetable', 'anything')).toBe(false)
  })

  it('fieldsOf 返回 null 而不是 undefined（调用方只需判 null）', () => {
    expect(fieldsOf('students')).not.toBeNull()
    expect(fieldsOf('nope')).toBeNull()
    expect(fieldsOf('timetable')).not.toBeNull()
  })
})

describe('OPERATIONS：与 query.js 的导出逐一相等', () => {
  // 判据是"与模块导出相等"，不是"我觉得哪些算查询语句"。
  // 旧写法把 sumBy / avgBy 当成"数值小工具"排除在外，而 OPS.sum / OPS.avg
  // 恰恰落在它们身上 —— 手工取舍的标准会漂移，模块比对不会。
  it('就是 query.js 导出的全部函数，一个不多一个不少', () => {
    const exported = Object.keys(query).filter(k => typeof query[k] === 'function').sort()
    expect([...OPERATIONS].sort()).toEqual(exported)
  })

  it('列出的每个名字在 query.js 里都是函数', () => {
    expect(OPERATIONS.length).toBeGreaterThan(0)
    for (const op of OPERATIONS) {
      expect(typeof query[op], `query.js 没有导出 ${op}`).toBe('function')
    }
  })

  it('模型查询跑得起来的那两个聚合原语在册（漏登记过）', () => {
    expect(OPERATIONS).toContain('sumBy')
    expect(OPERATIONS).toContain('avgBy')
  })
})

describe('METRICS：每个可计算指标都带口径', () => {
  it('每项都有 label / formula / denominator，且集合合法', () => {
    const ids = Object.keys(METRICS)
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) {
      const m = METRICS[id]
      expect(typeof m.label, `${id} 缺 label`).toBe('string')
      expect(m.label.length, `${id} label 为空`).toBeGreaterThan(0)
      expect(typeof m.formula, `${id} 缺 formula`).toBe('string')
      // 分母是口径分叉的高发地，缺了它这条登记就没起到作用
      expect(typeof m.denominator, `${id} 缺 denominator`).toBe('string')
      expect(m.denominator.length, `${id} denominator 为空`).toBeGreaterThan(0)
      expect(isKnownCollection(m.collection), `${id} 的集合 ${m.collection} 未登记`).toBe(true)
    }
  })

  it('数量级与精度都写明了（否则界面舍入各写各的）', () => {
    for (const [id, m] of Object.entries(METRICS)) {
      expect(typeof m.value, `${id} 缺 value`).toBe('string')
      expect(m.value.length).toBeGreaterThan(0)
    }
  })

  it('metricOf 未登记返回 null', () => {
    expect(metricOf('scorePassRate')).toBeTruthy()
    expect(metricOf('根本不存在')).toBeNull()
    expect(metricOf(undefined)).toBeNull()
  })

  it('calibersOf 按集合筛出相关口径', () => {
    const scoreCalibers = calibersOf('scores')
    expect(scoreCalibers.map(c => c.id)).toContain('scorePassRate')
    expect(scoreCalibers.every(c => c.collection === 'scores')).toBe(true)
    expect(calibersOf('没有这个集合')).toEqual([])
  })

  it('describeCaliber 拼出含分母的人话；未登记返回空串', () => {
    const text = describeCaliber('scorePassRate')
    expect(text).toContain('及格率')
    expect(text).toContain('分母')
    expect(describeCaliber('没有')).toBe('')
  })
})

describe('SHAPE_CAPABILITIES / SHAPE_CONVENTIONS：形态也是口径的一部分', () => {
  it('能力表引用同一个对象，不重抄（同一份表两处写，漂移时屏幕上看不出来）', () => {
    expect(SHAPE_CAPABILITIES).toBe(SHAPE_SPECS)
    expect(FILTER_CAPABILITIES).toBe(FILTER_SPECS)
  })

  it('能力表的键必须是真实存在的域 —— 拼错一个字母，那个栏目会永远答不了形态', () => {
    for (const key of Object.keys(SHAPE_CAPABILITIES)) {
      expect(DOMAINS[key], `SHAPE_SPECS 里的 ${key} 不是已知域`).toBeTruthy()
    }
  })

  it('登记的形态名必须是已知那几个之一（写错会在能力判定里静默失效）', () => {
    const known = ['rank', 'group', 'trend', 'compare', 'percapita']
    for (const [key, spec] of Object.entries(SHAPE_CAPABILITIES)) {
      expect(spec.shapes.length, `${key} 没登记任何形态`).toBeGreaterThan(0)
      for (const s of spec.shapes) expect(known, `${key} 的形态 ${s}`).toContain(s)
      // 默认度量和默认分组键必须真的存在，否则渲染时会拿到 undefined
      expect(spec.metrics[spec.defaultMetric], `${key} 的默认度量不在 metrics 里`).toBeTruthy()
      if (spec.shapes.includes('group')) {
        expect(spec.groupKeys.length, `${key} 支持分组却没有可分的维度`).toBeGreaterThan(0)
      }
      if (spec.shapes.includes('trend')) {
        expect(spec.dateField, `${key} 支持趋势却没有日期字段`).toBeTruthy()
      }
      // 人均：没有学生字段就摊不到人头上；没有一个可累加的度量就只能摊出一个假数
      if (spec.shapes.includes('percapita')) {
        expect(spec.nameField, `${key} 声明支持人均却没有学生字段`).toBeTruthy()
        expect(
          Object.values(spec.metrics).some(m => m.additive),
          `${key} 声明支持人均，但它的度量全都不可累加`
        ).toBe(true)
      }
    }
  })

  it('不可累加的度量不许标 additive —— 标错就会算出一个谁都不是的"人均分"', () => {
    // 平均分 / 得分率 / 出勤率 / 落实率都是"一行里已经做过一次平均"的量；
    // 把各人的平均分加起来除以人数，得到的数既不是加权平均分也不是任何一个人的分。
    // 这条守卫的价值在于：真有人给 avg 标上 additive 时，上面的能力判定会**照它算**
    // 并给出一个看着完全合理的数，而屏幕上没有任何一处能让人察觉。
    const ADDITIVE_OK = ['failCount', 'absent']
    for (const [key, spec] of Object.entries(SHAPE_CAPABILITIES)) {
      for (const [mk, m] of Object.entries(spec.metrics)) {
        if (!m.additive) continue
        expect(m.isCount || ADDITIVE_OK.includes(mk),
          `${key}.${mk} 被标成可累加，但它不是条数类的量`).toBeTruthy()
      }
    }
  })

  it('每条约定都有 rule 和 settled —— 只写规矩不写理由，下次会被推翻重来', () => {
    expect(SHAPE_CONVENTIONS.length).toBeGreaterThan(0)
    const keys = SHAPE_CONVENTIONS.map(c => c.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const c of SHAPE_CONVENTIONS) {
      expect(typeof c.rule).toBe('string')
      expect(c.rule.length).toBeGreaterThan(10)
      expect(typeof c.settled).toBe('string')
      expect(c.settled.length).toBeGreaterThan(20)
    }
    // 3b 最要紧的两条：不改老问法、答不了必须说出来
    expect(keys).toContain('noShapeNoChange')
    expect(keys).toContain('unsupportedSpoken')
  })
})

describe('DIVERGENCES / CONVERGED：分叉要么在册、要么写清收敛依据', () => {
  it('当前没有未收敛的分叉（10-03 第 1 刀 + 第 1 刀补已全部统一）', () => {
    // ⚠️ 这张表清零**不等于**"所有口径都没问题了"。
    // 它只回答一个问题：**AI 与页面是否对同一份数据给出不同的数**。
    // 两边一致地错（例：`2026/10/5` 这类斜杠日期在字符串比较下永远判成不逾期）
    // 不在这张表的管辖范围内 —— 那是数据格式问题，记在问题清单里等裁决。
    expect(DIVERGENCES).toEqual([])
  })

  it('若有未收敛的分叉，必须写清两侧算法与影响', () => {
    for (const d of DIVERGENCES) {
      expect(METRICS[d.id], `分叉 ${d.id} 指向了不存在的指标`).toBeTruthy()
      expect(typeof d.ai).toBe('string')
      expect(typeof d.page).toBe('string')
      expect(typeof d.impact).toBe('string')
    }
  })

  it('收敛过的分叉留了记录：写清当时差在哪、收到哪一边、为什么', () => {
    // 留着这一节是为了防止"下次发现两处写法不同时又各写一套" ——
    // 划掉的分叉必须留下判给哪边的依据，否则收敛这件事下次会重做一遍。
    expect(CONVERGED.length).toBeGreaterThan(0)
    for (const d of CONVERGED) {
      expect(METRICS[d.id], `收敛记录 ${d.id} 指向了不存在的指标`).toBeTruthy()
      expect(typeof d.was).toBe('string')
      expect(typeof d.now).toBe('string')
      expect(d.was.length).toBeGreaterThan(20)
      expect(d.now.length).toBeGreaterThan(20)
    }
    const ids = CONVERGED.map(d => d.id)
    expect(ids).toContain('scorePassRate')
    expect(ids).toContain('scoreExcellentRate')
    // "没填满分算不算分母"这条收敛记在 scoreAvgRate 名下（它改的就是这个指标的分母）
    expect(ids).toContain('scoreAvgRate')
    // 第 1 刀补：两支算式各写一遍（今天算出来的数一样，所以不会红的那种）
    expect(ids).toContain('graduateRate')
    expect(ids).toContain('tasksOverdue')
  })

  it('收敛记录与在册分叉不重叠（同一指标不可能既未收敛又已收敛）', () => {
    const live = new Set(DIVERGENCES.map(d => d.id))
    for (const d of CONVERGED) expect(live.has(d.id)).toBe(false)
  })

  it('divergenceOf / convergedOf 命中与未命中', () => {
    expect(divergenceOf('scorePassRate')).toBeNull()
    expect(divergenceOf('talksTotal')).toBeNull()
    expect(convergedOf('scorePassRate')).toBeTruthy()
    expect(convergedOf('talksTotal')).toBeNull()
  })

  it('两个成绩率指标都写明了分母（分叉十次有九次出在分母）', () => {
    const pass = METRICS.scorePassRate
    const exc = METRICS.scoreExcellentRate
    expect(pass.denominator).toContain('fullScore')
    expect(exc.denominator).toContain('fullScore')
  })
})
