import { describe, it, expect } from 'vitest'
import {
  RISK_DIMENSIONS, FAIL_BANDS, ABSENT_BANDS, DISCIPLINE_SCORES,
  DISCIPLINE_UNKNOWN_TYPE, PSYCH_LEVEL_SCORES, PSYCH_RELIEVED_CAP,
  FOCUS_PSYCH_SCORES, PSYCH_KEYWORD_FLOOR, FINANCE_LEVEL_SCORES,
  FINANCE_UNKNOWN_LEVEL, HIGH_DIM_SCORE, HIGH_DIM_COUNT, OVERALL_LEVELS,
  buildRiskRadar, buildRiskContextIndex, buildProfileMetrics,
  buildRadarShape, riskTone
} from '../src/renderer/src/utils/riskRadar.js'
import { buildContext } from '../src/renderer/src/utils/alertRules.js'
import { computeScoreStats } from '../src/renderer/src/utils/scoreStats.js'
import { buildStudentProfile } from '../src/renderer/src/utils/studentProfile.js'
import { makeStore, MONTH } from './fixtures/aiStore.js'

/**
 * 风险雷达（批次三 · 3B）。
 *
 * 这个文件钉的是**能被复算的数字**，不是"跑起来不报错"：
 *   1. 三张分档表本身是对的数据（降序、单调、覆盖到 0），遍历钉住；
 *   2. 每个维度的取数口径与 P2 预警同源（学业走 computeScoreStats，
 *      出勤/心理关键词走 buildContext 的 ctx）—— 不然同一个学生在本页和
 *      预警面板里会是两个结论；
 *   3. **"没有依据"与"1 分"不是一回事**：没记录时必须 known=false，
 *      全无依据时综合等级是 null 而不是"平稳"。
 *      这条最容易被后来的改动顺手抹平（`score || 1` 之类），单独钉。
 *   4. 雷达几何算出来的每个数都是有限数 —— SVG 里一个 NaN 会让整条
 *      polygon 静默消失，不报错、不留痕。
 */

// ── 造数据的小工具 ──────────────────────────────────────

const NAME = '测试生'

function student (over = {}) {
  return { id: 'x1', name: NAME, class: '测试1班', grade: '2023级', eduYears: '4', ...over }
}

/** buildContext 会无条件访问这些集合，少一个就抛 */
function storeOf (over = {}) {
  return {
    students: [], scores: [], talks: [], focus: [], warnhelp: [], psych: [],
    attendance: [], discipline: [], safety: [], graduate: [], finance: [],
    settings: {},
    ...over
  }
}

/** 一句"属于该学生"的记录（只写姓名 —— 全项目既有的写法） */
function rec (over = {}) {
  return { studentName: NAME, ...over }
}

/** n 门不及格的成绩（每科一条，互不重名 → computeScoreStats 不会合并） */
function failing (n) {
  return Array.from({ length: n }, (_, i) => rec({
    id: `f${i}`, subject: `科目${i + 1}`, score: 50, fullScore: 100, credit: 1
  }))
}

/** 一份"成绩全过但都不高"的成绩（62 分 → 11 档表里绩点就是 0） */
function allLowPass (n = 3) {
  return Array.from({ length: n }, (_, i) => rec({
    id: `p${i}`, subject: `科目${i + 1}`, score: 62, fullScore: 100, credit: 1
  }))
}

/** 直接给出五维里的某一维 */
function dimOf (radar, key) {
  return radar.dimensions.find(d => d.key === key)
}

// ── 分档表本身 ──────────────────────────────────────────

