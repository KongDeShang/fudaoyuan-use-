import { describe, it, expect } from 'vitest'
import {
  auditStudentRelations,
  bindStudentIdToRecord,
  backfillStudentIds,
  syncStudentRename,
  detachStudent
} from '../src/renderer/src/utils/studentDataHealth'

function makeStore(overrides = {}) {
  const store = {
    students: [],
    talks: [],
    attendance: [],
    scores: [],
    focus: [],
    ...overrides
  }
  store.markDirty = () => {}
  return store
}

describe('auditStudentRelations', () => {
  it('识别缺ID、无主、同名学生三类问题', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张三' },
        { id: 's2', name: '张三' }, // 同名学生 → 串档风险
        { id: 's3', name: '李四' }
      ],
      // 有正确 id
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      // 只有姓名且命中唯一 → 不算无主，但缺 id
      attendance: [{ id: 'a1', studentName: '李四' }],
      // 姓名对应两个同名学生 → 无主；赵六不存在 → 无主
      scores: [{ id: 'sc1', studentName: '张三' }, { id: 'sc2', studentName: '赵六' }],
      // 空姓名 → 无主
      focus: [{ id: 'f1' }]
    })

    const r = auditStudentRelations(store)
    expect(r.studentCount).toBe(3)
    // 缺 id：attendance 1 + scores 2 + focus 1 = 4（talks 有 id）
    expect(r.missingIdTotal).toBe(4)
    // 无主：scores 里"张三"(对应同名) + "赵六"(无此学生) + focus 空名 = 3
    expect(r.orphanTotal).toBe(3)
    expect(r.collections.talks.missingId).toBe(0)
    expect(r.collections.talks.orphan).toBe(0)
    expect(r.collections.attendance.orphan).toBe(0) // 李四唯一命中
    expect(r.collections.scores.orphan).toBe(2)
    expect(r.collections.focus.orphan).toBe(1)
    expect(r.ambiguousNames).toEqual([{ name: '张三', count: 2 }])
  })

  it('孤儿列表带出集合与 id，可据此清理', () => {
    const store = makeStore({ students: [], scores: [{ id: 'sc1', studentName: '孤儿' }] })
    const r = auditStudentRelations(store)
    expect(r.orphans).toEqual([{ collection: 'scores', name: '孤儿', id: 'sc1' }])
  })

  /**
   * A18 · 体检的范围口径。
   *
   * 宿舍和班会是"内容里提到学生姓名"的记录，不是"挂在学生名下"的记录：
   * 一条 dorm 记录是一间房（成员是一串姓名、还有宿舍长/安全明细），
   * 一条 meeting 记录是一次班会（host 是主持人姓名）—— 两者都没有 studentId，
   * 也不该有。把它们混进 STUDENT_COLLECTIONS，每一个房间、每一次班会都会被
   * 判成"缺 studentId"+"无主"，体检页的数字直接被假阳性淹没，真正该处理的
   * 孤儿反而看不见。
   */
  describe('A18 体检范围：宿舍/班会不按学生关联统计', () => {
    it('宿舍与班会的记录不出现在 collections 和 orphans 里', () => {
      const store = makeStore({
        students: [{ id: 's1', name: '张三' }],
        dorm: [{ id: 'd1', building: '3', room: '412', members: '张三、李四', leader: '张三' }],
        meeting: [{ id: 'm1', host: '张三', topic: '安全教育' }]
      })
      const r = auditStudentRelations(store)

      expect(r.collections.dorm).toBeUndefined()
      expect(r.collections.meeting).toBeUndefined()
      expect(r.orphans).toEqual([])
      expect(r.missingIdTotal).toBe(0)
      expect(r.orphanTotal).toBe(0)
    })

    it('真的孤儿仍然报得出来（没把范围一口气放宽）', () => {
      const store = makeStore({
        students: [{ id: 's1', name: '张三' }],
        dorm: [{ id: 'd1', room: '412', members: '李四' }],
        scores: [{ id: 'sc1', studentName: '赵六' }]
      })
      const r = auditStudentRelations(store)
      expect(r.orphanTotal).toBe(1)
      expect(r.orphans).toEqual([{ collection: 'scores', name: '赵六', id: 'sc1' }])
    })

    it('把有意排除的集合显式回报给调用方', () => {
      const r = auditStudentRelations(makeStore())
      expect(r.mentionOnlyCollections).toEqual(['dorm', 'meeting'])
    })

    it('往届生（alumni）的关联记录不算无主', () => {
      // 学生毕业后从 students 移到 alumni，但他的谈话/成绩记录仍然合法地
      // 指向自己的 studentId。只索引 students 会把这一整批报成无主。
      const store = makeStore({
        students: [{ id: 's2', name: '李四' }],
        alumni: [{ id: 's1', name: '张三' }],
        talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
        scores: [{ id: 'sc1', studentName: '张三' }]
      })
      const r = auditStudentRelations(store)
      expect(r.orphanTotal).toBe(0)
      expect(r.collections.talks.orphan).toBe(0)
      expect(r.collections.scores.orphan).toBe(0)
      // 往届生不计入在校生人数
      expect(r.studentCount).toBe(1)
    })

    it('回填也认得往届生（不会把有效关联当脏数据）', () => {
      const store = makeStore({
        alumni: [{ id: 's1', name: '张三' }],
        talks: [{ id: 't1', studentName: '张三' }]
      })
      const r = backfillStudentIds(store)
      expect(r.fixed).toBe(1)
      expect(store.talks[0].studentId).toBe('s1')
    })
  })
})

