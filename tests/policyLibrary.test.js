import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  POLICY_CATEGORIES, POLICY_STATUSES, DEFAULT_POLICY_STATUS, MAX_ATTACH_MB,
  splitTags, joinTags, parseableExt, policyText, policyCitation,
  normalizePolicyRecord, normalizeAttachedFile, normalizeParsed,
  hasSearchableText, sizeText
} from '../src/renderer/src/utils/policy'

/**
 * 政策文件库的字段口径（批次七 · 7A）。
 *
 * 与 tests/policy.test.js 不是一回事：那个测的是 AI 里那份**写死的制度知识库**
 * （utils/ai/policy.js），这个测的是**用户自己存进来的政策文件**。
 * 两者会在 7D 合到一起（问答带出处），但出处只能来自这里 —— 所以这一组
 * 的重点是**别替用户下判断**：没标过的状态就是空的，提不出正文就是空的。
 * 一个编出来的「现行」和一个编出来的页码，进了 7D 就会变成一句看着有依据、
 * 实际没依据的回答，那比答不出来糟得多。
 */

const ROOT = path.resolve(__dirname, '..')
const mainSrc = (f) => fs.readFileSync(path.join(ROOT, 'src', 'main', f), 'utf-8')

describe('状态与分类', () => {
  it('状态只有现行/已废止两档', () => {
    expect(POLICY_STATUSES).toEqual(['现行', '已废止'])
  })

  it('新建时默认现行（用户刚点下按钮时的意思），但**没标过的旧记录不许被盖上章**', () => {
    expect(DEFAULT_POLICY_STATUS).toBe('现行')
    expect(normalizePolicyRecord({ title: '旧记录' }).status).toBe('')
    expect(normalizePolicyRecord({ title: 'x', status: '已废止' }).status).toBe('已废止')
  })

  it('不认识的状态值退成空，而不是照抄一个下游不认识的词', () => {
    expect(normalizePolicyRecord({ title: 'x', status: '部分废止' }).status).toBe('')
  })

  it('分类表里没有空串，筛选下拉不会多出一个空白选项', () => {
    expect(POLICY_CATEGORIES.length).toBeGreaterThan(0)
    expect(POLICY_CATEGORIES.every(c => typeof c === 'string' && c.trim())).toBe(true)
  })
})

describe('标签：空白是内容的一部分', () => {
  it('「教育部 2024」是一个标签，不是两个', () => {
    expect(splitTags('教育部 2024')).toEqual(['教育部 2024'])
  })

  it('顿号与中英文逗号都算分隔符，空项丢掉', () => {
    expect(splitTags('资助、就 业，心理,教学')).toEqual(['资助', '就 业', '心理', '教学'])
    expect(splitTags('  、， ')).toEqual([])
    expect(splitTags('')).toEqual([])
    expect(splitTags(null)).toEqual([])
  })

  it('拼回去用顿号（存储格式只有一种）', () => {
    expect(joinTags(['a', 'b'])).toBe('a、b')
    expect(joinTags(['a', null, '', 'b'])).toBe('a、b')
  })

  it('是数组的 tags 也收得下（手改过的备份）', () => {
    expect(normalizePolicyRecord({ tags: ['甲', '乙'] }).tags).toBe('甲、乙')
    expect(normalizePolicyRecord({ tags: '甲、乙' }).tags).toBe('甲、乙')
    expect(normalizePolicyRecord({ tags: undefined }).tags).toBe('')
  })
})

describe('可检索正文', () => {
  const withPages = {
    parsed: { kind: 'pdf', pages: [{ n: 1, text: '第一条 本办法适用于' }, { n: 2, text: '第二条 资助标准' }] },
    content: '手打的正文'
  }

  it('优先用解析出来的原文', () => {
    expect(policyText(withPages)).toContain('第一条')
    expect(policyText(withPages)).toContain('第二条')
    expect(policyText(withPages)).not.toContain('手打的正文')
  })

  it('没有解析结果时退回手打的「正文」', () => {
    expect(policyText({ content: '手打的正文' })).toBe('手打的正文')
  })

  it('两份都没有就是空串 —— 不许拿摘要顶上（摘要不是原文，链到它当出处就是假的）', () => {
    expect(policyText({ summary: '摘要而已' })).toBe('')
    expect(policyText(null)).toBe('')
    expect(hasSearchableText({ summary: '摘要而已' })).toBe(false)
    expect(hasSearchableText(withPages)).toBe(true)
  })

  it('只有空白也算没有', () => {
    expect(hasSearchableText({ content: '   \n  ' })).toBe(false)
  })
})

describe('出处怎么拼', () => {
  const rec = { title: '关于做好学生资助工作的通知', docNo: '〔2024〕12号' }

  it('标题 + 文号 + 页码', () => {
    expect(policyCitation(rec, 3)).toBe('关于做好学生资助工作的通知 · 〔2024〕12号 · 第 3 页')
  })

  it('docx / txt 没有页，就不写页码（写「第 0 页」比不写更糟）', () => {
    expect(policyCitation(rec)).toBe('关于做好学生资助工作的通知 · 〔2024〕12号')
    expect(policyCitation(rec, null)).not.toContain('页')
    expect(policyCitation(rec, 0)).not.toContain('页')
  })

  it('没有文号时不留一个空的分隔号', () => {
    expect(policyCitation({ title: '某通知' }, 2)).toBe('某通知 · 第 2 页')
  })

  it('连标题都没有也说得出口', () => {
    expect(policyCitation({}, 1)).toBe('（无标题） · 第 1 页')
    expect(policyCitation(null)).toBe('')
  })
})

