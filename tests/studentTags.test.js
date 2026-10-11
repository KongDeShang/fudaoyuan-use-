import { describe, it, expect } from 'vitest'
import { studentTags, studentHasTag, buildTagIndex, TAG_DEFS } from '../src/renderer/src/utils/studentTags.js'

/**
 * 学生画像标签（评审 0.7）。
 *
 * 这里最要紧的一条：**「获奖」原先读的是 store.scholarship 与 store.competition ——
 * 两个 store 上根本不存在的键**。因为每一步都有 `|| []` 兜底，它不报错、不抛异常，
 * 只是永远数不到科创那两类记录。这种错只能靠一条对着真实集合名写的用例钉住。
 */

const STUDENT = { id: 's1', name: '张伟', class: '计算机2班' }
const storeWith = (over = {}) => ({ students: [STUDENT], ...over })
const keysOf = (store, s = STUDENT) => studentTags(store, s).map(t => t.key)

describe('获奖：要用真实存在的集合', () => {
  it('科创获奖（compAwards）能点亮「获奖」', () => {
    const store = storeWith({ compAwards: [{ id: 'a1', studentName: '张伟', compName: '数学建模' }] })
    expect(keysOf(store)).toContain('honor')
  })

  it('科创成果（compWorks）也能点亮', () => {
    const store = storeWith({ compWorks: [{ id: 'w1', studentName: '张伟' }] })
    expect(keysOf(store)).toContain('honor')
  })

  it('荣誉记录照旧能点亮', () => {
    const store = storeWith({ honor: [{ id: 'h1', studentName: '张伟' }] })
    expect(keysOf(store)).toContain('honor')
  })

  it('是别人的获奖记录不算在张伟头上', () => {
    const store = storeWith({ compAwards: [{ id: 'a1', studentName: '李四' }] })
    expect(keysOf(store)).not.toContain('honor')
  })

  it('一条获奖记录都没有时不出这个标签（兜底不等于误报）', () => {
    expect(keysOf(storeWith())).not.toContain('honor')
  })
})

describe('其它标签的基本判据', () => {
  it('挂科：每科最新一条成绩不及格', () => {
    const store = storeWith({
      scores: [{ id: 'x1', studentName: '张伟', subject: '高等数学', score: 40, date: '2026-01-10' }]
    })
    expect(studentHasTag(store, STUDENT, 'fail')).toBe(true)
  })

  it('及格就不出挂科（得分率 60% 是线）', () => {
    const store = storeWith({
      scores: [{ id: 'x1', studentName: '张伟', subject: '高等数学', score: 60, date: '2026-01-10' }]
    })
    expect(studentHasTag(store, STUDENT, 'fail')).toBe(false)
  })

  it('补考/重修记录会出「补考/重修」', () => {
    const store = storeWith({
      scores: [{ id: 'x1', studentName: '张伟', subject: '高等数学', score: 80, examName: '补考', date: '2026-02-10' }]
    })
    expect(studentHasTag(store, STUDENT, 'retake')).toBe(true)
  })

  it('心理关注：危机等级或「雨」，重点学生里类别是心理的也算', () => {
    expect(studentHasTag(storeWith({ psych: [{ id: 'p1', studentName: '张伟', riskLevel: '危机' }] }), STUDENT, 'psych')).toBe(true)
    expect(studentHasTag(storeWith({ psych: [{ id: 'p1', studentName: '张伟', mood: '雨' }] }), STUDENT, 'psych')).toBe(true)
    expect(studentHasTag(storeWith({ focus: [{ id: 'f1', studentName: '张伟', level: 'L2', category: '心理' }] }), STUDENT, 'psych')).toBe(true)
    expect(studentHasTag(storeWith({ psych: [{ id: 'p1', studentName: '张伟', riskLevel: '正常' }] }), STUDENT, 'psych')).toBe(false)
  })

  it('处分、班干部、宿舍长各认自己的集合', () => {
    expect(studentHasTag(storeWith({ discipline: [{ id: 'd1', studentName: '张伟' }] }), STUDENT, 'discipline')).toBe(true)
    expect(studentHasTag(storeWith({ org: [{ id: 'o1', studentName: '张伟', position: '班长' }] }), STUDENT, 'cadre')).toBe(true)
    expect(studentHasTag(storeWith({ dorm: [{ id: 'm1', head: '张伟' }] }), STUDENT, 'dormhead')).toBe(true)
  })

  it('待回访：要「需回访 + 未完成 + 回访日期已过」三条同时成立', () => {
    const overdue = { id: 't1', studentName: '张伟', followUp: true, followUpDone: false, followUpDate: '2000-01-01' }
    expect(studentHasTag(storeWith({ talks: [overdue] }), STUDENT, 'followup')).toBe(true)
    expect(studentHasTag(storeWith({ talks: [{ ...overdue, followUpDone: true }] }), STUDENT, 'followup')).toBe(false)
    expect(studentHasTag(storeWith({ talks: [{ ...overdue, followUpDate: '2999-01-01' }] }), STUDENT, 'followup')).toBe(false)
  })
})

