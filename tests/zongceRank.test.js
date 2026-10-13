import { describe, it, expect } from 'vitest'
import { buildZongceIndex, zongceRecsOf, buildNameIndex, recsOf, buildScoreIndex, scoreRecsOf } from '../src/renderer/src/utils/scoreIndex.js'
import { buildZongceRankMap, rankOf, rankByScan, groupKeyOf } from '../src/renderer/src/utils/zongceRank.js'

/**
 * 综测索引与名次表。
 *
 * 这两处改动都是"只为了快"的重构，而它们算出来的数是**排名**：错一位不会有
 * 任何报错，只会让某个人在档案里显示成第 7 名而不是第 3 名，而看到的人会当真。
 * 所以除了索引自身的行为，这里每组用例都拿**老的写法**逐条对拍：
 *   · zongceRecsOf / buildZongceIndex 对 `filter` + `find`
 *   · buildZongceRankMap + rankOf 对 rankByScan（原来的"逐人全表扫"）
 *
 * 对拍用的是**干净的**数据（每个人都有姓名），因为新旧实现在一种输入上**故意**
 * 不同：姓名为空的数据。差异单独一组用例钉住，见文末「无名数据」。
 */

const TERM_A = '2024-2025学年第一学期'
const TERM_B = '2024-2025学年第二学期'

/** 干净学生表：每个人都有姓名，含两个边界——没填专业、没填班级 */
const STUDENTS = [
  { name: '张伟', class: '计算机1班', major: '计算机' },
  { name: '李娜', class: '计算机1班', major: '计算机' },
  { name: '王强', class: '计算机1班', major: '计算机' },
  { name: '赵敏', class: '计算机2班', major: '计算机' },
  { name: '孙磊', class: '计算机2班', major: '软件工程' },
  { name: '周涛', class: '计算机2班', major: '' }, // 没填专业：专业榜里不该出现
  { name: '吴静', class: '', major: '计算机' } // 没填班级：只在班级榜的"空班组"里
]

const ZONGCE = [
  { studentName: '张伟', term: TERM_A, total: '88', grade: '良好' },
  { studentName: '李娜', term: TERM_A, total: '92', grade: '优秀' },
  { studentName: '王强', term: TERM_A, total: '88', grade: '良好' }, // 与张伟同分
  { studentName: '赵敏', term: TERM_A, total: '75', grade: '合格' },
  { studentName: '孙磊', term: TERM_A, total: '81', grade: '良好' },
  { studentName: '张伟', term: TERM_B, total: '90', grade: '优秀' },
  { studentName: '李娜', term: TERM_B, total: '63', grade: '合格' },
  { studentName: '吴静', term: TERM_A, total: '70', grade: '合格' }
]

describe('buildNameIndex / recsOf：通用索引与线性查找等价', () => {
  it('按姓名分组，组内保持原表顺序', () => {
    const idx = buildNameIndex(ZONGCE)
    expect(recsOf(idx, '张伟').map(z => z.term)).toEqual([TERM_A, TERM_B])
    expect(recsOf(idx, '查无此人')).toEqual([])
  })

  it('可以换字段名建索引（默认是 studentName）', () => {
    const idx = buildNameIndex([{ who: '甲' }, { who: '乙' }], 'who')
    expect(recsOf(idx, '甲')).toHaveLength(1)
  })

  it('buildScoreIndex 就是 key 为 studentName 的通用索引', () => {
    expect(buildScoreIndex(ZONGCE).get('李娜')).toEqual(buildNameIndex(ZONGCE).get('李娜'))
  })
})

describe('zongceRecsOf：与原来的 filter / find 逐条一致', () => {
  const idx = buildZongceIndex(ZONGCE)

  it('不传学期 → 这个人的全部记录', () => {
    for (const s of STUDENTS) {
      expect(zongceRecsOf(idx, s.name)).toEqual(ZONGCE.filter(z => z.studentName === s.name))
    }
  })

  it('传学期 → 精确相等（不是子串匹配），且取的是表中第一条', () => {
    for (const s of STUDENTS) {
      for (const term of [TERM_A, TERM_B, '2023-2024学年第一学期']) {
        const want = ZONGCE.filter(z => z.studentName === s.name && z.term === term)
        expect(zongceRecsOf(idx, s.name, term)).toEqual(want)
        // 原写法是 find(...)：取第一条
        const first = ZONGCE.find(z => z.studentName === s.name && z.term === term) || null
        expect(zongceRecsOf(idx, s.name, term)[0] || null).toEqual(first)
      }
    }
  })

  it('学业成绩那边仍是子串匹配（两个口径不能顺手统一）', () => {
    const scoreIdx = buildScoreIndex([
      { studentName: '甲', examName: '2024-2025学年第一学期期末考试' },
      { studentName: '甲', examName: '2023-2024学年第二学期期末考试' }
    ])
    expect(scoreRecsOf(scoreIdx, '甲', '第一学期')).toHaveLength(1)
    expect(scoreRecsOf(scoreIdx, '甲', '2024-2025学年第一学期期末考试')).toHaveLength(1)
    expect(scoreRecsOf(scoreIdx, '甲', '')).toHaveLength(2)
  })
})