describe('分档表 · 表是对的，才谈得上分数是对的', () => {
  const tables = { FAIL_BANDS, ABSENT_BANDS }

  for (const [name, bands] of Object.entries(tables)) {
    it(`${name}：按 min 降序排列，且 min 越小分数不升`, () => {
      for (let i = 1; i < bands.length; i++) {
        expect(bands[i].min, `${name} 第 ${i} 档的 min 没比上一档小`).toBeLessThan(bands[i - 1].min)
        expect(bands[i].score, `${name} 第 ${i} 档分数反而更高了（档位交叉）`).toBeLessThanOrEqual(bands[i - 1].score)
      }
    })

    it(`${name}：最底一档覆盖到 0，分数落在 1~5`, () => {
      expect(bands[bands.length - 1].min).toBe(0)
      for (const b of bands) {
        expect(b.score).toBeGreaterThanOrEqual(1)
        expect(b.score).toBeLessThanOrEqual(5)
      }
    })
  }

  it('⚠️ 经济维度：A等（特别困难）必须重于 C等（一般困难）', () => {
    // constants/school.js 写得很清楚：A等=家庭经济特别困难。
    // 初版方案里那组 "A→3、B→4、C→5" 是反的 —— 照它实现，雷达上会出现
    // "一般困难比特别困难更危险"，所以这条断言把方向钉死。
    expect(FINANCE_LEVEL_SCORES['A等']).toBeGreaterThan(FINANCE_LEVEL_SCORES['B等'])
    expect(FINANCE_LEVEL_SCORES['B等']).toBeGreaterThan(FINANCE_LEVEL_SCORES['C等'])
    expect(FINANCE_LEVEL_SCORES['A等']).toBe(FINANCE_LEVEL_SCORES['特别困难'])
    expect(FINANCE_LEVEL_SCORES['一般困难']).toBe(FINANCE_LEVEL_SCORES['C等'])
  })

  it('纪律维度：记过及以上同档，通报批评最轻', () => {
    for (const t of ['记过', '记大过', '留校察看', '开除学籍']) {
      expect(DISCIPLINE_SCORES[t], t).toBe(5)
    }
    expect(DISCIPLINE_SCORES['严重警告']).toBe(4)
    expect(DISCIPLINE_SCORES['警告']).toBe(3)
    expect(DISCIPLINE_SCORES['通报批评']).toBe(2)
    // 认不出类型时的兜底必须夹在"最轻的真实处分"和"最重"之间
    expect(DISCIPLINE_UNKNOWN_TYPE).toBeLessThanOrEqual(5)
    expect(DISCIPLINE_UNKNOWN_TYPE).toBeGreaterThan(1)
  })

  it('心理维度：高危 > 中危 > 低危 > 正常，两种 schema 都认', () => {
    expect(PSYCH_LEVEL_SCORES['高危']).toBe(5)
    expect(PSYCH_LEVEL_SCORES['危机']).toBe(5)
    expect(PSYCH_LEVEL_SCORES['中危']).toBe(PSYCH_LEVEL_SCORES['关注'])
    expect(PSYCH_LEVEL_SCORES['中危']).toBeGreaterThan(PSYCH_LEVEL_SCORES['低危'])
    expect(PSYCH_LEVEL_SCORES['低危']).toBeGreaterThan(PSYCH_LEVEL_SCORES['正常'])
    expect(PSYCH_RELIEVED_CAP).toBeLessThan(PSYCH_LEVEL_SCORES['中危'])
  })

  it('维度表：5 个维度、key 不重复、都有中文名', () => {
    expect(RISK_DIMENSIONS).toHaveLength(5)
    expect(new Set(RISK_DIMENSIONS.map(d => d.key)).size).toBe(5)
    for (const d of RISK_DIMENSIONS) {
      expect(d.label.trim()).toBeTruthy()
      expect(d.hint.trim()).toBeTruthy()
    }
  })

  it('综合等级表：1~5 连续，每档都有说法', () => {
    expect(OVERALL_LEVELS.map(l => l.score)).toEqual([1, 2, 3, 4, 5])
    for (const l of OVERALL_LEVELS) expect(l.label.trim()).toBeTruthy()
  })
})

// ── 学业 ────────────────────────────────────────────────

describe('学业维', () => {
  const radarWith = (scores, settings = {}) => buildRiskRadar(
    student(), storeOf({ students: [student()], scores, settings })
  )

  it('没有成绩 → 不是 1 分，是「没有依据」', () => {
    const d = dimOf(radarWith([]), 'academic')
    expect(d.known).toBe(false)
    expect(d.reason).toContain('没有成绩记录')
  })

  it('挂科门数分档：0→1、1→2、2→3、3→4、5→5', () => {
    expect(dimOf(radarWith([]), 'academic').score).toBe(1)
    expect(dimOf(radarWith(failing(1)), 'academic').score).toBe(2)
    expect(dimOf(radarWith(failing(2)), 'academic').score).toBe(3)
    expect(dimOf(radarWith(failing(3)), 'academic').score).toBe(4)
    expect(dimOf(radarWith(failing(5)), 'academic').score).toBe(5)
    expect(dimOf(radarWith(failing(9)), 'academic').score).toBe(5)
  })

  it('⚠️ 不挂科但绩点贴地（全校 11 档表里 60~63 分绩点就是 0）要加一级', () => {
    const d = dimOf(radarWith(allLowPass(3)), 'academic')
    expect(d.known).toBe(true)
    expect(d.score).toBe(2)
    expect(d.reason).toContain('绩点')
  })

  it('⚠️ 挂科时不重复按绩点加权 —— 否则挂 1 科就顶到 3 分', () => {
    // 挂科必然把绩点压下来，两处都算就是拿同一个事实算两遍
    const d = dimOf(radarWith(failing(1)), 'academic')
    expect(d.score).toBe(2)
  })

  it('绩点警戒线读设置里的同一个阈值（与 P2 的 gpa-low 同源）', () => {
    const strict = dimOf(radarWith(allLowPass(3), { alertRules: { gpaThreshold: 0.5 } }), 'academic')
    // GPA 0 < 0.5，仍然命中
    expect(strict.score).toBe(2)
    const loose = dimOf(radarWith(allLowPass(3), { alertRules: { gpaThreshold: 0 } }), 'academic')
    expect(loose.score).toBe(1)
  })

  it('口径与成绩页同源：挂科门数就是 computeScoreStats 的那个数', () => {
    const scores = failing(3)
    expect(dimOf(radarWith(scores), 'academic').reason)
      .toContain(`${computeScoreStats(scores).failingCount} 科不及格`)
  })
})

