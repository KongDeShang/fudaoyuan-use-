import { describe, it, expect } from 'vitest'
import { buildScoreIndex, buildZongceIndex } from '../src/renderer/src/utils/scoreIndex.js'
import {
  scoreAvgOf, zongceAvgOf, buildValueMap, buildRankMap, rankOf, rankTextOf, rankByScan
} from '../src/renderer/src/utils/studentRank.js'

/**
 * 学业 / 综测的**总排名表**。
 *
 * 这是从 StudentProfileDrawer.vue 里搬出来的那四个 computed —— 搬家的理由
 * 一半是性能（原来每个排名都对全组同学各跑一次统计），一半是**它终于能被测**：
 * 名次错一位不会报错、不会有异常，只会让某个学生在档案里显示成第 7 名而不是
 * 第 3 名，而看到的人会当真。
 *
 * 所以每组用例都拿 `rankByScan`（保留的原写法：按需筛名单 + 对每个人现算）
 * 与新表逐条对拍。
 */

/** 干净学生表：都有姓名，含两个边界 —— 没填专业、没填班级 */
const STUDENTS = [
  { name: '张伟', class: '计算机1班', major: '计算机' },
  { name: '李娜', class: '计算机1班', major: '计算机' },
  { name: '王强', class: '计算机1班', major: '计算机' },
  { name: '赵敏', class: '计算机2班', major: '计算机' },
  { name: '孙磊', class: '计算机2班', major: '软件工程' },
  { name: '周涛', class: '计算机2班', major: '' }, // 没填专业：专业榜里不该出现
  { name: '吴静', class: '', major: '计算机' } // 没填班级：只在班级榜的"空班组"里
]

const TERM_A = '2024-2025学年第一学期'
const TERM_B = '2024-2025学年第二学期'

/**
 * 学业成绩：学分加权平均分。
 *   · 张伟 两门课（高数 80×2学分 + 英语 90×1学分）→ 83.33…，不是简单的 85
 *   · 李娜 同一门课两条（60 → 90）→ 只算**最新**那条 90
 *   · 王强 88，与下面的张伟综测同分无关，这里只用来说班级序
 *   · 周涛 一条记录都没有 → 没有名次
 */
const SCORES = [
  { studentName: '张伟', subject: '高数', score: 80, credit: 2, date: '2024-06-01' },
  { studentName: '张伟', subject: '英语', score: 90, credit: 1, date: '2024-06-02' },
  { studentName: '李娜', subject: '高数', score: 60, credit: 1, date: '2024-01-10', examType: '首考' },
  { studentName: '李娜', subject: '高数', score: 90, credit: 1, date: '2024-06-10', examType: '补考' },
  { studentName: '王强', subject: '高数', score: 88, credit: 1, date: '2024-06-01' },
  { studentName: '赵敏', subject: '高数', score: 75, credit: 1, date: '2024-06-01' },
  { studentName: '孙磊', subject: '高数', score: 81, credit: 1, date: '2024-06-01' },
  { studentName: '吴静', subject: '高数', score: 70, credit: 1, date: '2024-06-01' }
]

/**
 * 综测：这里算的是**历年平均总分**（两个学期各一条 → 取平均），
 * 与 zongceRank.js 的"某学期名次"是两个口径。
 *   · 张伟 88 + 90 → 89；李娜只有 92 → 92（所以综测总榜里李娜在张伟前面，
 *     而第一学期那张表里是两个人同分那套顺序）
 */
const ZONGCE = [
  { studentName: '张伟', term: TERM_A, total: '88' },
  { studentName: '张伟', term: TERM_B, total: '90' },
  { studentName: '李娜', term: TERM_A, total: '92' },
  { studentName: '王强', term: TERM_A, total: '88' },
  { studentName: '赵敏', term: TERM_A, total: '75' },
  { studentName: '孙磊', term: TERM_A, total: '81' },
  { studentName: '吴静', term: TERM_A, total: '70' }
]

const scoreIdx = buildScoreIndex(SCORES)
const zongceIdx = buildZongceIndex(ZONGCE)

/** 老写法里的取值函数：`weightedAvgOf` / `zongceAvgOf` 的等价闭包 */
const VALUE_OF = {
  score: (name) => scoreAvgOf(scoreIdx, name),
  zongce: (name) => zongceAvgOf(zongceIdx, name)
}