describe('buildZongceRankMap + rankOf：与逐人全表扫的老写法逐条对拍', () => {
  const idx = buildZongceIndex(ZONGCE)
  const map = buildZongceRankMap(STUDENTS, ZONGCE, idx)

  it('每个学生 × 每个学期 × 两个分组，新旧结果完全一致', () => {
    const terms = [TERM_A, TERM_B, '', null]
    for (const s of STUDENTS) {
      for (const term of terms) {
        for (const scope of ['class', 'major']) {
          const old = rankByScan(STUDENTS, ZONGCE, s, term, scope)
          expect(rankOf(map, s, term, scope), `${s.name}/${term}/${scope}`).toBe(old)
        }
      }
    }
  })

  /**
   * 审计 M4（与 studentRank.test.js 同一条改动）：同分原先不并列。
   *
   * 旧断言是「李娜 1、张伟 2、王强 3」，并特意写了"免得以后谁顺手改成并列"。
   * 现在改成并列：张伟与王强同为 88 → **都是第 2 名**，下一位才是第 4 名。
   * 理由写在 utils/rankAssign.js 的文件头：同分不同名次会印出"分数一样、
   * 名次不同"的自相矛盾结果，而且名次会随学生表的导入顺序变化。
   */
  it('同分并列同名次，并列之后跳号（张伟/王强同为 88 → 都是第 2 名）', () => {
    expect(rankOf(map, { name: '李娜', class: '计算机1班' }, TERM_A, 'class')).toBe(1)
    expect(rankOf(map, { name: '张伟', class: '计算机1班' }, TERM_A, 'class')).toBe(2)
    expect(rankOf(map, { name: '王强', class: '计算机1班' }, TERM_A, 'class')).toBe(2)
    // 老写法（逐人全表扫）必须一致
    expect(rankByScan(STUDENTS, ZONGCE, { name: '王强', class: '计算机1班' }, TERM_A, 'class')).toBe(2)
  })

  it('总分读不出来的记录不进名次表（不是 0 分、也不占名次）', () => {
    const students = [
      { name: '甲', class: 'A', major: 'M' },
      { name: '乙', class: 'A', major: 'M' }
    ]
    const zongce = [
      { studentName: '甲', term: 'T', total: '' },
      { studentName: '乙', term: 'T', total: '60' }
    ]
    const m = buildZongceRankMap(students, zongce, buildZongceIndex(zongce))
    // 甲"没有数据" → 没有名次（原先会被当成 0 分排在乙后面，拿第 2 名）
    expect(rankOf(m, students[0], 'T', 'class')).toBe(null)
    expect(rankOf(m, students[1], 'T', 'class')).toBe(1)
    expect(rankByScan(students, zongce, students[0], 'T', 'class')).toBe(null)
  })

  it('班级榜只算同班；专业榜只算同专业', () => {
    // 赵敏：计算机2班里只有孙磊(81)比她(75)高 → 班内第 2
    expect(rankOf(map, { name: '赵敏', class: '计算机2班', major: '计算机' }, TERM_A, 'class')).toBe(2)
    // 同一个赵敏的专业榜要把计算机1班的人也算进来（李娜 92、张伟/王强 88），落到第 4
    expect(rankOf(map, { name: '赵敏', class: '计算机2班', major: '计算机' }, TERM_A, 'major')).toBe(4)
    // 专业榜里孙磊(软件工程) 与计算机专业的人不在同一组 → 自成一组第 1
    expect(rankOf(map, { name: '孙磊', class: '计算机2班', major: '软件工程' }, TERM_A, 'major')).toBe(1)
  })

  it('没填专业 → 专业榜里没有名次（老写法里那些人也互相匹配不上）', () => {
    const stu = { name: '周涛', class: '计算机2班', major: '' }
    expect(rankOf(map, stu, TERM_A, 'major')).toBe(null)
    expect(rankByScan(STUDENTS, ZONGCE, stu, TERM_A, 'major')).toBe(null)
  })

  it('没填班级 → 班级榜里自成一组，不外溢到别的班', () => {
    const stu = { name: '吴静', class: '', major: '计算机' }
    expect(rankOf(map, stu, TERM_A, 'class')).toBe(rankByScan(STUDENTS, ZONGCE, stu, TERM_A, 'class'))
    expect(rankOf(map, stu, TERM_A, 'class')).toBe(1)
  })

  it('这个人这学期没有综测记录 → null（不是 0，也不是最后一名）', () => {
    expect(rankOf(map, { name: '周涛', class: '计算机2班', major: '计算机' }, TERM_A, 'class')).toBe(null)
  })

  it('学期为空 → null（老写法第一步就返回 null）', () => {
    const stu = { name: '张伟', class: '计算机1班' }
    expect(rankOf(map, stu, '', 'class')).toBe(null)
    expect(rankOf(map, stu, null, 'class')).toBe(null)
    expect(rankOf(map, stu, undefined, 'class')).toBe(null)
  })

  it('学生为空 → null，不抛', () => {
    expect(rankOf(map, null, TERM_A, 'class')).toBe(null)
    expect(rankOf(map, { name: '查无此人', class: '查无此班' }, TERM_A, 'class')).toBe(null)
  })

  it('没有学生 / 没有综测 → 空表，查谁都返回 null', () => {
    expect(rankOf(buildZongceRankMap([], ZONGCE, buildZongceIndex(ZONGCE)), { name: '张伟' }, TERM_A, 'class')).toBe(null)
    expect(rankOf(buildZongceRankMap(STUDENTS, [], buildZongceIndex([])), { name: '张伟' }, TERM_A, 'class')).toBe(null)
  })

  it('条目不重不漏：表里的项 == "能查到名次的人次"', () => {
    // 不测时间（会飘），测**结果规模一致**：写错循环（少乘一个学期、分组漏人）
    // 就会少项。同一分组会被多个人各遍历一次，所以按 key 去重后比。
    const expected = new Set()
    for (const s of STUDENTS) {
      for (const term of [TERM_A, TERM_B]) {
        for (const scope of ['class', 'major']) {
          if (rankByScan(STUDENTS, ZONGCE, s, term, scope) == null) continue
          expected.add(`${scope}|${term}|${groupKeyOf(s, scope)}|${s.name}`)
        }
      }
    }
    expect([...map.keys()].sort()).toEqual([...expected].sort())
  })
})