// ── 出勤 ────────────────────────────────────────────────

describe('出勤维', () => {
  const radarWith = (attendance, ctx, settings = {}) => buildRiskRadar(
    student(), storeOf({ students: [student()], attendance, settings }), ctx
  )
  const absent = (n) => Array.from({ length: n }, (_, i) => ({
    id: `a${i}`, studentId: 'x1', studentName: NAME,
    type: '缺勤', startDate: `${MONTH}-0${(i % 8) + 1}`
  }))

  it('没有考勤记录 → 没有依据', () => {
    const d = dimOf(radarWith([], {}), 'attendance')
    expect(d.known).toBe(false)
  })

  it('本月缺勤条数分档：1–2→2、3–4→3、5–7→4、≥8→5', () => {
    // ctx 里 consecutiveAbsent 归零，单独看分档表这一层
    expect(dimOf(radarWith(absent(0), { consecutiveAbsent: 0, monthAbsentDays: 0 }), 'attendance').score).toBe(1)
    expect(dimOf(radarWith(absent(1), { consecutiveAbsent: 0, monthAbsentDays: 1 }), 'attendance').score).toBe(2)
    expect(dimOf(radarWith(absent(2), { consecutiveAbsent: 0, monthAbsentDays: 2 }), 'attendance').score).toBe(2)
    expect(dimOf(radarWith(absent(3), { consecutiveAbsent: 0, monthAbsentDays: 3 }), 'attendance').score).toBe(3)
    expect(dimOf(radarWith(absent(4), { consecutiveAbsent: 0, monthAbsentDays: 4 }), 'attendance').score).toBe(3)
    expect(dimOf(radarWith(absent(5), { consecutiveAbsent: 0, monthAbsentDays: 5 }), 'attendance').score).toBe(4)
    expect(dimOf(radarWith(absent(8), { consecutiveAbsent: 0, monthAbsentDays: 8 }), 'attendance').score).toBe(5)
  })

  it('连续缺勤达到阈值（默认 3）加一级，并且说明里写出来', () => {
    const d = dimOf(radarWith(absent(3), { consecutiveAbsent: 3, monthAbsentDays: 3 }), 'attendance')
    expect(d.score).toBe(4)
    expect(d.reason).toContain('连续缺勤 3')
  })

  it('阈值可配置，与 P2 的 attendance-absent 读同一个设置项', () => {
    const d = dimOf(
      radarWith(absent(3), { consecutiveAbsent: 3, monthAbsentDays: 3 }, { alertRules: { absentThreshold: 5 } }),
      'attendance'
    )
    expect(d.score).toBe(3) // 3 < 5，不升级
  })

  it('⚠️ 缺勤条数取 ctx 的，不自己再数一遍（否则本页与预警面板会数岔）', () => {
    // 库里只放 1 条，ctx 说本月 8 条：以 ctx 为准
    const d = dimOf(radarWith(absent(1), { consecutiveAbsent: 0, monthAbsentDays: 8 }), 'attendance')
    expect(d.score).toBe(5)
    expect(d.reason).toContain('本月缺勤 8 天')
  })

  it('没有 ctx 时退回本地数，用的是同一对语义函数（type/status、startDate/date 都认）', () => {
    const legacy = [
      { id: 'l1', studentId: 'x1', status: '缺勤', date: `${MONTH}-01` },
      { id: 'l2', studentId: 'x1', status: '缺勤', date: `${MONTH}-02` },
      { id: 'l3', studentId: 'x1', status: '缺勤', date: `${MONTH}-03` }
    ]
    const d = dimOf(buildRiskRadar(student(), storeOf({ students: [student()], attendance: legacy }), {}), 'attendance')
    expect(d.known).toBe(true)
    expect(d.reason).toContain('本月缺勤 3 天')
  })

  it('上个月的缺勤不算进本月', () => {
    const old = [{ id: 'o1', studentId: 'x1', type: '缺勤', startDate: '2020-01-05' }]
    const d = dimOf(buildRiskRadar(student(), storeOf({ students: [student()], attendance: old }), {}), 'attendance')
    expect(d.reason).toContain('本月缺勤 0 天')
    expect(d.score).toBe(1)
  })
})

// ── 心理 ────────────────────────────────────────────────

