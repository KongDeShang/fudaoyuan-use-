import { describe, it, expect } from 'vitest'
import {
  POLICY_SYNONYM_GROUPS, synonymsOf, detectSynonymsOf, expandPolicyQuery
} from '../src/renderer/src/utils/policySynonyms.js'
import { searchRecords, recordMatches, parseQuery } from '../src/renderer/src/utils/policy'

/**
 * 政策检索的同义词层（第 4 期 · RAG 第一档）。
 *
 * 两条要钉住的：**组内或、组间与**（不能悄悄把「与」改成「或」，那等于第二个词白搜），
 * 以及中文整句（不带空格）也能搜到东西 —— 这本来就是用户最自然的问法。
 */

const rec = (o) => ({ id: '', title: '', category: '', status: '', date: '', tags: '', ...o })

describe('同义词表本身', () => {
  it('一个词只能属于一组（分属两组时的行为是「同时要求两个概念」，那一定不是用户的意思）', () => {
    const seen = new Map()
    for (const g of POLICY_SYNONYM_GROUPS) {
      for (const w of g.words) {
        expect(seen.has(w), w + ' 同时出现在 ' + seen.get(w) + ' 与 ' + g.words[0]).toBe(false)
        seen.set(w, g.words[0])
      }
    }
  })
  it('组内没有重复、也没有空串', () => {
    for (const g of POLICY_SYNONYM_GROUPS) {
      expect(new Set(g.words).size, g.words[0]).toBe(g.words.length)
      expect(g.words.every(w => typeof w === 'string' && w.trim() === w && w), g.words[0]).toBe(true)
    }
  })
  it('资助与评优**刻意不同组**（困难帮扶与奖励评优是两套文件）', () => {
    expect(synonymsOf('助学金')).toContain('资助')
    expect(synonymsOf('助学金')).not.toContain('奖学金')
    expect(synonymsOf('奖学金')).toContain('评优')
  })
  it('synonymsOf：认识的给整组，不认识的给 null', () => {
    expect(synonymsOf('挂科')).toContain('学业预警')
    expect(synonymsOf('完全没这个词')).toBe(null)
    expect(synonymsOf('')).toBe(null)
  })
})

describe('expandPolicyQuery', () => {
  it('命中整组的词 → 变成概念，不再要求字面命中', () => {
    const q = expandPolicyQuery('挂科')
    expect(q.concepts).toHaveLength(1)
    expect(q.concepts[0]).toContain('学业预警')
    expect(q.required).toEqual([])
  })
  it('中文整句（不带空格）也能抽出概念 —— 这是最自然的问法', () => {
    const q = expandPolicyQuery('学生挂科怎么办')
    expect(q.concepts).toHaveLength(1)
    expect(q.required).toEqual([])
  })
  it('没被概念覆盖的词仍然要字面命中（组间是「与」）', () => {
    const q = expandPolicyQuery('资助 认定')
    expect(q.concepts).toHaveLength(1)
    expect(q.required).toEqual(['认定'])
  })
  it('两个概念都要满足', () => {
    const q = expandPolicyQuery('挂科 心理')
    expect(q.concepts).toHaveLength(2)
  })
  it('**文号照旧字面搜**：含数字/字母的查询不参与概念吸收', () => {
    const q = expandPolicyQuery('教资助〔2024〕3号')
    expect(q.required).toEqual(['教资助〔2024〕3号'])
    expect(q.concepts).toHaveLength(1)   // 概念也认；两者是「与」的关系
  })
  it('空查询：什么都不要求', () => {
    expect(expandPolicyQuery('   ')).toEqual({ terms: [], required: [], concepts: [] })
    expect(expandPolicyQuery('')).toEqual({ terms: [], required: [], concepts: [] })
  })
  it('接已经切好的词表（recordMatches 传的就是词表）', () => {
    const q = expandPolicyQuery(parseQuery('挂科 心理'))
    expect(q.concepts).toHaveLength(2)
  })
})

