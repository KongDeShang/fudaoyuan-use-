import { describe, it, expect } from 'vitest'
import ModelSession from '../src/main/llm/ModelSession.js'

const { trimStopResidue, STOP_TRIGGER, qaMaxTokens } = ModelSession

/**
 * 这些用例来自一次**实机运行**：把随包 0.5B 真加载起来跑了十几轮，
 * 偶发一次输出末尾是 `||im_end|>`。它不含数字、长度也够，
 * verifyNumbersSubset 与 verifyNarrationShape 都判 PASS ——
 * 也就是说，没有这道清理，那串乱码会原样出现在 AI 助手的回答气泡里。
 */
describe('停止词残片清理', () => {
  it('完整 trigger 直接删掉', () => {
    expect(trimStopResidue('本月谈话 15 人次。<|im_end|>')).toBe('本月谈话 15 人次。')
  })

  it('实测到的那种残片（trigger 少了开头一个 <）也要删掉', () => {
    // 这正是实机跑出来的那一次：`…均超过 7 天。||im_end|>`
    expect(trimStopResidue('逾期任务 3 项，均超过 7 天。||im_end|>')).toBe('逾期任务 3 项，均超过 7 天。')
  })

  it('任意长度的 trigger 后缀都认得出来', () => {
    const base = '及格率 88%'
    for (let n = 1; n < STOP_TRIGGER.length; n++) {
      const tail = STOP_TRIGGER.slice(STOP_TRIGGER.length - n)
      expect(trimStopResidue(base + tail)).toBe(base)
    }
  })

  it('裁完露出的竖线余料要一并收掉', () => {
    expect(trimStopResidue('及格率 88%。|')).toBe('及格率 88%。')
    expect(trimStopResidue('及格率 88%。||||')).toBe('及格率 88%。')
  })

  it('4B 实测的 <<end>> / <</user 残片也要清掉', () => {
    expect(trimStopResidue('好的，我来帮你拆解步骤。<<end>>.end.<<end>>.end.')).toBe('好的，我来帮你拆解步骤。')
    expect(trimStopResidue('直接说清楚，我好给你分析。<<\nuser\n上周五')).toBe('直接说清楚，我好给你分析。')
    expect(trimStopResidue('assistant')).toBe('')
  })

  it('干净输出原样保留 —— 清理不能吃掉正文', () => {
    const clean = '计算机1班共 42 人，重点关注 6 人（一级 2 人、二级 4 人），及格率 88%。'
    expect(trimStopResidue(clean)).toBe(clean)
    // 以普通中文/数字/标点结尾（含 trigger 里出现过的单个字母）都不该被裁
    for (const end of ['。', '人', 'd', 'n', 'm', '%', '2', '）']) {
      const s = '结论结尾是' + end
      expect(trimStopResidue(s)).toBe(s)
    }
  })

  it('空值与空白不出错', () => {
    expect(trimStopResidue('')).toBe('')
    expect(trimStopResidue(null)).toBe('')
    expect(trimStopResidue(undefined)).toBe('')
    expect(trimStopResidue('   ')).toBe('')
  })
})

describe('会话对象的基本不变量', () => {
  it('没加载时 generate 如实返回失败，而不是抛错或返回空串', async () => {
    const s = new ModelSession()
    const r = await s.generate('任意 prompt', () => {})
    expect(r).toEqual({ ok: false, error: '模型未加载' })
  })

  it('未加载时 dispose 也安全（退出流程不能因为"没加载过"炸掉）', async () => {
    const s = new ModelSession()
    await expect(s.dispose()).resolves.toEqual({ ok: true, errors: [] })
  })

  it('文件不存在时报错带上该放哪的指引，而不是让 llama.cpp 抛底层错', async () => {
    const s = new ModelSession()
    await expect(s.load({ id: 'light', file: 'x.gguf' }, 'D:/不存在的路径/x.gguf'))
      .rejects.toThrow(/模型文件不存在/)
  })

  it('快速模式把整段输出当回答，不会因为缺少 thinking_end 被吞成空串', async () => {
    const s = new ModelSession()
    const chunks = []
    s.model = {}
    s.tier = { maxTokens: 256, temperature: 0.4 }
    s.tierId = 'plus'
    s.completion = {
      async generateCompletionWithMeta(prompt, opts) {
        expect(prompt).toBe('已组装好的 prompt')
        expect(opts.maxTokens).toBe(256)
        opts.onTextChunk('直接说结论。')
        return { response: '直接说结论。<|im_end|>', metadata: { stopReason: 'eogToken' } }
      }
    }
    const r = await s.generate('已组装好的 prompt', t => chunks.push(t), undefined, { noThink: true })
    expect(chunks.join('')).toBe('直接说结论。')
    expect(r).toEqual({
      ok: true,
      text: '直接说结论。',
      thinking: '',
      tierId: 'plus',
      hitLimit: false
    })
  })
})

describe('qa 输出上限：动态算，不写死', () => {
  it('给足但不超窗：4096 上下文、1000 字提示词 → 约 3000', () => {
    expect(qaMaxTokens(4096, 1000)).toBe(4096 - Math.ceil(1000 * 0.8) - 256)
  })

  it('封顶 4096：8K 上下文、短提示词也不会无限放大', () => {
    expect(qaMaxTokens(8192, 500)).toBe(4096)
  })

  it('保底 512：超长提示词或极小上下文也不低于 512', () => {
    expect(qaMaxTokens(2048, 4000)).toBe(512)
    expect(qaMaxTokens(0, 0)).toBeGreaterThanOrEqual(512)
  })
})