describe('scoreAvgOf：加权平均分', () => {
  it('单科就是那个分数', () => {
    expect(scoreAvgOf(scoreIdx, '王强')).toBe(88)
  })

  it('多科按**学分**加权，不是算术平均', () => {
    // (80×2 + 90×1) / 3 = 83.33…
    expect(scoreAvgOf(scoreIdx, '张伟')).toBeCloseTo(83.333, 3)
  })

  it('同一科有多条（首考/补考）只算最新那条', () => {
    expect(scoreAvgOf(scoreIdx, '李娜')).toBe(90) // 不是 (60+90)/2 = 75
  })

  it('没有成绩 → null（不是 0，0 分会被排到最后一名）', () => {
    expect(scoreAvgOf(scoreIdx, '周涛')).toBe(null)
    expect(scoreAvgOf(scoreIdx, '查无此人')).toBe(null)
  })
})

describe('zongceAvgOf：历年平均总分', () => {
  it('多个学期取平均', () => {
    expect(zongceAvgOf(zongceIdx, '张伟')).toBe(89)
  })

  it('只有一学期就是那个数', () => {
    expect(zongceAvgOf(zongceIdx, '李娜')).toBe(92)
  })

  it('没有综测记录 → null', () => {
    expect(zongceAvgOf(zongceIdx, '周涛')).toBe(null)
  })

  /**
   * 审计 M5：读不出来的总分原先**当作 0 分**参与平均。
   *
   * 这条用例原先的名字是「总分读不出来的算 0（与原写法 parseFloat(...) || 0 一致）」——
   * 它忠实记录了当时的行为，但那个行为是错的：0 分在综测里是一个**真实且很差**的
   * 分数，把"没有数据"显示成"考了 0 分"会把学生排到最后一名（方向正好相反）。
   * 而且同一份代码里 `scoreAvgOf` 对"没有成绩"返回的是 null —— 两处口径不一致。
   * 现在改成：读不出来的不参与平均，一条可用的都没有才返回 null。
   */
  it('总分读不出来的**不参与平均**，也不当作 0 分', () => {
    const idx = buildZongceIndex([
      { studentName: '甲', term: TERM_A, total: '' },
      { studentName: '甲', term: TERM_B, total: '80' }
    ])
    // 不是 (0 + 80) / 2 = 40 —— 那条空记录不该拉低这个学生的总评
    expect(zongceAvgOf(idx, '甲')).toBe(80)
  })

  it('一条可用总分都没有 → null（与 scoreAvgOf 同口径，而不是 0）', () => {
    const idx = buildZongceIndex([
      { studentName: '乙', term: TERM_A, total: '' },
      { studentName: '乙', term: TERM_B, total: '待定' }
    ])
    expect(zongceAvgOf(idx, '乙')).toBe(null)
  })

  it('**真填了 0 分**仍然算 0 分（那是真的差，不是"没有数据"）', () => {
    const idx = buildZongceIndex([
      { studentName: '丙', term: TERM_A, total: 0 },
      { studentName: '丙', term: TERM_B, total: '0' }
    ])
    expect(zongceAvgOf(idx, '丙')).toBe(0)
  })
})

describe('buildValueMap：姓名 → 总取值', () => {
  it('每个学生一项；没有记录的值为 null', () => {
    const values = buildValueMap(STUDENTS, scoreIdx, 'score')
    expect(values.get('王强')).toBe(88)
    expect(values.get('周涛')).toBe(null)
    expect(values.size).toBe(7)
  })

  it('同名同学取靠前的那个（老写法是 findIndex，同样是第一个）', () => {
    const dup = [{ name: '甲', class: 'A' }, { name: '甲', class: 'B' }]
    const idx = buildScoreIndex([{ studentName: '甲', subject: '高数', score: 70 }])
    const values = buildValueMap(dup, idx, 'score')
    expect(values.size).toBe(1)
    expect(values.get('甲')).toBe(70)
  })

  it('没姓名的"学生"不进表（姓名为空不是一个人）', () => {
    const values = buildValueMap([{ name: '', class: 'A' }], scoreIdx, 'score')
    expect(values.size).toBe(0)
  })
})