describe('端到端：检索真的能用口语词搜到官方写法', () => {
  const guake = rec({ id: 'g', title: '学业预警管理办法', content: '第一条 为加强学风建设' })
  const zizhu = rec({ id: 'z', title: '家庭经济困难学生认定办法', content: '助学金评定' })
  const ban = rec({ id: 'b', title: '学生管理规定', content: '其它内容' })
  const list = [guake, zizhu, ban]

  it('搜「挂科」能找到《学业预警管理办法》（官方文件里不写挂科）', () => {
    expect(searchRecords(list, '挂科').map(r => r.id)).toEqual(['g'])
  })
  it('搜「学生挂科怎么办」（整句、不带空格）同样能找到', () => {
    expect(searchRecords(list, '学生挂科怎么办').map(r => r.id)).toEqual(['g'])
  })
  it('搜「助学金」能找到《家庭经济困难学生认定办法》', () => {
    expect(searchRecords(list, '助学金').map(r => r.id)).toEqual(['z'])
  })
  it('**回归**：多个词之间仍是「与」—— 只有「认定」没有资助概念的不算命中', () => {
    const only = rec({ id: 'o', title: '认定程序说明' })
    expect(searchRecords([only], '资助 认定')).toEqual([])
  })
  it('**回归**：轻字段命中就不碰正文（正文可能十几万字）', () => {
    const r = rec({ id: 'x', title: '学生资助管理办法' })
    Object.defineProperty(r, 'content', { get () { throw new Error('不该读正文') } })
    expect(recordMatches(r, parseQuery('资助'))).toBe(true)
  })
  it('搜不到的时候就是搜不到（不硬凑）', () => {
    expect(searchRecords(list, '食堂饭菜')).toEqual([])
  })
})

describe('文号查询不能被概念放大', () => {
  it('搜文号只命中带这个文号的那一份', () => {
    const a = rec({ id: 'a', title: '家庭经济困难学生认定办法', docNo: '教资助〔2024〕3号' })
    const b = rec({ id: 'b', title: '助学金评定细则', docNo: '教资助〔2023〕8号' })
    expect(searchRecords([a, b], '教资助〔2024〕3号').map(r => r.id)).toEqual(['a'])
  })
})

describe('一组只装同一个主题的词（否则会互相带偏）', () => {
  it('学业预警与补考重修**分成两组**：问预警时不该把「免修/缓考」当检索词', () => {
    expect(synonymsOf('挂科')).toContain('学业预警')
    expect(synonymsOf('挂科')).not.toContain('免修')
    expect(synonymsOf('重修')).toContain('补考')
    expect(synonymsOf('重修')).not.toContain('学业预警')
  })
})

describe('detect: false 的组只用于检索，不用于判定主题', () => {
  it('就业/保研不算互为同义（问「就业政策」不能被认成在问推免）', () => {
    // 检索时它们仍各自成组（保研 ↔ 推免，就业 ↔ 求职）；
    // 但两组的「在问哪件事」都不许拿同义词去顶替
    expect(synonymsOf('保研')).toContain('推免')
    expect(synonymsOf('保研')).not.toContain('就业')
    expect(detectSynonymsOf('保研')).toBe(null)
    expect(detectSynonymsOf('就业')).toBe(null)
  })
  it('普通组照常参与判定', () => {
    expect(detectSynonymsOf('挂科')).toContain('学业预警')
    expect(detectSynonymsOf('完全没这个词')).toBe(null)
  })
})

describe('4b：口语说法也能被认成政策主题（AI 政策问答这一路）', () => {
  it('「挂科了怎么办」→ 认成学业预警主题，并把官方写法带进检索词', async () => {
    const { detectPolicyTopics, extractPolicyAsk } = await import('../src/renderer/src/utils/ai/policyLibrary.js')
    expect(detectPolicyTopics('挂科了怎么办').map(t => t.id)).toContain('warn')
    const ask = extractPolicyAsk('挂科了怎么办')
    expect(ask).not.toBe(null)
    expect(ask.words).toContain('学业预警')   // 库里那份文件写的是《学业预警管理办法》
  })
  it('**回归**：原词直接命中时不做无差别扩张（问学业预警不该混进免修/缓考）', async () => {
    const { extractPolicyAsk } = await import('../src/renderer/src/utils/ai/policyLibrary.js')
    const ask = extractPolicyAsk('学业预警标准是什么')
    expect(ask.words).not.toContain('免修')
    expect(ask.words).not.toContain('缓考')
  })
})