describe('心理维', () => {
  const radarWith = (psych, ctx = {}, extra = {}) => buildRiskRadar(
    student(), storeOf({ students: [student()], psych, ...extra }), ctx
  )

  it('没有摸排也没有关注记录 → 没有依据', () => {
    const d = dimOf(radarWith([]), 'psych')
    expect(d.known).toBe(false)
    expect(d.reason).toContain('没有心理摸排记录')
  })

  it('一条「正常」的摸排是有依据的 1 分，说明里要写出来（不能是空串）', () => {
    const d = dimOf(radarWith([rec({ riskLevel: '正常', date: '2026-09-01' })]), 'psych')
    expect(d.known).toBe(true)
    expect(d.score).toBe(1)
    expect(d.reason).toContain('正常')
  })

  it('等级映射：高危/危机 5、中危/关注 3、低危 2、正常 1', () => {
    const scoreOf = (r) => dimOf(radarWith([rec(r)]), 'psych').score
    expect(scoreOf({ riskLevel: '高危' })).toBe(5)
    expect(scoreOf({ level: '危机' })).toBe(5) // 旧备份的 schema
    expect(scoreOf({ riskLevel: '中危' })).toBe(3)
    expect(scoreOf({ level: '关注' })).toBe(3)
    expect(scoreOf({ riskLevel: '低危' })).toBe(2)
    expect(scoreOf({ riskLevel: '正常' })).toBe(1)
  })

  it('已缓解的高危封顶在 2 分，但记忆保留（说明里写「已缓解」）', () => {
    const d = dimOf(radarWith([rec({ riskLevel: '高危', relieved: true })]), 'psych')
    expect(d.score).toBe(PSYCH_RELIEVED_CAP)
    expect(d.reason).toContain('已缓解')
  })

  it('重点学生名单里的心理关注按 L1→5、L2→3、L3→2', () => {
    const withFocus = (level) => dimOf(radarWith([], {}, {
      focus: [{ studentName: NAME, level, category: '心理' }]
    }), 'psych').score
    expect(withFocus('L1')).toBe(5)
    expect(withFocus('L2')).toBe(3)
    expect(withFocus('L3')).toBe(2)
    expect(FOCUS_PSYCH_SCORES.L1).toBe(5)
  })

  it('关注类别不是心理的不算进心理维', () => {
    const d = dimOf(radarWith([], {}, {
      focus: [{ studentName: NAME, level: 'L1', category: '学业' }]
    }), 'psych')
    expect(d.known).toBe(false)
    expect(d.score).toBe(1)
  })

  it('近期谈话命中心理关键词：下限 4 分（P2 里这是 critical 规则）', () => {
    const d = dimOf(radarWith([], { hasPsychKeywords: true, matchedKeywords: '焦虑、失眠' }), 'psych')
    expect(d.score).toBe(PSYCH_KEYWORD_FLOOR)
    expect(d.reason).toContain('焦虑、失眠')
  })

  it('关键词不把已有更高等级的分压下去，但仍要提一句', () => {
    const d = dimOf(radarWith([rec({ riskLevel: '高危' })], { hasPsychKeywords: true, matchedKeywords: '失眠' }), 'psych')
    expect(d.score).toBe(5)
    expect(d.reason).toContain('高危')
    expect(d.reason).toContain('失眠')
  })
})

// ── 纪律 ────────────────────────────────────────────────

describe('纪律维', () => {
  const radarWith = (discipline) => buildRiskRadar(
    student(), storeOf({ students: [student()], discipline })
  )

  it('没有处分记录 → 没有依据（不说"他没问题"）', () => {
    const d = dimOf(radarWith([]), 'discipline')
    expect(d.known).toBe(false)
    expect(d.score).toBe(1)
  })

  it('级别映射：通报批评 2、警告 3、严重警告 4、记过及以上 5', () => {
    const scoreOf = (type) => dimOf(radarWith([rec({ type })]), 'discipline').score
    expect(scoreOf('通报批评')).toBe(2)
    expect(scoreOf('警告')).toBe(3)
    expect(scoreOf('严重警告')).toBe(4)
    expect(scoreOf('记过')).toBe(5)
    expect(scoreOf('开除学籍')).toBe(5)
  })

  it('多条取最重的一条', () => {
    const d = dimOf(radarWith([rec({ type: '警告' }), rec({ type: '记过' }), rec({ type: '通报批评' })]), 'discipline')
    expect(d.score).toBe(5)
    expect(d.reason).toContain('记过')
  })

  it('⚠️ 已撤销 / 已到期的不算当下风险（与 P2 的「在处处分」同一判定）', () => {
    const d = dimOf(radarWith([rec({ type: '记过', status: '已撤销' })]), 'discipline')
    expect(d.score).toBe(1)
    // 但确实有记录，所以不是"没有依据"，而是"有依据地判为 1 分"
    expect(d.known).toBe(true)
    expect(d.reason).toContain('撤销')
  })

  it('撤销的与生效的并存时只看生效的那条', () => {
    const d = dimOf(radarWith([
      rec({ type: '记过', status: '已撤销' }),
      rec({ type: '警告', status: '生效中' })
    ]), 'discipline')
    expect(d.score).toBe(3)
    expect(d.reason).toContain('另有 1 条已撤销')
  })

  it('级别读不出来时落在"最轻的真实处分"档，并把不确定写出来', () => {
    const d = dimOf(radarWith([rec({})]), 'discipline')
    expect(d.score).toBe(DISCIPLINE_UNKNOWN_TYPE)
    expect(d.reason).toContain('级别未登记')
  })
})

// ── 经济 ────────────────────────────────────────────────

