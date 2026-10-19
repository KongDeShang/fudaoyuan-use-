import { describe, it, expect } from 'vitest'
import {
  runAgentLoop, parseAgentStep, buildAgentStepPrompt,
  DEFAULT_MAX_STEPS, DEFAULT_OBSERVATION_BUDGET
} from '../src/renderer/src/utils/ai/agentLoop.js'
import { READ_TOOLS } from '../src/renderer/src/utils/ai/readTools.js'

/**
 * ReAct 循环（第 3 期）。
 *
 * 模型那一脚是**注入**的，所以这里能确定性地把每一条分支走一遍：正常两轮、工具失败后
 * 改道、绕圈、超步数、输出不合契约、预算耗尽、模型直接抛异常。
 * "跟 0.5B 对赌它会不会绕圈"是测不出结论的 —— 能测的是**我们有没有刹住**。
 */

const STORE = {
  students: [{ id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读' }],
  scores: [{ id: 'x1', studentName: '张伟', subject: '高等数学', score: 40, fullScore: 100, date: '2026-01-10' }],
  attendance: [{ id: 'a1', studentId: 's1', type: '缺勤', startDate: '2026-03-02' }],
  talks: []
}

/** 按顺序吐出脚本里的输出；用完之后一直重复最后一条 */
const scripted = (outputs) => {
  let i = 0
  return async () => outputs[Math.min(i++, outputs.length - 1)]
}

const toolJson = (tool, args) => JSON.stringify({ thought: '先查一下', action: { tool, args } })
const finalJson = (text) => JSON.stringify({ thought: '够了', final: text })

describe('parseAgentStep：只认约定，不做模糊修补', () => {
  it('action → tool 步骤', () => {
    const r = parseAgentStep(toolJson('class.score', { className: '计算机1班' }))
    expect(r.ok).toBe(true)
    expect(r.step).toMatchObject({ kind: 'tool', toolId: 'class.score', args: { className: '计算机1班' } })
  })
  it('final → 终答步骤（并去掉首尾空白）', () => {
    const r = parseAgentStep(finalJson('  计算机1班挂科 1 人  '))
    expect(r.step).toMatchObject({ kind: 'final', text: '计算机1班挂科 1 人' })
  })
  it('容忍 ```json 围栏与前后废话', () => {
    expect(parseAgentStep('好的：\n```json\n' + toolJson('class.talks', {}) + '\n```\n以上').step.kind).toBe('tool')
  })
  it('没有 JSON / 没有 final 也没有 action → 如实报原因', () => {
    expect(parseAgentStep('我觉得这个班还行').ok).toBe(false)
    expect(parseAgentStep('{"thought":"想了想"}').reason).toContain('action.tool')
  })
  it('final 是空字符串时不算终答（否则会用一个空答案结束循环）', () => {
    expect(parseAgentStep('{"final":"   "}').ok).toBe(false)
  })
  it('args 不是对象时按空对象处理，不抛', () => {
    expect(parseAgentStep('{"action":{"tool":"class.score","args":"计算机1班"}}').step.args).toEqual({})
  })
})

describe('buildAgentStepPrompt：工具表与过程都要进 prompt', () => {
  const candidates = READ_TOOLS.slice(0, 2)
  it('候选工具只列这几个（两级路由裁过的那批）', () => {
    const p = buildAgentStepPrompt('问题', { candidates })
    expect(p).toContain(candidates[0].id)
    expect(p).toContain(candidates[1].id)
    expect(p).not.toContain(READ_TOOLS[READ_TOOLS.length - 1].id)
  })
  it('带必填/可选标记与参数名', () => {
    const p = buildAgentStepPrompt('问题', { candidates: [READ_TOOLS[1]] })
    expect(p).toContain('className')
  })
  it('过程（动作与观察）要带上，否则模型记不住自己做过什么', () => {
    const p = buildAgentStepPrompt('问题', {
      candidates,
      transcript: [
        { role: 'action', toolId: 'class.score', args: { className: '计算机1班' } },
        { role: 'observation', text: '计算机1班：参与统计 2 科次' }
      ]
    })
    expect(p).toContain('class.score')
    expect(p).toContain('参与统计 2 科次')
  })
  it('问题原文在最后', () => {
    expect(buildAgentStepPrompt('计算机1班情况如何', { candidates })).toContain('计算机1班情况如何')
  })
})

describe('runAgentLoop：正常路径', () => {
  it('调一次工具再给答案 → ok，动作与观察都留痕', async () => {
    const events = []
    const r = await runAgentLoop({
      question: '计算机1班的成绩怎么样',
      store: STORE,
      step: scripted([toolJson('class.score', { className: '计算机1班' }), finalJson('平均得分率 40%，及格率 0%。')]),
      onEvent: (e) => events.push(e.type)
    })
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('final')
    expect(r.text).toContain('及格率')
    expect(r.steps).toBe(1)
    expect(r.actions[0]).toMatchObject({ toolId: 'class.score', ok: true })
    expect(r.transcript.some(t => t.role === 'observation' && String(t.text).includes('参与统计'))).toBe(true)
    expect(events).toEqual(['tool-start', 'tool', 'final'])
  })

  it('第一步就给答案也算（模型不需要工具时不该被逼着调）', async () => {
    const r = await runAgentLoop({
      question: '你是谁', store: STORE, step: scripted([finalJson('我是本地助手。')])
    })
    expect(r.ok).toBe(true)
    expect(r.steps).toBe(0)
  })
})

describe('runAgentLoop：失败是下一步的输入', () => {
  it('工具不存在 → 观察里写明失败，模型改道后仍能给出答案', async () => {
    const r = await runAgentLoop({
      question: '计算机1班成绩',
      store: STORE,
      step: scripted([toolJson('nope.nope', {}), finalJson('换个办法查到了。')])
    })
    expect(r.ok).toBe(true)
    expect(r.actions[0].ok).toBe(false)
    const obs = r.transcript.find(t => t.role === 'observation')
    expect(String(obs.text)).toContain('失败')
  })

  it('输出不合契约 → 记一条提醒并继续（不直接判死）', async () => {
    const events = []
    const r = await runAgentLoop({
      question: '计算机1班成绩',
      store: STORE,
      step: scripted(['我觉得还行', finalJson('重新按格式回答了。')]),
      onEvent: (e) => events.push(e.type)
    })
    expect(r.ok).toBe(true)
    expect(events).toContain('invalid')
    expect(r.transcript.some(t => t.role === 'notice' && String(t.text).includes('只输出一个 JSON'))).toBe(true)
  })

  it('模型那一脚抛异常 → 收口成 step-failed，不把异常冒给界面', async () => {
    const r = await runAgentLoop({
      question: 'x', store: STORE,
      step: async () => { throw new Error('模型挂了') }
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('step-failed')
    expect(r.error).toContain('模型挂了')
  })
})

describe('runAgentLoop：三道刹车', () => {
  it('同一个动作第二次出现 → duplicate（不重复读同一份数据）', async () => {
    const same = toolJson('class.score', { className: '计算机1班' })
    const r = await runAgentLoop({ question: 'x', store: STORE, step: scripted([same, same, same, same]), maxSteps: 10 })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('duplicate')
    expect(r.steps).toBe(1)   // 第二次不再真的调工具
  })

  it('换参数就不算绕圈', async () => {
    const r = await runAgentLoop({
      question: 'x', store: STORE, maxSteps: 3,
      step: scripted([
        toolJson('class.score', { className: '计算机1班' }),
        toolJson('class.score', { className: '计算机2班' }),
        finalJson('两个班都看过了。')
      ])
    })
    expect(r.ok).toBe(true)
    expect(r.steps).toBe(2)
  })

  it('到步数上限还没有答案 → max-steps（带上调了几步）', async () => {
    const r = await runAgentLoop({
      question: 'x', store: STORE, maxSteps: 2,
      step: scripted([
        toolJson('class.score', { className: '计算机1班' }),
        toolJson('class.talks', { className: '计算机1班' })
      ])
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('max-steps')
    expect(r.steps).toBe(2)
  })

  it('观察累计超预算 → budget（3B 的上下文就这么多）', async () => {
    const r = await runAgentLoop({
      question: 'x', store: STORE, maxObservationChars: 5,
      step: scripted([toolJson('class.score', { className: '计算机1班' }), finalJson('答案')])
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('budget')
  })

  it('没给 step 函数 → no-step（配置错误也要如实报，不静默空转）', async () => {
    const r = await runAgentLoop({ question: 'x', store: STORE })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('no-step')
  })
})

describe('默认值', () => {
  it('3B 默认 3 轮、观察预算 2000 字（与文件头的说明一致）', () => {
    expect(DEFAULT_MAX_STEPS).toBe(3)
    expect(DEFAULT_OBSERVATION_BUDGET).toBe(2000)
  })
})