describe('buildRankMap + rankOf：与逐人等组现算的老写法逐条对拍', () => {
  it('每个学生 × 两个口径 × 两个分组，新旧结果完全一致', () => {
    for (const domain of ['score', 'zongce']) {
      const map = buildRankMap(STUDENTS, buildValueMap(STUDENTS, domain === 'score' ? scoreIdx : zongceIdx, domain), domain)
      for (const s of STUDENTS) {
        for (const scope of ['class', 'major']) {
          const old = rankByScan(STUDENTS, VALUE_OF[domain], s, scope)
          expect(rankOf(map, s, scope, domain), `${domain}/${s.name}/${scope}`).toBe(old)
        }
      }
    }
  })

  it('班级榜只算同班；专业榜只算同专业（老写法就是这么筛的）', () => {
    const map = buildRankMap(STUDENTS, buildValueMap(STUDENTS, scoreIdx, 'score'))
    // 学业分：李娜 90 > 张伟 83.33 > 王强 88？ —— 88 > 83.33，所以班内是
    // 李娜 1、王强 2、张伟 3
    const inClass = (name) => rankOf(map, STUDENTS.find(s => s.name === name), 'class')
    expect(inClass('李娜')).toBe(1)
    expect(inClass('王强')).toBe(2)
    expect(inClass('张伟')).toBe(3)
    // 赵敏(75) 在计算机2班里 → 孙磊(81) 比她高 → 班内第 2
    expect(inClass('赵敏')).toBe(2)
    // 同一个赵敏的专业榜要把计算机1班的人也算进来 → 第 4
    // （李娜90 王强88 张伟83.33 之后；孙磊是软件工程，另成一组，不在这个榜上）
    expect(rankOf(map, STUDENTS.find(s => s.name === '赵敏'), 'major')).toBe(4)
    // 孙磊的专业榜自成一组 → 第 1
    expect(rankOf(map, STUDENTS.find(s => s.name === '孙磊'), 'major')).toBe(1)
  })

  /**
   * 审计 M4：同分原先**不并列**，名次取决于 `store.students` 的表内顺序。
   *
   * 这条用例原先写的是「同分不并列：谁在 store.students 里靠前，谁的名次数字小」，
   * 并特意钉住"稳定排序、不改成并列"。改掉的直接理由是那个口径会印出自相矛盾的
   * 结果：两个学生**平均分一模一样**，档案页却一个第 1 名、一个第 2 名；
   * 而换个顺序重新导入一次学生表，这两个人的名次还会对调 ——
   * 名次是最不该悄悄变的东西。
   *
   * 现在按学校成绩排名的通行做法：**同分并列同名次、并列之后跳号**（1、1、3）。
   */
  it('同分并列同名次，并列之后跳号（1、1、3）—— 与表内顺序无关', () => {
    const stu = [
      { name: '甲', class: 'A', major: 'M' },
      { name: '乙', class: 'A', major: 'M' },
      { name: '丙', class: 'A', major: 'M' }
    ]
    const scores = [
      { studentName: '甲', subject: '高数', score: 80 },
      { studentName: '乙', subject: '高数', score: 80 },
      { studentName: '丙', subject: '高数', score: 70 }
    ]
    const idx = buildScoreIndex(scores)
    const map = buildRankMap(stu, buildValueMap(stu, idx, 'score'))
    // 甲乙同分 → 都是第 1 名；丙第 3 名（跳号，能直接读出"前面有两个人"）
    expect(rankOf(map, stu[0], 'class')).toBe(1)
    expect(rankOf(map, stu[1], 'class')).toBe(1)
    expect(rankOf(map, stu[2], 'class')).toBe(3)
    // 逐人等组现算的老写法必须给出同一个答案（两边同一个分配器）
    expect(rankByScan(stu, (n) => scoreAvgOf(idx, n), stu[1], 'class')).toBe(1)

    // 把表内顺序对调 —— 两个人拿到的名次**不变**（原先会变成 2 和 1）
    const flipped = [stu[1], stu[0], stu[2]]
    const map2 = buildRankMap(flipped, buildValueMap(flipped, idx, 'score'))
    expect(rankOf(map2, stu[0], 'class')).toBe(1)
    expect(rankOf(map2, stu[1], 'class')).toBe(1)
  })

  it('没填专业 → 专业榜里没有名次（老写法里那些人也互相匹配不上）', () => {
    const map = buildRankMap(STUDENTS, buildValueMap(STUDENTS, scoreIdx, 'score'))
    const zhou = STUDENTS.find(s => s.name === '周涛')
    expect(rankOf(map, zhou, 'major')).toBe(null)
    expect(rankByScan(STUDENTS, VALUE_OF.score, zhou, 'major')).toBe(null)
  })

  it('没填班级 → 班级榜里自成一组，不外溢到别的班', () => {
    const map = buildRankMap(STUDENTS, buildValueMap(STUDENTS, scoreIdx, 'score'))
    const wu = STUDENTS.find(s => s.name === '吴静')
    expect(rankOf(map, wu, 'class')).toBe(1)
  })

  it('一条记录都没有 → null（不是最后一名）', () => {
    const map = buildRankMap(STUDENTS, buildValueMap(STUDENTS, scoreIdx, 'score'))
    expect(rankOf(map, STUDENTS.find(s => s.name === '周涛'), 'class')).toBe(null)
  })

  it('两张表可以放进同一个 Map：域前缀让它们互不覆盖', () => {
    const shared = buildRankMap(STUDENTS, buildValueMap(STUDENTS, scoreIdx, 'score'), 'score')
    for (const [k, v] of buildRankMap(STUDENTS, buildValueMap(STUDENTS, zongceIdx, 'zongce'), 'zongce')) {
      shared.set(k, v)
    }
    const li = STUDENTS.find(s => s.name === '李娜')
    expect(rankOf(shared, li, 'class', 'score')).toBe(1)
    expect(rankOf(shared, li, 'class', 'zongce')).toBe(1)
    // 张伟：学业第 3、综测第 2（89 < 李娜 92，但 > 其他人）
    const zhang = STUDENTS.find(s => s.name === '张伟')
    expect(rankOf(shared, zhang, 'class', 'score')).toBe(3)
    expect(rankOf(shared, zhang, 'class', 'zongce')).toBe(2)
  })

  it('学生为空 / 空表 → 查谁都 null，不抛', () => {
    const map = buildRankMap(STUDENTS, buildValueMap(STUDENTS, scoreIdx, 'score'))
    expect(rankOf(map, null, 'class')).toBe(null)
    expect(rankOf(map, { name: '查无此人', class: '查无此班' }, 'class')).toBe(null)
    expect(rankOf(buildRankMap([], new Map()), { name: '张伟', class: '计算机1班' }, 'class')).toBe(null)
  })

  it('条目不重不漏：表里的项 == 老写法能查到名次的人次', () => {
    const map = buildRankMap(STUDENTS, buildValueMap(STUDENTS, scoreIdx, 'score'))
    const expected = new Set()
    for (const s of STUDENTS) {
      for (const scope of ['class', 'major']) {
        if (rankByScan(STUDENTS, VALUE_OF.score, s, scope) == null) continue
        expected.add(`score|${scope}|${scope === 'major' ? s.major : s.class}|${s.name}`)
      }
    }
    expect([...map.keys()].sort()).toEqual([...expected].sort())
  })
})

