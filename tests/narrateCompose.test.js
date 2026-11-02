import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 批 2（2026-11-03）：姓名占位符 + 撰写模式的叙述层验收。
 *
 * 换掉的仍然只有"真正去生成"那一脚（llmClient），并且**抓包**：mock 的
 * llmGenerate 把收到的 prompt 记到 globalThis.__lastPrompt —— 「真名不进 prompt」
 * 是这一批的隐私红线，必须对着证据断言，不能靠"代码看起来对"。
 *
 * 每个用例用不同的结论：narrate.js 按结论原文做内存缓存，共用一句话第二个用例
 * 会吃到第一个的缓存。
 */

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => ({ state: 'ready' }),
  llmLoad: async () => ({ ok: true }),
  llmGenerate: async (prompt) => {
    globalThis.__lastPrompt = String(prompt || '')
    return { ok: true, text: globalThis.__gen }
  }
}))

import {
  narrateConclusionStream,
  anonymizeNames,
  restoreNames,
  buildNarratePrompt
} from '../src/renderer/src/utils/ai/narrate'

beforeEach(() => { globalThis.__gen = ''; globalThis.__lastPrompt = '' })

const run = (conclusion, generated, opts) => {
  globalThis.__gen = generated
  return narrateConclusionStream(conclusion, opts)
}

/* ────────────────── 纯函数：占位符化 / 回填 ────────────────── */

describe('anonymizeNames / restoreNames（纯函数）', () => {
  it('只对文本里实际出现的名字编号，未出现的不占位', () => {
    const { text, mapping } = anonymizeNames('张伟缺勤 3 次。', ['张伟', '李四', '王五'])
    expect(text).toBe('{{s1}}缺勤 3 次。')
    expect(mapping).toEqual({ 张伟: '{{s1}}' })
  })

  it('长名优先：张伟杰不被张伟吃掉前缀', () => {
    // 编号按名单长度降序（张伟杰先拿到 {{s1}}），与文本出现顺序无关——
    // 顺序只服务一件事：替换时长名在前，短名不会吃掉长名的前缀。
    const { text, mapping } = anonymizeNames('张伟和张伟杰都缺勤。', ['张伟', '张伟杰'])
    expect(text).toBe('{{s2}}和{{s1}}都缺勤。')
    expect(mapping['张伟杰']).toBe('{{s1}}')
    expect(mapping['张伟']).toBe('{{s2}}')
    expect(restoreNames(text, mapping).text).toBe('张伟和张伟杰都缺勤。')
  })

  it('同名多次出现共用一个占位符，回填后一致', () => {
    const { text, mapping } = anonymizeNames('张伟缺勤，张伟补签。', ['张伟'])
    expect(text).toBe('{{s1}}缺勤，{{s1}}补签。')
    expect(mapping).toEqual({ 张伟: '{{s1}}' })
  })

  it('单字名与空名不参与（打码后无法辨认 / 占位无意义）', () => {
    const { text, mapping } = anonymizeNames('王强与李四。', ['王', '', '  ', '李四'])
    expect(mapping).toEqual({ 李四: '{{s1}}' })
    expect(text).toBe('王强与{{s1}}。')
  })

  it('回填后残留的 {{sK}} 会被报出（模型改写了标记）', () => {
    const r = restoreNames('{{s1}}与{{s9}}并列。', { 张伟: '{{s1}}' })
    expect(r.text).toBe('张伟与{{s9}}并列。')
    expect(r.unresolved).toBe(1)
  })

  it('名字在替换后不会与其它名字碰撞（占位符不含中文）', () => {
    const { text } = anonymizeNames('李四。', ['李四', '李'])
    // 单字「李」被长度过滤挡住，不会把 {{s1}} 里的字吃掉
    expect(text).toBe('{{s1}}。')
  })
})

/* ────────────────── 集成：真名不进 prompt（隐私红线） ────────────────── */

describe('集成：含姓名结论的占位符化路径', () => {
  it('prompt 里只有 {{s1}}，没有真名；成品里回填真名', async () => {
    const r = await run(
      '张伟本月缺勤 3 次，已有 2 次谈话。',
      '{{s1}}本月缺勤 3 次，已安排过 2 次谈话。',
      { names: ['张伟', '李四'] }
    )
    expect(r.mode).toBe('local')
    expect(r.text).toContain('张伟')
    expect(globalThis.__lastPrompt).not.toContain('张伟')
    expect(globalThis.__lastPrompt).toContain('{{s1}}')
    // 撰写模式的指令随占位符出现而出现
    expect(globalThis.__lastPrompt).toContain('{{s1}}、{{s2}}')
  })

  it('模型丢了占位符（换成"该同学"）→ name-dropped 回退', async () => {
    const r = await run(
      '王芳本周迟到 2 次。',
      '该同学本周迟到 2 次。',
      { names: ['王芳'] }
    )
    expect(r.mode).toBe('fallback')
    expect(r.reason).toBe('name-dropped')
  })

  it('模型改写标记（{{s9}} 映射外）→ placeholder-unresolved 回退', async () => {
    const r = await run(
      '陈明缺勤 4 次。',
      '{{s9}}缺勤 4 次。',
      { names: ['陈明'] }
    )
    expect(r.mode).toBe('fallback')
    expect(r.reason).toBe('placeholder-unresolved')
  })

  it('模型带出了名单里、本次没问到的学生 → entity-mismatch 回退', async () => {
    const r = await run(
      '周琳缺勤 5 次。',
      '{{s1}}和吴岚一起缺勤 5 次。',
      { names: ['周琳', '吴岚'] }
    )
    expect(r.mode).toBe('fallback')
    expect(r.reason).toBe('entity-mismatch')
  })

  it('数字被改 → number-mismatch 回退（旧护栏在新路径继续生效）', async () => {
    // 句子要够长：短句会先被 shape-empty（过短）拦下，测不到数字核对这一层
    const r = await run(
      '郑楠本月累计缺勤 3 次，班主任已提醒补课。',
      '{{s1}}本月累计缺勤 6 次，班主任已提醒补课。',
      { names: ['郑楠'] }
    )
    expect(r.mode).toBe('fallback')
    expect(r.reason).toBe('number-mismatch')
  })

  it('不含姓名的结论 + 名单：真名不出现，实体核对静默（正常通过）', async () => {
    const r = await run('本班本月共缺勤 32 人次。', '本班这个月合计缺勤 32 人次。', {
      names: ['赵一', '钱二']
    })
    expect(r.mode).toBe('local')
    expect(r.text).toContain('32')
  })

  it('不传 names：与旧行为一致（不占位符化，prompt 含原文）', async () => {
    const r = await run('本班共 15 人次谈话。', '本班一共完成了 15 人次谈话。')
    expect(r.mode).toBe('local')
    expect(globalThis.__lastPrompt).toContain('本班共 15 人次谈话。')
    expect(globalThis.__lastPrompt).not.toContain('{{s')
  })
})

/* ────────────────── 撰写模式 prompt 本身 ────────────────── */

describe('buildNarratePrompt（撰写模式）', () => {
  it('允许组织语言，不再要求"逐条复述"', () => {
    const p = buildNarratePrompt('缺勤 3 次。')
    expect(p).toContain('撰写')
    expect(p).toContain('合并要点')
    expect(p).not.toContain('逐条复述')
  })

  it('hasNames 才给占位符指令', () => {
    expect(buildNarratePrompt('x。', { hasNames: true })).toContain('{{s1}}、{{s2}}')
    expect(buildNarratePrompt('x。', { hasNames: false })).not.toContain('{{s1}}')
  })
})