describe('backfillStudentIds', () => {
  it('按姓名精确回填，同名跳过，幂等', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张三' },
        { id: 's2', name: '张三' }, // 同名 → 任何一条"张三"记录都不猜
        { id: 's3', name: '李四' }
      ],
      talks: [
        { id: 't1', studentName: '张三' }, // 同名，跳过
        { id: 't2', studentName: '李四' }  // 唯一命中，回填
      ],
      focus: [{ id: 'f1', studentName: '不存在的人' }]
    })

    const r = backfillStudentIds(store)
    expect(r.fixed).toBe(1) // 只有 t2
    expect(store.talks[0].studentId).toBeUndefined() // 张三同名，不猜
    expect(store.talks[1].studentId).toBe('s3')
    expect(store.focus[0].studentId).toBeUndefined() // 找不到人

    // 幂等：再跑一次不新增
    const r2 = backfillStudentIds(store)
    expect(r2.fixed).toBe(0)
  })
})

describe('syncStudentRename', () => {
  it('按 id 同步关联记录姓名，缺 id 用旧姓名兜底', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张大山' }],
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      attendance: [{ id: 'a1', studentName: '张三' }], // 无 id，旧名兜底
      scores: [{ id: 'sc1', studentName: '李四' }]     // 无关，不动
    })
    const n = syncStudentRename(store, { id: 's1', name: '张大山' }, '张三')
    expect(n).toBe(2)
    expect(store.talks[0].studentName).toBe('张大山')
    expect(store.attendance[0].studentName).toBe('张大山')
    expect(store.scores[0].studentName).toBe('李四')
  })

  /**
   * A18 · 只提及姓名的记录也要跟着改名，但它们字段各不相同，
   * 不能走"改 studentName"那一套通用逻辑，得逐个字段处理。
   */
  it('宿舍成员/宿舍长/安全记录里的姓名一起改', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张大山' }],
      dorm: [
        {
          id: 'd1', building: '3', room: '412', members: '李四、张三', leader: '张三',
          safety: [{ studentName: '张三', note: '违规电器' }, { studentName: '李四' }]
        },
        { id: 'd2', building: '3', room: '413', members: '王五' }
      ]
    })
    syncStudentRename(store, { id: 's1', name: '张大山' }, '张三')
    expect(store.dorm[0].members).toBe('李四、张大山')
    expect(store.dorm[0].leader).toBe('张大山')
    expect(store.dorm[0].safety[0].studentName).toBe('张大山')
    expect(store.dorm[1].members).toBe('王五')
  })

  it('主题班会的主持人姓名一起改', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张大山' }],
      meeting: [{ id: 'm1', host: '张三' }, { id: 'm2', host: '李四' }]
    })
    syncStudentRename(store, { id: 's1', name: '张大山' }, '张三')
    expect(store.meeting[0].host).toBe('张大山')
    expect(store.meeting[1].host).toBe('李四')
  })

  it('宿舍成员的逗号分隔写法回写成统一顿号', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张大山' }],
      dorm: [{ id: 'd1', members: '李四,张三' }]
    })
    syncStudentRename(store, { id: 's1', name: '张大山' }, '张三')
    expect(store.dorm[0].members).toBe('李四、张大山')
  })
})