describe('形状与健壮性', () => {
  it('只返回 TAG_DEFS 里登记过的标签，且按严重度排序', () => {
    const store = storeWith({
      discipline: [{ id: 'd1', studentName: '张伟' }],
      honor: [{ id: 'h1', studentName: '张伟' }]
    })
    const tags = studentTags(store, STUDENT)
    const known = new Set(TAG_DEFS.map(d => d.key))
    for (const t of tags) expect(known.has(t.key)).toBe(true)
    const sorts = tags.map(t => t.sort)
    expect([...sorts].sort((a, b) => a - b)).toEqual(sorts)
  })

  it('store 或学生缺失时返回空数组，不抛', () => {
    expect(studentTags(null, STUDENT)).toEqual([])
    expect(studentTags(storeWith(), null)).toEqual([])
  })

  it('集合缺失（字段没登记）也不抛 —— 每条判定各自兜底', () => {
    expect(() => studentTags({ students: [STUDENT] }, STUDENT)).not.toThrow()
  })
})

describe('索引与缓存（评审 2.3）：渲染路径上不能再逐卡扫全表', () => {
  it('同一个 revision 内不再扫集合 —— 把集合删了也照样给结果', () => {
    // 这条是"没有重复扫描"的**可判定**证明：命中缓存时那些集合根本不会被读。
    const store = { students: [STUDENT], discipline: [{ id: 'd1', studentName: '张伟' }], dataRevision: 7001 }
    const first = studentTags(store, STUDENT)
    expect(first.map(t => t.key)).toContain('discipline')
    delete store.discipline
    const second = studentTags(store, STUDENT)
    expect(second).toBe(first)
  })

  it('revision 一变立刻重建（改了数据马上反映，不会停在旧值）', () => {
    const store = { students: [STUDENT], discipline: [{ id: 'd1', studentName: '张伟' }], dataRevision: 7002 }
    expect(studentTags(store, STUDENT).map(t => t.key)).toContain('discipline')
    store.discipline = []
    store.dataRevision = 7003   // appStore 的唯一写入漏斗会做这件事
    expect(studentTags(store, STUDENT).map(t => t.key)).not.toContain('discipline')
  })

  it('没有 dataRevision 的普通对象不缓存（两个 store 不会串味）', () => {
    const withDiscipline = { students: [STUDENT], discipline: [{ id: 'd1', studentName: '张伟' }] }
    const without = { students: [STUDENT] }
    expect(studentTags(withDiscipline, STUDENT).map(t => t.key)).toContain('discipline')
    expect(studentTags(without, STUDENT).map(t => t.key)).not.toContain('discipline')
    // 回头再问第一个：结果不能被第二个覆盖掉
    expect(studentTags(withDiscipline, STUDENT).map(t => t.key)).toContain('discipline')
  })

  it('buildTagIndex 只为出现过的名字建条目（学生表里的人没数据就不占位）', () => {
    const idx = buildTagIndex({ students: [STUDENT], discipline: [{ id: 'd1', studentName: '李四' }] })
    expect(idx.has('李四')).toBe(true)
    expect(idx.has('张伟')).toBe(false)
    expect(idx.get('李四').map(t => t.key)).toEqual(['discipline'])
  })

  it('索引结果与逐个学生单独算完全一致（换实现不许换口径）', () => {
    const store = {
      scores: [
        { id: 'x1', studentName: '张伟', subject: '高等数学', score: 40, date: '2026-01-10' },
        { id: 'x2', studentName: '李四', subject: '高等数学', score: 90, date: '2026-01-10' }
      ],
      psych: [{ id: 'p1', student_name: '张伟', riskLevel: '危机' }],
      compAwards: [{ id: 'a1', studentName: '李四' }],
      dorm: [{ id: 'm1', head: '李四' }],
      talks: [{ id: 't1', studentName: '张伟', followUp: true, followUpDone: false, followUpDate: '2000-01-01' }]
    }
    const idx = buildTagIndex(store)
    for (const name of ['张伟', '李四', '王五']) {
      const viaIndex = idx.get(name) || []
      const direct = studentTags({ ...store, dataRevision: undefined }, { name })
      expect(viaIndex.map(t => t.key), name).toEqual(direct.map(t => t.key))
    }
  })
})
