import { describe, it, expect } from 'vitest'
import {
  resolveTimetableContext,
  dayLessons,
  courseLessons,
  courseFromQuestion,
  courseCredits,
  normalizeCourseName
} from '../src/renderer/src/utils/timetableQuery.js'
import { buildTimetable } from '../src/renderer/src/utils/ai/answerBuilders.js'

const NOW = new Date(2026, 9, 21, 9, 0) // 周三
const TERM = '2025-2026学年第一学期'

function storeFixture() {
  return {
    settings: {
      semesterLabel: TERM,
      semesterStart: '2026-09-01',
      workspaceClass: '计算机1班'
    },
    classList: ['计算机1班', '计算机2班'],
    students: [
      { id: 's1', name: '张三', class: '计算机1班' },
      { id: 's2', name: '李四', class: '计算机1班' },
      { id: 's3', name: '王五', class: '计算机2班' }
    ],
    timetable: [
      {
        id: 't1', className: '计算机1班', term: TERM, dayOfWeek: 3, period: 1,
        course: '高等数学', teacher: '张老师', location: 'A101', weeks: '每周', credit: 3
      },
      {
        id: 't2', className: '计算机1班', term: TERM, dayOfWeek: 3, period: 2,
        course: '高等数学', teacher: '张老师', location: 'A101', weeks: '单周', credit: 3
      },
      {
        id: 't3', className: '计算机1班', term: TERM, dayOfWeek: 3, period: 5,
        course: '大学英语', teacher: '李老师', location: 'B202', weeks: '每周', credit: 2
      },
      {
        id: 't4', className: '计算机2班', term: TERM, dayOfWeek: 3, period: 1,
        course: '高等数学', teacher: '王老师', location: 'C303', weeks: '每周', credit: 3
      }
    ]
  }
}

describe('课表查询共享层', () => {
  it('明确班级优先，否则跟随工作区班级；歧义时不猜', () => {
    const store = storeFixture()
    expect(resolveTimetableContext(store, '计算机2班今天有什么课', NOW).className).toBe('计算机2班')
    expect(resolveTimetableContext(store, '今天有什么课', NOW).className).toBe('计算机1班')
    const noWorkspace = { ...store, settings: { ...store.settings, workspaceClass: '' } }
    const ambiguous = resolveTimetableContext(noWorkspace, '今天有什么课', NOW)
    expect(ambiguous.needsClass).toBe(true)
    expect(ambiguous.classOptions).toEqual(['计算机1班', '计算机2班'])
  })

  it('今天下午只取下午节次，并按周次过滤单双周', () => {
    const store = storeFixture()
    const ctx = resolveTimetableContext(store, '今天下午有什么课', NOW)
    expect(ctx.day).toBe(3)
    expect(ctx.part.key).toBe('afternoon')
    const lessons = dayLessons(store, ctx)
    expect(lessons.map(l => l.course)).toEqual(['大学英语'])
    expect(courseCredits(store, { className: '计算机1班', term: TERM }).total).toBe(5)
  })

  it('课程名只做归一，不把高数猜成高等数学', () => {
    const store = storeFixture()
    expect(normalizeCourseName('高等数学（一）')).toBe('高等数学(一)')
    expect(courseFromQuestion(store, '高等数学在哪上', { className: '计算机1班', term: TERM })).toBe('高等数学')
    expect(courseFromQuestion(store, '高数在哪上', { className: '计算机1班', term: TERM })).toBe('')
    expect(courseLessons(store, { course: '高等数学', className: '计算机1班', term: TERM })).toHaveLength(1)
  })

  it('同一课程多格只算一次学分；不同班不串', () => {
    const store = storeFixture()
    const one = courseCredits(store, { className: '计算机1班', term: TERM })
    expect(one.total).toBe(5)
    expect(one.courses).toHaveLength(2)
    const all = courseCredits(store, { className: '计算机2班', term: TERM })
    expect(all.total).toBe(3)
  })

  it('规则回答能答当天、课程地点与总学分', () => {
    const store = storeFixture()
    const day = buildTimetable(store, { question: '计算机1班今天下午有什么课', now: NOW })
    expect(day.lines.join('\n')).toContain('大学英语')
    expect(day.lines.join('\n')).toContain('下午')
    const course = buildTimetable(store, { question: '高等数学在哪上', now: NOW })
    expect(course.lines.join('\n')).toContain('A101')
    expect(course.lines.join('\n')).toContain('张老师')
    const credits = buildTimetable(store, { question: '计算机1班这学期总学分', now: NOW })
    expect(credits.lines.join('\n')).toContain('5 学分')
  })
})