describe('groupKeyOf', () => {
  it('class / major 两个口径', () => {
    expect(groupKeyOf({ class: 'A', major: 'M' }, 'class')).toBe('A')
    expect(groupKeyOf({ class: 'A', major: 'M' }, 'major')).toBe('M')
    expect(groupKeyOf(null, 'class')).toBeUndefined()
  })
})

/**
 * 无名数据 —— 新旧实现唯一**故意**不同的地方。
 *
 * 索引跳过 `studentName` 为空的记录。老写法里，一条无名综测记录的
 * `z.studentName === ''` 会匹配上一个姓名为空串的"学生"，于是一个叫 ""的人
 * 拿着 100 分挤进名次榜，把同组所有人往后推一名。
 *
 * 保留这个差异是取舍，不是疏忽：没写姓名的综测记录不该占别人的名次，
 * 没写姓名的"学生"也不该出现在榜上。实际路径里姓名来自导入模板的必填列，
 * 有姓名的人新旧逐条一致（上面已对拍）——但这毕竟是可观测的行为变化，
 * 所以写在明面上：谁把索引改成"也收空名"，或者谁让空名数据变成常态，
 * 这里会先红。
 */
describe('无名数据：新写法忽略，老写法会算进去（已知且有意为之的差异）', () => {
  const DIRTY_STUDENTS = [...STUDENTS, { name: '', class: '计算机2班', major: '计算机' }]
  const DIRTY_ZONGCE = [...ZONGCE, { studentName: '', term: TERM_A, total: '100', grade: '优秀' }]
  const idx = buildZongceIndex(DIRTY_ZONGCE)
  const map = buildZongceRankMap(DIRTY_STUDENTS, DIRTY_ZONGCE, idx)
  const nameless = { name: '', class: '计算机2班', major: '计算机' }

  it('索引里没有空名这一档', () => {
    expect(idx.has('')).toBe(false)
    expect(zongceRecsOf(idx, '')).toEqual([])
  })

  it('无名记录不再占名次：老写法里它总分为 100，会把同组的人挤后一名', () => {
    const zhaomin = { name: '赵敏', class: '计算机2班', major: '计算机' }
    expect(rankByScan(DIRTY_STUDENTS, DIRTY_ZONGCE, zhaomin, TERM_A, 'class')).toBe(3)
    expect(rankOf(map, zhaomin, TERM_A, 'class')).toBe(2)
  })

  it('空名"学生"自己查不到名次（老写法能查到，还是第 1）', () => {
    expect(rankOf(map, nameless, TERM_A, 'class')).toBe(null)
    expect(rankByScan(DIRTY_STUDENTS, DIRTY_ZONGCE, nameless, TERM_A, 'class')).toBe(1)
  })
})
