import { describe, it, expect } from 'vitest'
import { formatAgentTrace, traceForAnswer, minimalTraceFor } from '../src/renderer/src/utils/ai/agentTrace.js'

/**
 * 推理过程面板的整形（第 3 期收尾 + 2.3.1 动态化）。
 *
 * 这一层决定的只是"界面上看到什么"，但它守着一件事：**把过程如实摆出来**。
 * 所以用例里没有过滤、没有美化 —— 失败的结果也照原样出现在面板里。
 */

const action = (toolId, args, thought) => ({ role: 'action', toolId, args, thought })
const obs = (text, ok) => ({ role: 'observation', toolId: 'x', text, ok })

describe('formatAgentTrace', () => {
  it('非数组 / 空 → 空（面板不画）', () => {
    expect(formatAgentTrace(null)).toEqual([])
    expect(formatAgentTrace([])).toEqual([])
    expect(formatAgentTrace('x')).toEqual([])
  })
  it('一条动作 = 思路 + 动作两行（思路为空时只出动作那行）', () => {
    const withThought = formatAgentTrace([action('class.score', { className: '计算机1班' }, '先看成绩')])
    expect(withThought.map(i => i.kind)).toEqual(['thought', 'action'])
    // 2.3.1 说人话：英文 toolId 不再出现，换成动作短语（未识别意图时给通用说法）
    expect(withThought[1].text).not.toContain('class.score')
    expect(withThought[1].text).toContain('查了相关数据')
    expect(withThought[1].text).toContain('计算机1班')
    expect(formatAgentTrace([action('task.summary', {})]).map(i => i.kind)).toEqual(['action'])
  })
  it('观察带上成败（面板按它上色，而不是从文案里找「失败」两个字）', () => {
    expect(formatAgentTrace([obs('计算机1班共 3 条考勤异常', true)])[0].ok).toBe(true)
    expect(formatAgentTrace([obs('工具 nope 失败：没有这个工具', false)])[0].ok).toBe(false)
  })
  it('不合契约的提醒也如实出现', () => {
    const items = formatAgentTrace([{ role: 'notice', text: '（上一次输出不是约定的 JSON）' }])
    expect(items[0].kind).toBe('notice')
    expect(items[0].text).toContain('JSON')
  })
  it('不认识的 role / 空条目直接跳过，不抛', () => {
    expect(formatAgentTrace([null, 'x', { role: '谜' }, { role: 'action' }]).map(i => i.kind)).toEqual(['action'])
  })
  it('太长的文字截断并写明（面板是给人扫一眼的）', () => {
    const long = '甲'.repeat(300)
    const item = formatAgentTrace([obs(long, true)], { maxChars: 20 })[0]
    expect(item.text).toHaveLength(21)   // 20 个字 + 一个省略号
    expect(item.text.endsWith('…')).toBe(true)
  })
  it('条数超限时**丢最早的**（用户关心的是最后到底查了什么）', () => {
    const items = formatAgentTrace([
      action('a.one', {}, ''), obs('一', true),
      action('b.two', {}, ''), obs('二', true)
    ], { maxItems: 2 })
    expect(items.map(i => i.text)).toEqual(['查了相关数据', '二'])
  })
})