describe('rankTextOf', () => {
  it('名次配文案，查不到是 -（不是"第 0 名"）', () => {
    expect(rankTextOf(1)).toBe('第 1 名')
    expect(rankTextOf(12)).toBe('第 12 名')
    expect(rankTextOf(null)).toBe('-')
    expect(rankTextOf(0)).toBe('-')
  })
})

/**
 * 无名数据：这里新旧实现**没有**差异 —— 与 zongceRank.js 不同。
 *
 * 那边的老写法是直接读原始记录（`(zongce||[]).find(z => z.studentName === p.name)`），
 * 于是一条无名综测记录会被算进一个"叫空串的学生"名下。这里的新旧两条路都经过
 * 姓名索引（索引本来就不收空名），所以空名在任何一边都不占名次。钉住它，
 * 免得以后有人把对拍函数改成直读原始记录、把差异引进来。
 */
describe('无名数据：两边都不占名次', () => {
  const DIRTY_STUDENTS = [...STUDENTS, { name: '', class: '计算机2班', major: '计算机' }]
  const DIRTY_SCORES = [...SCORES, { studentName: '', subject: '高数', score: 100 }]
  const idx = buildScoreIndex(DIRTY_SCORES)
  const map = buildRankMap(DIRTY_STUDENTS, buildValueMap(DIRTY_STUDENTS, idx, 'score'))
  const nameless = { name: '', class: '计算机2班', major: '计算机' }

  it('索引不收空名，取值函数也取不到', () => {
    expect(idx.has('')).toBe(false)
    expect(scoreAvgOf(idx, '')).toBe(null)
  })

  it('空名"学生"查不到名次，也不把同组的人挤后一名', () => {
    expect(rankOf(map, nameless, 'class')).toBe(null)
    expect(rankByScan(DIRTY_STUDENTS, (n) => scoreAvgOf(idx, n), nameless, 'class')).toBe(null)
    // 赵敏仍是班内第 2（孙磊 81 > 75），那条 100 分的无名记录没有占位
    expect(rankOf(map, { name: '赵敏', class: '计算机2班', major: '计算机' }, 'class')).toBe(2)
  })
})
