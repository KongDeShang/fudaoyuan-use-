import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { findTool } from '../src/renderer/src/utils/ai/readTools.js'
import { detectWriteIntent } from '../src/renderer/src/utils/ai/writeTools.js'
import { validateWrite, diffRecord, applyWrite } from '../src/renderer/src/utils/ai/writeOps.js'
import { getMutationService } from '../src/renderer/src/stores/mutation.js'

const TERM = '2025-2026学年第一学期'

function store() {
  const s = {
    students: [
      { id: 's1', name: '张三', class: '计算机1班', gender: '男', status: '在读' },
      { id: 's2', name: '李四', class: '计算机1班', gender: '女', status: '在读' }
    ],
    courses: [
      { id: 'c1', name: '高等数学', code: 'MATH1', term: TERM, classNames: ['计算机1班'], credit: 4, assessmentMethod: '闭卷考试', gradeMode: 'components', usualWeight: 40, finalWeight: 60, fullScore: 100, status: 'active' }
    ],
    scores: [
      { id: 'sc1', studentName: '张三', courseId: 'c1', subject: '高等数学', term: TERM, usualScore: 88, finalScore: 92, score: 90.4, fullScore: 100 },
      { id: 'sc2', studentName: '李四', courseId: 'c1', subject: '高等数学', term: TERM, usualScore: 50, finalScore: 50, score: 50, fullScore: 100 }
    ],
    settings: { semesterLabel: TERM },
    markDirty: () => {},
    addLog: () => {}
  }
  s.mutations = getMutationService(s)
  return s
}

describe('AI 课程查询', () => {
  it('规则层能回答课程整体情况', () => {
    const r = answerQuestion('高等数学这门课怎么样', store())
    expect(r.id).toBe('courses')
    expect(r.text).toContain('高等数学')
    expect(r.text).toContain('4 学分')
    expect(r.text).toContain('不及格 1 人')
  })

  it('读工具能查学生课程分项成绩', () => {
    const tool = findTool('course.student')
    const r = tool.run(store(), { studentName: '张三', course: '高等数学' })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('平时 88')
    expect(r.text).toContain('期末 92')
    expect(r.text).toContain('总评 90.4')
  })

  it('读工具能汇总课程学分', () => {
    const r = findTool('course.credits').run(store(), { className: '计算机1班', term: TERM })
    expect(r.ok).toBe(true)
    expect(r.text).toContain('1 门课程')
    expect(r.text).toContain('4 学分')
  })
})

describe('AI 课程设置修改', () => {
  it('识别课程学分修改，生成确认卡差异，而不是直接写库', () => {
    const s = store()
    const plan = detectWriteIntent('把高等数学的学分改成 5', s)
    expect(plan.tool).toBe('updateCourseSetting')
    expect(validateWrite(s, plan).ok).toBe(true)
    const diff = diffRecord(s, plan)
    expect(diff).toContainEqual({ field: 'credit', label: '学分', old: '4', new: '5' })
    expect(s.courses[0].credit).toBe(4)

    const r = applyWrite(s, plan)
    expect(r.ok).toBe(true)
    expect(s.courses[0].credit).toBe(5)
  })

  it('权重修改自动补齐另一侧', () => {
    const plan = detectWriteIntent('把高等数学平时占比改成 50%', store())
    expect(plan.params.usualWeight).toBe(50)
    expect(plan.params.finalWeight).toBe(50)
  })
})