describe('detachStudent', () => {
  it('cascade=false 保留记录但清空指向', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张三' }],
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      attendance: [{ id: 'a1', studentName: '张三' }]
    })
    const { affected, rooms } = detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
    expect(affected).toBe(1)
    expect(rooms).toEqual([])
    expect(store.talks.length).toBe(1)
    expect(store.talks[0].studentId).toBe('')
    // 无 id 的记录不动（attendance）
  })

  /**
   * 两种 id 键写法（camelCase / 下划线）是历史遗留，不同入口录进来的记录用哪
   * 种不确定。摘除时**两个都要清** —— 只清第一个的话，按 idKeys[0] 读是空的
   * （看着已摘除），可记录里那半个 id 还在，哪天又按 idKeys[1] 读回去，它就
   * 认回这个学生了。级联分支用的 pickKey 本来就两个都看，保留分支不许不一样。
   */
  it('cascade=false 时两种 id 键都清掉（下划线那份不许留下）', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张三' }],
      talks: [
        { id: 't1', studentId: 's1', studentName: '张三' },
        { id: 't2', student_id: 's1', studentName: '张三' },
        { id: 't3', studentId: 's1', student_id: 's1', studentName: '张三' }
      ]
    })
    const { affected } = detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
    expect(affected).toBe(3)
    for (const t of store.talks) {
      expect(t.studentId, `${t.id} 的 studentId 没清`).toBe('')
      expect(t.student_id, `${t.id} 的 student_id 没清`).toBe('')
    }
  })

  it('cascade=true 级联删除关联记录', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张三' }],
      talks: [{ id: 't1', studentId: 's1', studentName: '张三' }],
      attendance: [{ id: 'a1', studentId: 's1', studentName: '张三' }],
      scores: [{ id: 'sc1', studentName: '张三' }]
    })
    const { affected } = detachStudent(store, { id: 's1', name: '张三' }, { cascade: true })
    expect(affected).toBe(3)
    expect(store.talks.length).toBe(0)
    expect(store.attendance.length).toBe(0)
    expect(store.scores.length).toBe(0)
  })

  /**
   * 宿舍是"房间"，不是挂在学生名下的记录：房间本身没有 studentId/studentName，
   * 上面两轮过滤对它无效。不清理的话，删掉的学生会一直占着床位，房间卡上
   * 还算着"满员"，并且因为查不到档案被标成「其他辅导员」的学生。
   */
  describe('宿舍成员清理', () => {
    const dormStore = (dorm) => makeStore({ students: [{ id: 's1', name: '张三' }], dorm })

    it('从成员串里摘掉，并返回房间名', () => {
      const store = dormStore([{ id: 'd1', building: '3', room: '412', members: '张三、李四、王五' }])
      const { rooms } = detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
      expect(store.dorm[0].members).toBe('李四、王五')
      expect(rooms).toEqual(['3-412'])
    })

    it('逗号分隔的老数据也认得出来（分隔符与 Dorm 页共用一套）', () => {
      const store = dormStore([{ id: 'd1', building: '3', room: '412', members: '李四, 张三，王五' }])
      detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
      // 回写成统一的顿号格式
      expect(store.dorm[0].members).toBe('李四、王五')
    })

    it('成员清空后房间仍保留（房间不跟着删）', () => {
      const store = dormStore([{ id: 'd1', building: '3', room: '412', members: '张三' }])
      detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
      expect(store.dorm).toHaveLength(1)
      expect(store.dorm[0].members).toBe('')
    })

    it('床号数组跟着对齐（beds 与 members 同下标）', () => {
      const store = dormStore([{
        id: 'd1', building: '3', room: '412',
        members: '李四、张三、王五', beds: ['1号床', '2号床', '3号床']
      }])
      detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
      expect(store.dorm[0].members).toBe('李四、王五')
      expect(store.dorm[0].beds).toEqual(['1号床', '3号床'])
    })

    it('宿舍长与安全记录里指向该生的条目一并处理', () => {
      const store = dormStore([{
        id: 'd1', building: '3', room: '412', members: '张三、李四', leader: '张三',
        safety: [{ studentName: '张三', note: '违规电器' }, { studentName: '李四' }]
      }])
      detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
      expect(store.dorm[0].leader).toBe('')
      expect(store.dorm[0].safety).toHaveLength(1)
      expect(store.dorm[0].safety[0].studentName).toBe('李四')
    })

    it('同名之外的其他学生不受影响，没动过的房间不进 rooms', () => {
      const store = dormStore([
        { id: 'd1', building: '3', room: '412', members: '李四、王五' },
        { id: 'd2', building: '3', room: '413', members: '张三' }
      ])
      const { rooms } = detachStudent(store, { id: 's1', name: '张三' }, { cascade: false })
      expect(store.dorm[0].members).toBe('李四、王五')
      expect(rooms).toEqual(['3-413'])
    })
  })
})

