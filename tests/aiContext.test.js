import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import {
  resolveQuestionContext,
  clarificationFor,
  contextLines,
  contextLabel
} from '../src/renderer/src/utils/ai/contextResolution'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

describe('AI 指代消解', () => {
  it('「这个班 / 我们班」替换成当前班级', () => {
    const r = resolveQuestionContext('这个班成绩怎么样？我们班考勤呢？', {
      className: '计算机1班'
    })
    expect(r.question).toBe('计算机1班成绩怎么样？计算机1班考勤呢？')
    expect(r.needs).toBe('')
    expect(r.changed).toBe(true)
  })

  it('「他 / 她 / 这个学生」替换成当前学生，但不碰其他/他们', () => {
    const r = resolveQuestionContext('他最近怎么样？其他学生呢？他们呢？', {
      studentName: '张伟'
    })
    expect(r.question).toContain('张伟最近怎么样')
    expect(r.question).toContain('其他学生呢')
    expect(r.question).toContain('他们呢')
    expect(r.needs).toBe('')
  })

  it('没有当前学生时不猜，返回一个关键问题', () => {
    const r = resolveQuestionContext('他的成绩怎么样', {})
    expect(r.needs).toBe('student')
    expect(r.question).toBe('他的成绩怎么样')
    expect(clarificationFor('student')).toContain('哪位学生')
  })

  it('没有当前班级时返回班级澄清，而不是按全部班级硬答', () => {
    const r = resolveQuestionContext('这个班考勤怎么样', {})
    expect(r.needs).toBe('class')
    expect(clarificationFor('class')).toContain('哪个班')
  })

  it('上下文行只带会影响指代的四项', () => {
    expect(contextLines({
      className: '计算机1班',
      semesterLabel: '2025-2026学年第一学期',
      studentName: '张伟',
      page: '/students'
    })).toEqual([
      '当前班级：计算机1班',
      '当前学期：2025-2026学年第一学期',
      '当前学生：张伟',
      '当前页面：/students'
    ])
    expect(contextLabel({ semesterLabel: '2025-2026学年第一学期' }))
      .toBe('全部班级 · 2025-2026学年第一学期')
  })
})

describe('AI 上下文接线', () => {
  const panel = read('src/renderer/src/components/ai/AiChatPanel.vue')
    const modelCalls = read('src/renderer/src/ai/session/modelCalls.js')
  const direct = read('src/renderer/src/ai/session/directTurn.js')
  const send = read('src/renderer/src/ai/session/send.js')

  it('输入区不再堆叠范围文字，但上下文仍会交给会话层', () => {
    expect(panel).not.toContain('class="chat-context"')
    expect(panel).not.toContain('AI 按这个范围理解')
    expect(panel).toContain('useWorkspaceContext')
    expect(panel).toContain('className: workspaceClass.value')
  })

  it('发问时把上下文交给会话层，会话层在规则/模型前做指代消解', () => {
    expect(panel).toMatch(/context:\s*\{[\s\S]*className/)
    expect(send).toContain('analyzeRoles')
    expect(direct).toContain('roleClarificationFor')
    expect(modelCalls).toContain('contextLines(aiContext)')
    expect(send).toContain('setAiContext')
  })
})
