import { describe, it, expect } from 'vitest'
import { FAILURE_CODES, failureFor, inferFailureCode } from '../src/renderer/src/utils/ai/failureReason.js'

describe('失败原因统一出口', () => {
  it('所有枚举都有标题和说明；可重试/可改写的才给动作', () => {
    for (const code of Object.values(FAILURE_CODES)) {
      const f = failureFor(code)
      expect(f.code).toBe(code)
      expect(f.title).toBeTruthy()
      expect(f.detail).toBeTruthy()
      if (f.retryable || f.draft) expect(f.actionLabel).toBeTruthy()
    }
  })

  it('超时、工具失败可重试；缺条件和暂无数据不误报可重试', () => {
    expect(failureFor(FAILURE_CODES.timeout).retryable).toBe(true)
    expect(failureFor(FAILURE_CODES.toolFailed).retryable).toBe(true)
    expect(failureFor(FAILURE_CODES.missingContext).retryable).toBe(false)
    expect(failureFor(FAILURE_CODES.dataEmpty).retryable).toBe(false)
  })

  it('从回答与路由推断原因', () => {
    expect(inferFailureCode({ answer: { id: 'help', isEmpty: true } })).toBe(FAILURE_CODES.dataEmpty)
    expect(inferFailureCode({ answer: { id: 'help', clarify: true }, route: 'rule-query' })).toBe(FAILURE_CODES.unparsed)
    expect(inferFailureCode({ answer: { id: 'help' }, route: 'clarify', missing: ['class'] })).toBe(FAILURE_CODES.missingContext)
    expect(inferFailureCode({ answer: { id: 'securityRefusal' } })).toBe(FAILURE_CODES.securityBlocked)
    expect(inferFailureCode({ answer: { id: 'casualFallback' } })).toBe(FAILURE_CODES.casualEmpty)
    expect(inferFailureCode({ answer: { id: 'scores' }, timedOut: true })).toBe(FAILURE_CODES.timeout)
  })

  it('自由对话空回答有独立原因，不再冒充“档位不够”', () => {
    const f = failureFor(FAILURE_CODES.casualEmpty)
    expect(f.title).toBe('这次没答好')
    expect(f.retryable).toBe(false)
    expect(f.draft).toBe(true)
    expect(f.actionLabel).toBe('改一下问题')
  })

  it('超时提示说人话，不出现“时间上限 / 模型部分 / 本机结果”', () => {
    const f = failureFor(FAILURE_CODES.timeout)
    expect(f.title).toBe('这次等得有点久')
    expect(f.detail).toContain('已经查到的数据')
    expect(f.actionLabel).toBe('再试一次')
    expect(`${f.title}${f.detail}`).not.toMatch(/时间上限|模型部分|本机结果/)
  })

  it('档位接不住时让用户缩小问题，不推下载或升级', () => {
    const f = failureFor(FAILURE_CODES.needsStrongerModel)
    expect(f.title).toBe('这次分析没接住')
    expect(f.actionLabel).toBe('改一下问题')
    expect(f.draft).toBe(true)
    expect(f.retryable).toBe(false)
    expect(`${f.title}${f.detail}${f.actionLabel}`).not.toMatch(/下载|升级|模型档位/)
  })

  it('模型未就绪与档位不足分开', () => {
    expect(inferFailureCode({
      answer: { id: 'help', tierGap: true },
      modelState: 'loading'
    })).toBe(FAILURE_CODES.modelNotReady)
    expect(inferFailureCode({
      answer: { id: 'help', tierGap: true },
      modelState: 'ready'
    })).toBe(FAILURE_CODES.needsStrongerModel)
  })

  it('正常回答没有失败原因', () => {
    expect(inferFailureCode({ answer: { id: 'scores' } })).toBe('')
  })
})