describe('经济维', () => {
  const radarWith = (finance) => buildRiskRadar(
    student(), storeOf({ students: [student()], finance })
  )

  it('没有资助记录 → 没有依据', () => {
    const d = dimOf(radarWith([]), 'finance')
    expect(d.known).toBe(false)
    expect(d.score).toBe(1)
  })

  it('困难认定等级：特别困难/A等 5、困难/B等 4、一般困难/C等 3', () => {
    const scoreOf = (level) => dimOf(radarWith([rec({ level })]), 'finance').score
    expect(scoreOf('特别困难')).toBe(5)
    expect(scoreOf('A等')).toBe(5)
    expect(scoreOf('困难')).toBe(4)
    expect(scoreOf('B等')).toBe(4)
    expect(scoreOf('一般困难')).toBe(3)
    expect(scoreOf('C等')).toBe(3)
  })

  it('受助记录不改变困难档：认可得出来的最高一档', () => {
    const d = dimOf(radarWith([rec({ type: '助学金', level: 'C等' }), rec({ type: '贫困认定', level: 'A等' })]), 'finance')
    expect(d.score).toBe(5)
    expect(d.reason).toContain('A等')
  })

  it('有资助记录但读不出困难档位时兜底，并写明"未登记"', () => {
    const d = dimOf(radarWith([rec({ type: '助学金', level: '国家励志助学金' })]), 'finance')
    expect(d.score).toBe(FINANCE_UNKNOWN_LEVEL)
    expect(d.reason).toContain('未登记')
  })
})

// ── 综合 ────────────────────────────────────────────────

describe('综合等级', () => {
  it('⚠️ 五维全无依据 → 分数是 null（不是"平稳"）', () => {
    const r = buildRiskRadar(student(), storeOf({ students: [student()] }))
    expect(r.overall.score).toBe(null)
    expect(r.overall.label).toBe('暂无数据')
    expect(r.coverage).toEqual({ known: 0, total: 5 })
    // 每一个维度都必须是"没有依据"，不能有一个被悄悄算成 1 分
    expect(r.dimensions.every(d => d.known === false)).toBe(true)
  })

  it('取最高维度，说明里点名是哪一维', () => {
    const r = buildRiskRadar(student(), storeOf({
      students: [student()], scores: failing(3)
    }))
    expect(r.overall.score).toBe(4)
    expect(r.overall.reason).toContain('学业风险 4 分')
    expect(r.overall.boosted).toBe(false)
  })

  it('≥2 个维度达到 4 分以上时上调一级', () => {
    const r = buildRiskRadar(student(), storeOf({
      students: [student()],
      scores: failing(3),                                   // 学业 4
      psych: [rec({ riskLevel: '高危' })]                   // 心理 5
    }))
    expect(r.overall.score).toBe(5)
    expect(r.overall.boosted).toBe(true)
    expect(r.overall.reason).toContain('上调一级')
  })

  // 门槛只该有一份定义。测试里写死 4 和 2 的话，改常量时这条会跟着"假装通过"，
  // 而 reason 里那句人话还写着旧数字 —— 界面和数据就此各说各的。
  it('升级门槛就是 HIGH_DIM_SCORE / HIGH_DIM_COUNT，理由里也报同一个数', () => {
    const r = buildRiskRadar(student(), storeOf({
      students: [student()],
      scores: failing(3),
      psych: [rec({ riskLevel: '高危' })]
    }))
    const high = r.dimensions.filter(d => d.known && d.score >= HIGH_DIM_SCORE)
    expect(high.length).toBeGreaterThanOrEqual(HIGH_DIM_COUNT)
    expect(r.overall.boosted).toBe(true)
    expect(r.overall.reason).toContain(`达到 ${HIGH_DIM_SCORE} 分及以上`)

    // 差一分就不该算"高" —— 否则门槛形同虚设
    const below = buildRiskRadar(student(), storeOf({
      students: [student()],
      scores: failing(2),                                   // 学业 3
      psych: [rec({ riskLevel: '中危' })]                   // 心理 3
    }))
    expect(below.dimensions.filter(d => d.known && d.score >= HIGH_DIM_SCORE)).toHaveLength(0)
    expect(below.overall.boosted).toBe(false)
  })

  it('只有一个维度高时不升级', () => {
    const r = buildRiskRadar(student(), storeOf({
      students: [student()], psych: [rec({ riskLevel: '高危' })]
    }))
    expect(r.overall.score).toBe(5) // 高危本身就是最高档
    expect(r.overall.boosted).toBe(false)
    const r2 = buildRiskRadar(student(), storeOf({
      students: [student()], scores: failing(3)
    }))
    expect(r2.overall.score).toBe(4)
    expect(r2.overall.boosted).toBe(false)
  })

  it('分数封顶在 5，不会溢出成 6', () => {
    const r = buildRiskRadar(student(), storeOf({
      students: [student()],
      scores: failing(6),
      psych: [rec({ riskLevel: '高危' })],
      discipline: [rec({ type: '记过' })]
    }))
    expect(r.overall.score).toBe(5)
  })

  it('覆盖度：只有处分记录的学生也是有依据的（known 1/5）', () => {
    const r = buildRiskRadar(student(), storeOf({
      students: [student()], discipline: [rec({ type: '警告' })]
    }))
    expect(r.coverage).toEqual({ known: 1, total: 5 })
    expect(r.overall.score).toBe(3)
  })

  it('没传学生不抛错，返回空结论', () => {
    const r = buildRiskRadar(null, storeOf())
    expect(r.dimensions).toEqual([])
    expect(r.overall.score).toBe(null)
  })
})

