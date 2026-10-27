import { describe, it, expect } from 'vitest'
import { routeQuestion } from '../src/renderer/src/ai-core/router.js'
import { makeStore } from './fixtures/aiStore'

const store = makeStore()

function route(q, ctx = {}, history = []) {
  return routeQuestion(q, { store, context: ctx, history })
}

describe('A-5 多轮收尾语与代词路由', () => {
  it('收尾语在追问后仍走 answer，不再被当成查询', () => {
    for (const q of ['先不用了', '好的，谢谢', '好的，先这样', '先这样吧', '不用了']) {
      const r = route(q, { studentName: '张伟' })
      expect(r.route).toBe('answer')
    }
  })

  it('裸谢谢与带前缀谢谢都识别为答谢', () => {
    expect(route('谢谢').intent).toBe('thanks')
    expect(route('好的，谢谢', { studentName: '张伟' }).intent).toBe('thanks')
  })

  it('上下文里的学生能承接代词', () => {
    const r = route('他最近谈过话吗', { studentName: '张伟' })
    expect(r.route).toBe('rule-query')
    expect(r.objects.student).toBe('张伟')
  })

  it('上下文没有学生时，用会话里最近提到的学生承接代词', () => {
    const r = route('他最近谈过话吗', { className: '计算机1班' }, [
      { role: 'user', content: '张伟的电话' }
    ])
    expect(r.route).toBe('rule-query')
    expect(r.objects.student).toBe('张伟')
  })

  it('没有可承接的学生时仍然澄清', () => {
    const r = route('他最近谈过话吗', { className: '计算机1班' })
    expect(r.route).toBe('clarify')
  })

  it('查询句尾的礼貌词不被误判为纯收尾', () => {
    const r = route('查一下张伟的成绩，谢谢')
    expect(r.route).toBe('rule-query')
  })
})
