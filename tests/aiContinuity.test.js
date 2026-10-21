import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadSessions, upsertStoredSession } from '../src/renderer/src/utils/ai/conversation'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

const messages = [
  { id: 1, role: 'user', content: '这个班考勤怎么样', time: '10:00' },
  { id: 2, role: 'assistant', authority: '本月考勤正常', shown: '本月考勤正常', time: '10:01' }
]

describe('会话连续性：班级 / 学生 / 上一轮任务', () => {
  it('会话级上下文与上一轮任务能落盘、读回', () => {
    const list = upsertStoredSession([], {
      id: 'c1',
      title: '考勤',
      createdAt: 1,
      updatedAt: 2,
      context: {
        className: '计算机1班',
        semesterLabel: '2025-2026学年第一学期',
        studentId: 's1',
        studentName: '张伟',
        page: '/attendance'
      },
      lastTask: { question: '这个班考勤怎么样', summary: '本月考勤正常', at: 3 },
      messages
    }, 'c1')
    expect(list[0].context).toMatchObject({ className: '计算机1班', studentName: '张伟' })
    expect(list[0].lastTask.question).toBe('这个班考勤怎么样')

    const { sessions } = loadSessions(list)
    expect(sessions[0].context.className).toBe('计算机1班')
    expect(sessions[0].lastTask.summary).toBe('本月考勤正常')
  })

  it('形状不对的上下文被丢掉，不把半可信数据塞进会话', () => {
    const list = upsertStoredSession([], {
      id: 'c2', title: 'x', createdAt: 1, updatedAt: 2,
      context: { className: 42, studentName: '' },
      lastTask: { question: '   ', summary: 'x' },
      messages
    }, 'c2')
    expect(list[0].context).toBe(null)
    expect(list[0].lastTask).toBe(null)
  })
})

describe('继续上次与慢响应接线', () => {
  const session = read('src/renderer/src/utils/ai/chatSession.js')
  const modelCalls = read('src/renderer/src/ai/session/modelCalls.js')
  const persistence = read('src/renderer/src/ai/session/persistence.js')
  const shortcuts = read('src/renderer/src/ai/session/shortcuts.js')
  const panel = read('src/renderer/src/components/ai/AiChatPanel.vue')

  it('会话层保存上下文与上一轮任务，并提供继续入口', () => {
    expect(persistence).toContain('context: { ...aiContext }')
    expect(persistence).toContain('lastTask: lastTask.value')
    expect(shortcuts).toContain('export function continueLastTask')
    expect(persistence).toContain('setAiContext(cur.context)')
    expect(modelCalls).toContain('contextLines(aiContext)')
  })

  it('极简输入区不再塞「继续上次」，会话连续性由会话层保留', () => {
    expect(panel).not.toContain('v-if="lastTask"')
    expect(panel).not.toContain('继续上次')
    expect(session).toContain('continueLastTask')
  })
})