// ── 与 P2 同源 ──────────────────────────────────────────

describe('⚠️ 与 P2 预警规则同源', () => {
  const store = makeStore()
  const ding = store.students.find(s => s.name === '丁一')

  it('出勤维用的连续缺勤就是 buildContext 数的那个数', () => {
    const ctx = buildContext(store).find(c => c.id === ding.id)
    const r = buildRiskRadar(ding, store, ctx)
    const d = dimOf(r, 'attendance')
    expect(ctx.consecutiveAbsent).toBe(3)
    expect(d.reason).toContain(`连续缺勤 ${ctx.consecutiveAbsent}`)
    expect(d.reason).toContain(`本月缺勤 ${ctx.monthAbsentDays}`)
  })

  it('buildRiskContextIndex 与直接 buildContext 得出同一批值', () => {
    const index = buildRiskContextIndex(store)
    expect(index.size).toBe(store.students.length)
    for (const ctx of buildContext(store)) {
      const mine = index.get(ctx.id)
      expect(mine.monthAbsent).toBe(ctx.monthAbsent)
      expect(mine.monthAbsentDays).toBe(ctx.monthAbsentDays)
      expect(mine.consecutiveAbsent).toBe(ctx.consecutiveAbsent)
      expect(mine.monthAttendanceRate).toBe(ctx.monthAttendanceRate)
    }
  })

  it('指标卡上的出勤率就是预警面板那个数（同一个口径，不各算各的）', () => {
    const ctx = buildRiskContextIndex(store).get(ding.id)
    const profile = buildStudentProfile(ding, store)
    const cards = buildProfileMetrics(ding, store, { profile, ctx })
    const att = cards.find(c => c.key === 'attendance')
    expect(att.value).toBe(String(ctx.monthAttendanceRate))
    expect(att.note).toContain(`本月缺勤 ${ctx.monthAbsentDays} 天`)
  })

  it('集合缺失时不抛错，退回"没有依据"而不是崩掉整页', () => {
    // 只有一个 students 数组的残缺 store
    expect(() => buildRiskRadar(student(), { students: [student()] })).not.toThrow()
    const r = buildRiskRadar(student(), { students: [student()] })
    expect(r.overall.score).toBe(null)
  })

  it('真实假数据上逐人跑一遍都不抛错，分数落在 1~5', () => {
    const index = buildRiskContextIndex(store)
    for (const s of store.students) {
      const r = buildRiskRadar(s, store, index.get(s.id))
      expect(r.dimensions).toHaveLength(5)
      for (const d of r.dimensions) {
        expect(d.score, `${s.name} · ${d.label}`).toBeGreaterThanOrEqual(1)
        expect(d.score, `${s.name} · ${d.label}`).toBeLessThanOrEqual(5)
        expect(d.reason.trim(), `${s.name} · ${d.label} 没有说明`).toBeTruthy()
      }
      if (r.overall.score != null) {
        expect(r.overall.score).toBeGreaterThanOrEqual(Math.max(...r.dimensions.filter(d => d.known).map(d => d.score)))
        expect(r.overall.label.trim()).toBeTruthy()
      }
    }
  })
})

// ── 雷达几何 ────────────────────────────────────────────

