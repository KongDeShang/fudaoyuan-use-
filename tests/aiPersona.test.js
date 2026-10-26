import { describe, it, expect } from 'vitest'
import {
  PERSONA,
  fixedReplyFor,
  emotionalReplyFor,
  humanizeFailure,
  editionPersona
} from '../src/renderer/src/utils/ai/persona.js'

describe('对话人格与活人感', () => {
  it('角色定位是靠谱同事，不是客服或人类冒充', () => {
    expect(PERSONA.identity).toContain('同事')
    expect(PERSONA.forbidden.join('')).toContain('客服腔')
    expect(PERSONA.forbidden.join('')).toContain('假装人类')
  })

  it('问候随时段和当前班级变化，不重复同一句', () => {
    const morning = fixedReplyFor('greeting', { hour: 8 })
    const evening = fixedReplyFor('greeting', { hour: 21 })
    expect(morning).toContain('早上好')
    expect(evening).toContain('晚上好')
    expect(fixedReplyFor('greeting', { hour: 10, className: '计算机1班' })).toContain('计算机1班')
  })

  it('感谢和收尾简短自然，不继续推销功能', () => {
    expect(fixedReplyFor('thanks', { seed: 0 })).toContain('不客气')
    expect(fixedReplyFor('close', { seed: 0 })).toContain('好')
  })

  it('常见情绪先接住，再给一个实际选择', () => {
    expect(emotionalReplyFor('今天累死了')).toContain('歇口气')
    expect(emotionalReplyFor('烦死了')).toContain('先别硬扛')
    expect(emotionalReplyFor('这个班学生太难带了')).toContain('不容易')
    expect(emotionalReplyFor('终于忙完了')).toContain('辛苦')
  })

  it('不把系统失败误当成情绪表达', () => {
    expect(emotionalReplyFor('读取失败了怎么办')).toBe('')
    expect(emotionalReplyFor('模型卡住了怎么办')).toBe('')
  })

  it('失败文案可以被人格层轻量改写，但不改变事实', () => {
    const f = { title: '还缺一个条件', detail: '补上学生或班级，我就能继续查。' }
    const s = humanizeFailure(f)
    expect(s).toContain('还缺一个条件')
    expect(s).toContain('补上学生或班级')
  })

  it('AI 人设按产品形态区分：辅导员端是老师，班委端是同学', () => {
    expect(editionPersona('counselor')).toEqual({
      platformName: '辅导员工作平台',
      audience: '高校辅导员',
      honorific: '老师'
    })
    expect(editionPersona('cadre')).toEqual({
      platformName: '班干部工作平台',
      audience: '班级班干部',
      honorific: '同学'
    })
  })
})