describe('traceForAnswer（动态兜底思考过程）', () => {
  it('空 answer 也给出最短如实过程，且不抛（面板永不因缺 trace 而空白）', () => {
    const steps = traceForAnswer('', {})
    expect(steps.length).toBeGreaterThanOrEqual(2)
    expect(steps[0].role).toBe('action')
    expect(steps[1].role).toBe('observation')
    // 与 formatAgentTrace 完全兼容：整形成界面条目（action 拆成思路+调用两行）
    const items = formatAgentTrace(steps)
    expect(items.length).toBeGreaterThanOrEqual(steps.length)
    expect(items.map(i => i.kind)).toContain('thought')
    expect(items.map(i => i.kind)).toContain('observation')
  })

  it('步骤随问题走：考勤问题引用原话、点出「考勤情况」、工具名带 attendance', () => {
    const steps = traceForAnswer('这个月考勤怎么样', {
      id: 'attendance', ids: ['attendance'],
      text: '本月有考勤记录的学生 56 名，平均出勤率 88%'
    })
    const texts = steps.map(s => `${s.role}|${s.thought || ''}|${s.toolId || ''}|${s.text || ''}`).join('\n')
    expect(texts).toContain('这个月考勤怎么样')
    expect(texts).toContain('考勤情况')
    expect(texts).toContain('attendance.query')
    expect(texts).toContain('考勤记录')
    // 人话化：不再是"把「xxx」识别为「yyy」"的机械句
    expect(texts).toContain('先看整体情况')
  })

  it('两个不同问题给出的过程**不一样**（不是千篇一律的模板）', () => {
    const attendance = traceForAnswer('这个月考勤怎么样', {
      id: 'attendance', ids: ['attendance'],
      text: '本月有考勤记录的学生 56 名'
    })
    const scores = traceForAnswer('全班成绩排名', {
      id: 'scores', ids: ['scores'],
      text: '全班加权平均分最高的前 5 名学生'
    })
    const a = JSON.stringify(attendance)
    const s = JSON.stringify(scores)
    expect(a).not.toBe(s)
    expect(s).toContain('成绩分布')
    expect(s).toContain('scores.query')
  })

  it('多意图（一句话问几件事）如实列出查了哪几类数据', () => {
    const steps = traceForAnswer('成绩和考勤怎么样', {
      id: 'scores', ids: ['scores', 'attendance'], text: '整体平稳'
    })
    const texts = steps.map(s => (s.thought || s.text || '')).join('\n')
    expect(texts).toContain('成绩记录')
    expect(texts).toContain('考勤记录')
    expect(steps.some(s => s.toolId && s.toolId.includes('scores+attendance'))).toBe(true)
  })

  it('数据逐步展开：answer.text 每一行都原样摆进「结果」，先整体后异常', () => {
    const steps = traceForAnswer('这个月考勤怎么样', {
      id: 'attendance', ids: ['attendance'],
      text: '本月有考勤记录的学生 56 名，平均出勤率 88%\n出勤率低于 80% 的有 9 名\n没有连续缺勤 3 次及以上的学生'
    })
    const obs = steps.filter(s => s.role === 'observation')
    expect(obs.length).toBeGreaterThanOrEqual(3)
    expect(obs[0].text).toContain('56 名')
    expect(obs[1].text).toContain('9 名')
    expect(obs[2].text).toContain('连续缺勤')
    // 原样搬用，不改词 —— 改词就是编数字
    expect(obs[0].text).toContain('平均出勤率 88%')
  })

  it('结论行超过 4 行时只展前 4 行，剩下的合并一句（过程是概要不是复读）', () => {
    const lines = ['一', '二', '三', '四', '五', '六']
    const steps = traceForAnswer('测试', { id: 'attendance', ids: ['attendance'], text: lines.join('\n') })
    const obs = steps.filter(s => s.role === 'observation')
    expect(obs.some(o => o.text === '四')).toBe(true)
    expect(obs.some(o => o.text === '五')).toBe(false)
    expect(obs.some(o => o.text.includes('其余 2 项指标一并汇总'))).toBe(true)
  })

  it('卡片数量与标题如实写入过程，不编造', () => {
    const steps = traceForAnswer('本月考勤', {
      id: 'attendance', ids: ['attendance'], text: '整体平稳',
      cards: [{ title: '本月考勤' }, { title: '异常分布' }]
    })
    const texts = steps.map(s => s.text || '')
    expect(texts.some(t => t.includes('2 张数据卡片'))).toBe(true)
    expect(texts.some(t => t.includes('本月考勤'))).toBe(true)
    const noCards = traceForAnswer('本月考勤', { id: 'attendance', ids: ['attendance'], text: '整体平稳', cards: [] })
    expect(noCards.some(s => (s.text || '').includes('0 张'))).toBe(false)
    expect(noCards.some(s => (s.text || '').includes('数据核对完毕'))).toBe(true)
  })

  it('按视角汇总时多一步「提醒」，并写明是哪种视角', () => {
    const steps = traceForAnswer('成绩按班级分组', {
      id: 'scores', ids: ['scores'], text: '分组对比完成', shapeMode: 'group'
    })
    const last = steps[steps.length - 1]
    expect(last.role).toBe('notice')
    expect(last.text).toContain('按分组对比')
  })

  it('写提案：不假装检索统计，如实说「等确认才落库」', () => {
    const steps = traceForAnswer('记一下：李伟谈了30分钟', { id: 'writeProposal' })
    const texts = steps.map(s => `${s.role}|${s.thought || ''}|${s.text || ''}`).join('\n')
    expect(texts).not.toContain('统计完成')
    expect(texts).toContain('写操作请求')
    expect(texts).toContain('确认')
  })

  it('答不了的 help：如实说「不在清单里、已尝试模型兜底」，不假装查过数据', () => {
    const steps = traceForAnswer('今天天气怎么样', { id: 'help', ids: ['help'] })
    const texts = steps.map(s => `${s.thought || ''}|${s.text || ''}`).join('\n')
    expect(texts).toContain('不在内置能力清单里')
    expect(texts).toContain('模型')
    // 失败的一步要带上 ok:false —— 面板把它标红，而不是当成功渲染
    expect(steps.some(s => s.ok === false)).toBe(true)
  })
})

describe('minimalTraceFor（兼容旧引用）', () => {
  it('仍可调用，等价于不带问题的 traceForAnswer', () => {
    expect(minimalTraceFor({ id: 'attendance', ids: ['attendance'], cards: [{ title: '本月考勤' }] })).toEqual(
      traceForAnswer('', { id: 'attendance', ids: ['attendance'], cards: [{ title: '本月考勤' }] })
    )
  })
})