describe('normalizeParsed：解析过但没提出字，和从没解析过是两件事', () => {
  it('kind 在、页为空 → 仍然返回一份结果（扫描件 PDF 就是这种）', () => {
    const r = normalizeParsed({ kind: 'pdf', pages: [], chars: 0, note: '多半是扫描件' })
    expect(r).not.toBeNull()
    expect(r.pages).toEqual([])
    expect(r.chars).toBe(0)
    expect(r.note).toBe('多半是扫描件')
  })

  it('没有 kind 才当作「没解析过」', () => {
    expect(normalizeParsed(null)).toBeNull()
    expect(normalizeParsed({ pages: [{ n: 1, text: 'x' }] })).toBeNull()
    expect(normalizeParsed({ kind: '' })).toBeNull()
  })

  it('缺 chars 时按页正文长度算出来，而不是留一个 0', () => {
    const r = normalizeParsed({ kind: 'text', pages: [{ n: null, text: 'abc' }, { n: null, text: 'de' }] })
    expect(r.chars).toBe(5)
  })

  it('页序号缺省是 null（没有页的格式），不是 0', () => {
    const r = normalizeParsed({ kind: 'docx', pages: [{ text: '正文' }] })
    expect(r.pages[0].n).toBeNull()
  })

  it('非字符串的页正文被丢掉，不会进到检索里', () => {
    const r = normalizeParsed({ kind: 'pdf', pages: [{ n: 1, text: 'ok' }, { n: 2, text: 123 }, null] })
    expect(r.pages).toHaveLength(1)
  })
})

describe('附件引用', () => {
  it('没有 storedName 就不是一份能用的附件引用', () => {
    expect(normalizeAttachedFile(null)).toBeNull()
    expect(normalizeAttachedFile({ name: '通知.pdf' })).toBeNull()
    expect(normalizeAttachedFile({ name: '通知.pdf', storedName: '' })).toBeNull()
  })

  it('缺 name 时退回 storedName，界面上不会出现一行空白', () => {
    expect(normalizeAttachedFile({ storedName: 'abc-通知.pdf' }).name).toBe('abc-通知.pdf')
  })

  it('体积不是数字时归 0，而不是 NaN 渗到界面上', () => {
    expect(normalizeAttachedFile({ storedName: 'a.pdf', size: '很大' }).size).toBe(0)
  })
})

describe('体积极限与主进程必须是同一个数', () => {
  it('MAX_ATTACH_MB 对得上 docsIpc 的 MAX_BYTES', () => {
    const src = mainSrc('docsIpc.js')
    const m = src.match(/const MAX_BYTES = (\d+) \* 1024 \* 1024/)
    expect(m, 'docsIpc.js 里没找到 MAX_BYTES 的定义，这个测试的锚点失效了').toBeTruthy()
    expect(Number(m[1])).toBe(MAX_ATTACH_MB)
  })

  it('附件用的是 docsIpc 那份白名单，不是自己抄的一份', () => {
    const src = mainSrc('policyIpc.js')
    expect(src).toMatch(/require\('\.\/docsIpc'\)/)
    expect(src).not.toMatch(/new Set\(\s*\[\s*'pdf'/)
  })
})

describe('parseableExt / sizeText', () => {
  it('能提正文的就四种，大写扩展名也认', () => {
    for (const n of ['a.pdf', 'a.docx', 'a.txt', 'a.md', 'A.PDF', 'a.Docx']) {
      expect(parseableExt(n), n).toBe(true)
    }
    // .doc 是老式二进制，mammoth 读不了 —— 假装能读只会给用户一份空正文
    for (const n of ['a.doc', 'a.jpg', 'a.zip', 'a', 'a.xlsx']) {
      expect(parseableExt(n), n).toBe(false)
    }
  })

  it('体积文案三档都对得上', () => {
    expect(sizeText(0)).toBe('0 B')
    expect(sizeText(1023)).toBe('1023 B')
    expect(sizeText(2048)).toBe('2 KB')
    expect(sizeText(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})

describe('normalizePolicyRecord 只补空，不改用户填过的值', () => {
  it('已有的值原样留着，缺的键补空，不认识的键也不丢', () => {
    const r = normalizePolicyRecord({ id: 'pol1', title: '标题', tags: '甲、乙', notes: '备注', custom: '自定义字段' })
    expect(r.title).toBe('标题')
    expect(r.tags).toBe('甲、乙')
    expect(r.notes).toBe('备注')
    // 归一化不是"按新 schema 重建一条"，未知键照样带过去
    expect(r.custom).toBe('自定义字段')
    expect(r.effectiveDate).toBe('')
    expect(r.sourceUrl).toBe('')
    expect(r.file).toBeNull()
    expect(r.parsed).toBeNull()
  })

  it('传进来不是对象也不炸', () => {
    expect(normalizePolicyRecord(null).title).toBe('')
    expect(normalizePolicyRecord('x').title).toBe('')
  })
})
