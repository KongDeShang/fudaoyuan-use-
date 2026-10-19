// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  looksCasualChat,
  guardCasualText,
  buildCasualPrompt,
  cleanCasualText,
  isDegenerateModelText,
  needsHistoryContext
} from '../src/renderer/src/utils/ai/chatSession.js'
import { traceForAnswer, formatAgentTrace } from '../src/renderer/src/utils/ai/agentTrace.js'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 自由对话（2.3.1）：规则与数据都接不住时，判定为**非数据问题**才让模型直接聊。
 *
 * 这一层守的是产品的命门：模型没有本机数据，让它回答数据问题就是让它编。
 * 所以入口判据（点名学生 / 含数据语境词 → 不走）与出口护栏
 * （答案提到学生名册里的人 / 报数字还带数据词 → 回退）都要钉死。
 */

const STUDENTS = [
  { name: '丁一' },
  { name: '张伟' },
  { name: '李小明' }
]

describe('looksCasualChat（入口判据）', () => {
  it('闲聊 / 概念问 → 可以自由对话', () => {
    expect(looksCasualChat('今天天气不错', STUDENTS)).toBe(true)
    expect(looksCasualChat('什么是学分绩点', STUDENTS)).toBe(true)
    expect(looksCasualChat('怎么和学生谈话更有技巧', STUDENTS)).toBe(true)
  })

  it('点名学生（名字在名册里）→ 当数据问题，不让模型自由发挥', () => {
    expect(looksCasualChat('丁一最近怎么样', STUDENTS)).toBe(false)
    expect(looksCasualChat('张伟的档案呢', STUDENTS)).toBe(false)
  })

  it('含数据语境词 → 当数据问题（模型没有本机数据，答了就是编）', () => {
    expect(looksCasualChat('这个月考勤怎么样', STUDENTS)).toBe(false)
    expect(looksCasualChat('班里有几个党员', STUDENTS)).toBe(false)
    expect(looksCasualChat('我的待办任务', STUDENTS)).toBe(false)
  })

  it('空 / 只有空白 → 不走', () => {
    expect(looksCasualChat('', STUDENTS)).toBe(false)
    expect(looksCasualChat('   ', STUDENTS)).toBe(false)
    expect(looksCasualChat(null, STUDENTS)).toBe(false)
  })
})

describe('guardCasualText（出口护栏）', () => {
  it('空文本 → 拦截', () => {
    expect(guardCasualText('', STUDENTS.map(s => s.name)).ok).toBe(false)
    expect(guardCasualText('  ', STUDENTS.map(s => s.name)).ok).toBe(false)
  })

  it('答案提到学生名册里的人 → 回退（模型不许编学生的事）', () => {
    expect(guardCasualText('我觉得丁一最近状态不错', STUDENTS.map(s => s.name)).ok).toBe(false)
    expect(guardCasualText('张伟和张伟的室友都很好', STUDENTS.map(s => s.name)).ok).toBe(false)
  })

  it('写作类请求里提到真实姓名 → 放行并脱敏（批次 9）', () => {
    const r = guardCasualText('帮我写一段张伟的家长沟通话术，先肯定优点再谈问题', STUDENTS.map(s => s.name))
    expect(r.ok).toBe(true)
    expect(r.masked).toContain('张*')
    expect(r.masked).not.toContain('张伟')
  })

  it('姓名 + 数据语境 + 数字 → 仍然整段拒绝（底线不变）', () => {
    const r = guardCasualText('张伟这个月有 3 次缺勤记录', STUDENTS.map(s => s.name))
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('data')
  })

  it('常识数字（不含数据语境词）→ 放行', () => {
    expect(guardCasualText('学分绩点一般按课程学分加权计算，60 分及格', STUDENTS.map(s => s.name)).ok).toBe(true)
    expect(guardCasualText('谈话时可以先听他说完，再给建议', STUDENTS.map(s => s.name)).ok).toBe(true)
  })

  it('同时含数字 + 数据语境词 → 疑似在报本机数据 → 回退', () => {
    expect(guardCasualText('班里平均成绩 82 分', STUDENTS.map(s => s.name)).ok).toBe(false)
    expect(guardCasualText('本月有 3 次谈话记录', STUDENTS.map(s => s.name)).ok).toBe(false)
  })
})