describe('T3-C1 大样本迁移', () => {
  it('300 名学生 / 3000 条记录：0 丢失，全部回填 studentId', () => {
    const students = Array.from({ length: 300 }, (_, i) => ({ id: 's' + i, name: '学生' + i }))
    const scores = Array.from({ length: 3000 }, (_, i) => ({ id: 'sc' + i, studentName: '学生' + (i % 300) }))
    const store = makeStore({ students, scores })
    const r = backfillStudentIds(store)
    expect(r.fixed).toBe(3000)
    expect(r.ambiguousSkipped).toBe(0)
    expect(store.scores).toHaveLength(3000)
    expect(store.scores.every(x => x.studentId)).toBe(true)
    expect(auditStudentRelations(store).orphanTotal).toBe(0)
  })
})

describe('T3-C3 逐条绑定同名记录', () => {
  it('把记录绑定到明确选中的学生，并标脏', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', class: '计算机1班' },
        { id: 's2', name: '张伟', class: '计算机2班' }
      ],
      scores: [{ id: 'sc1', studentName: '张伟' }]
    })
    const dirty = []
    store.markDirty = (key) => dirty.push(key)
    const r = bindStudentIdToRecord(store, { collection: 'scores', recordId: 'sc1', studentId: 's2' })
    expect(r.changed).toBe(true)
    expect(store.scores[0].studentId).toBe('s2')
    expect(dirty).toEqual(['scores'])
  })

  it('选错学生 / 记录已不在时明确报错', () => {
    const store = makeStore({ students: [{ id: 's1', name: '张伟' }], scores: [{ id: 'sc1', studentName: '张伟' }] })
    expect(() => bindStudentIdToRecord(store, { collection: 'scores', recordId: 'sc1', studentId: 'nope' })).toThrow(/学生/)
    expect(() => bindStudentIdToRecord(store, { collection: 'scores', recordId: 'nope', studentId: 's1' })).toThrow(/记录/)
  })
})