describe('雷达几何 · SVG 里一个 NaN 就会让整条 polygon 静默消失', () => {
  const dims = [
    { key: 'a', label: '甲', score: 5, known: true },
    { key: 'b', label: '乙', score: 3, known: true },
    { key: 'c', label: '丙', score: 1, known: true },
    { key: 'd', label: '丁', score: 4, known: true },
    { key: 'e', label: '戊', score: 2, known: true }
  ]

  it('五个轴：第一个朝正上（x 居中、y 在上方），顺时针排', () => {
    const s = buildRadarShape(dims, { size: 220 })
    expect(s.axes).toHaveLength(5)
    expect(s.axes[0].lx).toBeCloseTo(s.cx, 0)
    expect(s.axes[0].ly).toBeLessThan(s.cy)
    // 第 2 个轴在右上（x > cx），第 5 个在左上（x < cx）
    expect(s.axes[1].lx).toBeGreaterThan(s.cx)
    expect(s.axes[4].lx).toBeLessThan(s.cx)
  })

  it('满分的顶点正好落在轴上（半径处），1 分缩到 0.2 倍', () => {
    const s = buildRadarShape(dims, { size: 220 })
    const a = s.axes[0]
    expect(Math.hypot(a.x - s.cx, a.y - s.cy)).toBeCloseTo(s.radius, 1)
    const c = s.axes[2] // 1 分
    expect(Math.hypot(c.x - s.cx, c.y - s.cy)).toBeCloseTo(s.radius * 0.2, 1)
  })

  it('网格 5 层，每层 5 个点，层数越大越靠外', () => {
    const s = buildRadarShape(dims)
    expect(s.rings).toHaveLength(5)
    const outer = (ring) => Math.max(...ring.points.split(' ').map(p => Number(p.split(',')[0])))
    expect(outer(s.rings[4])).toBeGreaterThan(outer(s.rings[0]))
    for (const r of s.rings) expect(r.points.split(' ')).toHaveLength(5)
  })

  it('形状点串是 5 个合法坐标，没有 NaN', () => {
    const s = buildRadarShape(dims)
    const pts = s.shape.split(' ').map(p => p.split(',').map(Number))
    expect(pts).toHaveLength(5)
    for (const [x, y] of pts) {
      expect(Number.isFinite(x)).toBe(true)
      expect(Number.isFinite(y)).toBe(true)
    }
  })

  it('分数缺失 / 非数字 / 维度为空都不产生 NaN', () => {
    const messy = [
      { key: 'a', label: '甲' },
      { key: 'b', label: '乙', score: 'x' },
      { key: 'c', label: '丙', score: 0 },
      { key: 'd', label: '丁', score: 99 },
      { key: 'e', label: '戊', score: null }
    ]
    const s = buildRadarShape(messy)
    for (const p of s.shape.split(' ')) {
      for (const v of p.split(',')) expect(Number.isFinite(Number(v))).toBe(true)
    }
    expect(s.shape.split(' ')).toHaveLength(5)

    const empty = buildRadarShape([])
    expect(empty.axes).toEqual([])
    expect(empty.shape).toBe('')
  })

  it('标签的贴边方向：右侧左对齐、左侧右对齐、正上居中', () => {
    const s = buildRadarShape(dims)
    expect(s.axes[0].anchor).toBe('middle')
    expect(s.axes[1].anchor).toBe('start')
    expect(s.axes[4].anchor).toBe('end')
  })

  it('画得进画布：数据点和轴端点都在 0~size 之内', () => {
    const s = buildRadarShape(dims, { size: 220 })
    for (const a of s.axes) {
      for (const v of [a.x, a.y, a.ax, a.ay]) {
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(s.size)
      }
    }
  })

  // ⚠ 这条是"截图才发现"的那类缺陷的守卫。
  // 上一版只断言了锚点 lx 落在 0~size 之内 —— 锚点确实在里面，但 text-anchor=end
  // 的字是从锚点**往左**铺开的，「经济 4」整行伸到了 x<0，SVG 把它静默裁成「济 4」。
  // 只查锚点的断言对此全绿，所以这里改查**字的渲染盒**。
  it('⚠️ 标签整行字都画得进画布（不是只把锚点放进去）', () => {
    const s = buildRadarShape(dims, { size: 220 })
    // 和被测实现同一套估宽：中日韩一个字宽、其余 0.55 个字宽
    const w = (t) => [...t].reduce((n, c) => n + (/[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/.test(c) ? 11 : 11 * 0.55), 0)
    for (const a of s.axes) {
      const width = w(a.text)
      const left = a.anchor === 'end' ? a.lx - width : a.anchor === 'start' ? a.lx : a.lx - width / 2
      expect(left, `${a.text} 左边被切了`).toBeGreaterThanOrEqual(-s.padX)
      expect(left + width, `${a.text} 右边被切了`).toBeLessThanOrEqual(s.size + s.padX)
      const top = a.baseline === 'hanging' ? a.ly : a.baseline === 'auto' ? a.ly - 11 : a.ly - 5.5
      const bottom = a.baseline === 'hanging' ? a.ly + 11 : a.baseline === 'auto' ? a.ly + 2.75 : a.ly + 5.5
      expect(top, `${a.text} 上面被切了`).toBeGreaterThanOrEqual(-s.padY)
      expect(bottom, `${a.text} 下面被切了`).toBeLessThanOrEqual(s.size + s.padY)
    }
  })

  it('留边只多不少：标签越长 padX 越大，且宽高跟着一起长', () => {
    const short = buildRadarShape(dims, { size: 220 })
    const long = buildRadarShape(
      dims.map((d, i) => (i === 4 ? { ...d, label: '很长的维度名字' } : d)),
      { size: 220 }
    )
    expect(long.padX).toBeGreaterThan(short.padX)
    // 只放大 viewBox 而 svg 仍钉在 size×size，preserveAspectRatio 会把整张图
    // 等比缩小、连字号一起缩水。宽高必须同源。
    expect(long.width).toBe(long.size + long.padX * 2)
    expect(long.height).toBe(long.size + long.padY * 2)
    expect(short.viewBox).toBe(`${-short.padX} ${-short.padY} ${short.width} ${short.height}`)
  })

  it('每个轴都带上了要显示的那行字（组件不再自己拼分数）', () => {
    const s = buildRadarShape(dims)
    expect(s.axes.map(a => a.text)).toEqual(['甲 5', '乙 3', '丙 1', '丁 4', '戊 2'])
    const unknown = buildRadarShape([{ key: 'a', label: '甲', score: 3, known: false }])
    expect(unknown.axes[0].text).toBe('甲 —')
  })
})

// ── 指标卡 ──────────────────────────────────────────────

describe('六宫格指标卡', () => {
  const store = makeStore()
  const cardsFor = (name) => {
    const s = store.students.find(x => x.name === name)
    const ctx = buildRiskContextIndex(store).get(s.id)
    return buildProfileMetrics(s, store, { profile: buildStudentProfile(s, store), ctx })
  }

  it('六张卡，顺序固定', () => {
    expect(cardsFor('张伟').map(c => c.key))
      .toEqual(['academic', 'attendance', 'talk', 'psych', 'honor', 'discipline'])
  })

  it('学业卡：分数取加权均分（一位小数），副行是 GPA', () => {
    const card = cardsFor('张伟').find(c => c.key === 'academic')
    expect(card.value).toBe('78.5')
    expect(card.unit).toBe('分')
    expect(card.note).toMatch(/^GPA /)
  })

  it('考勤卡：数值是出勤率，副行写本月缺勤几次', () => {
    const card = cardsFor('丁一').find(c => c.key === 'attendance')
    expect(card.unit).toBe('%')
    expect(card.note).toContain('本月缺勤')
  })

  it('谈话卡：次数 + 最近一次日期', () => {
    const card = cardsFor('张伟').find(c => c.key === 'talk')
    expect(card.value).toBe('1')
    expect(card.note).toContain('最近')
    const none = cardsFor('王芳').find(c => c.key === 'talk')
    expect(none.value).toBe('0')
    expect(none.note).toContain('尚无')
  })

  it('心理卡：显示等级标签（两套 schema 都认），没摸排就直说', () => {
    expect(cardsFor('张伟').find(c => c.key === 'psych').value).toContain('危机')
    expect(cardsFor('王芳').find(c => c.key === 'psych').value).toContain('高危')
    expect(cardsFor('丁一').find(c => c.key === 'psych').value).toBe('未摸排')
  })

  it('纪律卡：写着生效中的处分级别，而不是条数', () => {
    const card = cardsFor('李四').find(c => c.key === 'discipline')
    expect(card.value).toBe('警告')
    expect(card.note).toContain('生效中 1 条')
    expect(cardsFor('丁一').find(c => c.key === 'discipline').value).toBe('无')
  })

  it('⚠️ 卡片的色档取自雷达上同一个分数 —— 两处不许各判一次', () => {
    for (const name of ['张伟', '丁一', '李四', '王芳']) {
      const s = store.students.find(x => x.name === name)
      const ctx = buildRiskContextIndex(store).get(s.id)
      const radar = buildRiskRadar(s, store, ctx)
      const cards = buildProfileMetrics(s, store, { profile: buildStudentProfile(s, store), ctx, radar })
      for (const key of ['academic', 'attendance', 'psych', 'discipline']) {
        const d = radar.dimensions.find(x => x.key === key)
        expect(cards.find(c => c.key === key).tone, `${name} · ${key}`).toBe(riskTone(d.score, d.known))
      }
    }
  })

  it('没有 profile 时返回空数组（调用方渲染层别猜）', () => {
    expect(buildProfileMetrics(student(), storeOf())).toEqual([])
    expect(buildProfileMetrics(null, storeOf())).toEqual([])
  })

  it('空库上的学生也能出六张卡（都是"—"和"未登记"，不是崩）', () => {
    const cards = buildProfileMetrics(student(), storeOf({ students: [student()] }),
      { profile: buildStudentProfile(student(), storeOf({ students: [student()] })) })
    expect(cards).toHaveLength(6)
    for (const c of cards) expect(c.value).toBeTruthy()
  })

  // ⚠ 「—— 分」「—— %」：值是占位破折号时还挂着单位，看着像渲染坏了。
  // 单位只有挂在真数字后面才算信息。
  it('⚠️ 没数据时不挂单位：值是"—"，不是"—— 分"', () => {
    const s = student()
    const store = storeOf({ students: [s] })
    const cards = buildProfileMetrics(s, store, { profile: buildStudentProfile(s, store) })
    const byKey = Object.fromEntries(cards.map(c => [c.key, c]))
    expect(byKey.academic.value).toBe('—')
    expect(byKey.academic.unit).toBe('')
    expect(byKey.attendance.value).toBe('—')
    expect(byKey.attendance.unit).toBe('')
    // 有数的照旧带单位
    const withScore = storeOf({ students: [s], scores: [rec({ id: 'g1', subject: '高数', score: 78.5, fullScore: 100, credit: 4 })] })
    const c2 = Object.fromEntries(
      buildProfileMetrics(s, withScore, { profile: buildStudentProfile(s, withScore) }).map(c => [c.key, c])
    )
    expect(c2.academic.unit).toBe('分')
    expect(c2.academic.value).toBe('78.5')
  })
})

describe('riskTone', () => {
  it('4~5 风险、2~3 留意、1 平稳、无依据另算', () => {
    expect(riskTone(5)).toBe('risk')
    expect(riskTone(4)).toBe('risk')
    expect(riskTone(3)).toBe('watch')
    expect(riskTone(2)).toBe('watch')
    expect(riskTone(1)).toBe('ok')
    expect(riskTone(1, false)).toBe('none')
    expect(riskTone(null)).toBe('none')
  })
})