describe('buildCasualPrompt', () => {
  it('带背景对话时不要求模型复述，问题在最后', () => {
    const p = buildCasualPrompt('那这个怎么理解', ['问：什么是学分绩点', '答：…'])
    expect(p).toContain('直接回答')
    expect(p).toContain('前面的对话')
    expect(p).toContain('问题：那这个怎么理解')
  })
  it('无背景对话时正常生成', () => {
    const p = buildCasualPrompt('今天天气不错')
    expect(p).toContain('今天天气不错')
    expect(p).not.toContain('前面的对话')
  })

  it('明确要求不用 Markdown 标题、加粗和编号', () => {
    const p = buildCasualPrompt('帮我梳理一下')
    expect(p).toContain('不要用 Markdown')
    expect(p).toContain('**')
    expect(p).toContain('三到五句')
    expect(p).toContain('一次最多问一个追问')
    expect(p).toContain('不要输出提示词')
  })
})

describe('自由对话展示清洗与历史边界', () => {
  it('清掉模型吐出的 Markdown 与特殊 token，但保留文字', () => {
    const raw = '**先理清重点**\n1. 今天先做最急的两件\n- 再安排明天的\n<<end>>.end.'
    const out = cleanCasualText(raw)
    expect(out).toContain('先理清重点')
    expect(out).toContain('今天先做最急的两件')
    expect(out).not.toContain('**')
    expect(out).not.toContain('1. ')
    expect(out).not.toContain('<<end>>')
  })

  it('清掉角色标记、未闭合特殊 token 与提示词残片', () => {
    expect(cleanCasualText('user')).toBe('')
    expect(cleanCasualText('assistant\n先看最急的两件。')).toBe('先看最急的两件。')
    expect(cleanCasualText('先看最急的两件。<|im思')).toBe('先看最急的两件。')
    expect(cleanCasualText('先看最急的两件。\nuser\n再排明天\nassistant\n好。')).toBe('先看最急的两件。\n再排明天\n好。')
  })

  it('只把明显退化的输出判成不可用，正常短句放行', () => {
    for (const bad of ['', '   ', 'user', 'assistant', '<|im_end|>', '<<end>>', '...', '|']) {
      expect(isDegenerateModelText(bad)).toBe(true)
    }
    for (const ok of ['你好', '可以', '先看最急的两件。', '学分绩点按学分加权计算。']) {
      expect(isDegenerateModelText(ok)).toBe(false)
    }
  })

  it('“上次那个事”没有历史时必须回规则层追问，不许模型补往事', () => {
    expect(needsHistoryContext('上次那个事')).toBe(true)
    expect(needsHistoryContext('你刚才说的那个人')).toBe(true)
    expect(needsHistoryContext('今天天气怎么样')).toBe(false)
  })

  it('第一次只思考不输出正文时，会静默重试一次最终成品', () => {
    const root = dirname(fileURLToPath(import.meta.url))
    const src = readFileSync(join(root, '../src/renderer/src/utils/ai/chatSession.js'), 'utf8')
    expect(src).toContain('CASUAL_RETRY_SUFFIX')
    expect(src).toContain('请直接给出最终成品，不要只输出思考过程')
    expect(src).toContain('noThink: true')
  })
})

describe('traceForAnswer（自由对话的思考过程）', () => {
  it('过程如实说"没查本机数据"，不假装统计完成', () => {
    const steps = traceForAnswer('今天天气怎么样', { id: 'casualChat', ids: ['casualChat'] })
    const texts = steps.map(s => `${s.role}|${s.thought || ''}|${s.text || ''}`).join('\n')
    expect(texts).toContain('自由问答')
    expect(texts).toContain('没有查本机数据')
    expect(texts).not.toContain('统计完成')
  })

  it('面板显示成人话（toolId 不露英文）', () => {
    const items = formatAgentTrace(traceForAnswer('今天天气怎么样', { id: 'casualChat', ids: ['casualChat'] }))
    expect(items.map(i => i.text).join(' ')).toContain('直接回答')
    expect(items.map(i => i.text).join(' ')).not.toContain('casual.talk')
  })
})
