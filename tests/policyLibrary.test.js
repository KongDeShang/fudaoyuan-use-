import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  POLICY_CATEGORIES, POLICY_STATUSES, DEFAULT_POLICY_STATUS, MAX_ATTACH_MB,
  splitTags, joinTags, parseableExt, policyText, policyCitation, policyYear,
  normalizeClauseLabel, splitClauses, splitParagraphs, clauseSegmentsOf, findClauseRange,
  normalizePolicyRecord, normalizeAttachedFile, normalizeParsed,
  hasSearchableText, sizeText, policySourceLabel, policyOriginalUrl,
  CATEGORY_ANY, CATEGORY_UNCLASSIFIED, STATUS_UNMARKED, VERSION_STATE,
  categoryStats, statusCounts, matchCategory, matchStatus, parseQuery,
  recordMatches, searchRecords, groupByTitle, versionSummary, versionWarning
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

  it('标题（书名号）+ 文号 + 页码', () => {
    expect(policyCitation(rec, 3)).toBe('《关于做好学生资助工作的通知》 · 〔2024〕12号 · 第 3 页')
  })

  it('docx / txt 没有页，就不写页码（写「第 0 页」比不写更糟）', () => {
    expect(policyCitation(rec)).toBe('《关于做好学生资助工作的通知》 · 〔2024〕12号')
    expect(policyCitation(rec, null)).not.toContain('页')
    expect(policyCitation(rec, 0)).not.toContain('页')
  })

  it('没有文号时不留一个空的分隔号', () => {
    expect(policyCitation({ title: '某通知' }, 2)).toBe('《某通知》 · 第 2 页')
  })

  it('连标题都没有也说得出口（占位词不加书名号）', () => {
    expect(policyCitation({}, 1)).toBe('（无标题） · 第 1 页')
    expect(policyCitation(null)).toBe('')
  })

  /**
   * 7D 的 AI 出处置「××文件（年份版）第×条」：同一份文件常常有多个版本，
   * 年份是**唯一**能把"引的是哪一版"说清楚的东西。
   */
  describe('带年份与条号（7D 的 AI 出处）', () => {
    it('年份跟在标题里，条号跟在最后', () => {
      const r = { ...rec, date: '2026-09-13' }
      expect(policyCitation(r, 2, { year: true, clause: '第十二条' }))
        .toBe('《关于做好学生资助工作的通知（2026 年版）》 · 〔2024〕12号 · 第 2 页 · 第十二条')
    })

    it('不传 year 时输出逐字不变（老调用方不受影响）', () => {
      expect(policyCitation({ ...rec, date: '2026-09-13' }, 3))
        .toBe('《关于做好学生资助工作的通知》 · 〔2024〕12号 · 第 3 页')
    })

    it('没有条号就不写条号，没有年份就不写年份 —— 都不许编', () => {
      expect(policyCitation({ title: '某通知' }, 1, { year: true, clause: null }))
        .toBe('《某通知》 · 第 1 页')
    })
  })

  /**
   * 10d：归档进来的记录，出处前面还多一截「从哪个源来的 + 哪天发的」。
   *
   * 这一组盯的是**两个字段别串味**：日期是这份文件自己的发布日期（record.date），
   * 原文地址是用户能改的那个（sourceUrl）。串了不会报错，只会让用户拿着一个
   * 对不上的日期、或者一个我们采集时用的列表页地址，去核对原件。
   */
  describe('从哪个源来的（10d 归档件）', () => {
    const feed = {
      title: '关于评选优秀学生干部的通知',
      date: '2026-10-04',
      sourceUrl: 'https://xsc.example.edu.cn/info/1024/1001.htm',
      source: {
        site: '校教务处公告',
        url: 'https://jwc.example.edu.cn/list/1024.htm',
        fetchedAt: '2026-10-05T02:00:00.000Z'
      }
    }

    it('站点名 + 发布日期', () => {
      expect(policySourceLabel(feed)).toBe('校教务处公告 2026-10-04')
    })

    it('日期用的是文件自己的 date，不是 source.fetchedAt（后者是"我们哪天去抓的"）', () => {
      const label = policySourceLabel(feed)
      expect(label).not.toContain('2026-10-05')
      expect(label).not.toContain('T02:00:00')
    })

    it('没有发布日期就只报站点名，不留一个尾随空格', () => {
      expect(policySourceLabel({ ...feed, date: '' })).toBe('校教务处公告')
    })

    it('没有站点名时整句不成立 —— 光一个日期在「来源：」那一格读起来像"日期是来源"', () => {
      expect(policySourceLabel({ ...feed, source: { url: 'https://x/1.htm', fetchedAt: '2026-10-05T02:00:00.000Z' } })).toBe('')
      expect(policySourceLabel({ ...feed, source: { site: '   ' } })).toBe('')
    })

    it('没有 source（手输、导入、竞赛转过来的）→ 空串，出处里少这一截', () => {
      expect(policySourceLabel({ title: '某通知', date: '2026-01-01' })).toBe('')
      expect(policySourceLabel({ source: '校教务处' })).toBe('')   // 串不是对象
      expect(policySourceLabel(null)).toBe('')
    })

    it('原文地址取 sourceUrl，不取 source.url（后者是采集历史）', () => {
      expect(policyOriginalUrl(feed)).toBe('https://xsc.example.edu.cn/info/1024/1001.htm')
      expect(policyOriginalUrl(feed)).not.toContain('list/1024.htm')
    })

    it('原文地址不是 http(s) 就返回空串（javascript: 之类的用户误填）', () => {
      expect(policyOriginalUrl({ sourceUrl: 'javascript:alert(1)' })).toBe('')
      expect(policyOriginalUrl({ sourceUrl: 'www.example.com' })).toBe('')
      expect(policyOriginalUrl({ sourceUrl: '' })).toBe('')
      expect(policyOriginalUrl(null)).toBe('')
    })
  })
})

describe('policyYear：年份只有一个来源，没有就空着', () => {
  it('发布日期优先（记录自己的字段）', () => {
    expect(policyYear({ date: '2026-09-13', docNo: '〔2024〕12号' })).toBe('2026')
  })

  it('没有发布日期时从文号里认（三种括号都认）', () => {
    expect(policyYear({ docNo: '校教〔2024〕12号' })).toBe('2024')
    expect(policyYear({ docNo: '校教[2023]8号' })).toBe('2023')
    expect(policyYear({ docNo: '校教（2022）3号' })).toBe('2022')
    expect(policyYear({ docNo: '2021 年校发 5 号' })).toBe('2021')
  })

  it('认出来的不是一个年份就空着（「第 12 号」不是年份）', () => {
    expect(policyYear({ docNo: '校教发〔12号〕' })).toBe('')
    expect(policyYear({ docNo: '教务处文件' })).toBe('')
    expect(policyYear({})).toBe('')
    expect(policyYear(null)).toBe('')
  })
})

/**
 * 条款切分与定位（批次七 · 7D）。
 *
 * 这一组是 AI 出处与抽屉高亮的**同一份口径**：AI 说"引自第十二条"，抽屉就得
 * 在原文里找到第十二条；两处各写一个正则，迟早有一处认不出「第 12 条」中间
 * 那个空格，表现是"说引自第十二条，点开什么都没高亮"。
 */
describe('条款切分：条号是原文里就有的字', () => {
  it('按「第×条」切开，条号前的引言单独成一段（它不是第零条）', () => {
    const cls = splitClauses('为做好推免工作，特制定本办法。\n第一条 坚持公开公平。\n第二条 申请者须无不及格课程。')
    expect(cls.map(c => c.label)).toEqual(['', '第一条', '第二条'])
    expect(cls[0].text).toContain('特制定本办法')
    expect(cls[1].text).toBe('第一条 坚持公开公平。')
    expect(cls[2].text).toContain('第二条')
  })

  it('中文数字、阿拉伯数字、中间的空格都认，条号归一', () => {
    expect(splitClauses('第 3 条 内容').map(c => c.label)).toEqual(['第3条'])
    expect(splitClauses('第十二条 内容').map(c => c.label)).toEqual(['第十二条'])
    expect(normalizeClauseLabel('第 12 条')).toBe('第12条')
    expect(normalizeClauseLabel('第十二条')).toBe('第十二条')
    expect(normalizeClauseLabel('第十二章')).toBe('')
  })

  it('一个条号都没有 → 空数组（不许把整篇当成"一条"）', () => {
    expect(splitClauses('这是一份没有分条的通知。第二行也是。')).toEqual([])
    expect(splitClauses('')).toEqual([])
    expect(splitClauses(null)).toEqual([])
  })

  it('按空行分段；没有空行就是一段', () => {
    expect(splitParagraphs('第一段\n\n第二段')).toEqual(['第一段', '第二段'])
    expect(splitParagraphs('一整段话')).toEqual(['一整段话'])
  })

  it('一条记录切成**带页码**的条款段', () => {
    const rec = {
      parsed: {
        kind: 'pdf',
        pages: [
          { n: 1, text: '第一条 甲。' },
          { n: 2, text: '第二条 乙。' }
        ]
      }
    }
    expect(clauseSegmentsOf(rec)).toEqual([
      { page: 1, label: '第一条', text: '第一条 甲。' },
      { page: 2, label: '第二条', text: '第二条 乙。' }
    ])
  })

  it('没有条号的一页按段落切，label 为空（出处里就不写条号）', () => {
    const rec = { content: '第一段话。\n\n第二段话。' }
    expect(clauseSegmentsOf(rec)).toEqual([
      { page: null, label: '', text: '第一段话。' },
      { page: null, label: '', text: '第二段话。' }
    ])
  })

  /**
   * 这一条来自渲染层探针真的看到的一幕：一份 PDF 第 1 页只有大标题和一条不打紧的
   * 条文，标题里恰好有「资助」两个字 —— AI 的要点里于是出现了
   * 「· 资助管理办法 / 来源：《资助管理办法（2026 年版）》 · 第 1 页」：
   * 用户问的是资助标准，收回来的却是这份文件自己的名字，占着要点名额，
   * 点开还没有任何条款可高亮（标题不是条款）。
   */
  it('第一个条号之前的那段话不是条款 —— 标题不会被当成要点引出来', () => {
    const rec = { parsed: { kind: 'pdf', pages: [{ n: 1, text: '资助管理办法\n第一条 本办法适用于全日制在校学生。' }] } }
    const segs = clauseSegmentsOf(rec)
    expect(segs.map(s => s.text)).toEqual(['第一条 本办法适用于全日制在校学生。'])
    expect(segs.some(s => s.label === '')).toBe(false)
  })
})

describe('findClauseRange：定位到那一条', () => {
  const text = '第一条 甲。\n第二条 乙。\n第三条 丙。'

  it('按条号定位，范围是**整条**（到下一个条号为止）', () => {
    const r = findClauseRange(text, { label: '第二条' })
    expect(text.slice(r.start, r.end)).toBe('第二条 乙。\n')
  })

  it('最后一条一直到结尾', () => {
    const r = findClauseRange(text, { label: '第三条' })
    expect(text.slice(r.start, r.end)).toBe('第三条 丙。')
  })

  /**
   * AI 引用的条号**就是这里切出来的那个字符串**（`clauseSegmentsOf` → refs → 抽屉），
   * 所以这一条钉的是"同一条记录上两者必然对得上"，包括原文写成「第 2 条」、
   * 中间带空格这种写法 —— 对不上时的症状是"AI 说引自第 2 条，点开什么都没高亮"。
   * 不做中文数字与阿拉伯数字的互转：条号是**原文里就有的字**，转一道就等于改了原文。
   */
  it('切分给的条号回头能定位到自己（跨形态不做互转，同一份原文必然一致）', () => {
    const page = '第一条 甲。\n第 2 条 乙。'
    const seg = splitClauses(page).find(c => c.text.includes('乙'))
    expect(seg.label).toBe('第2条')
    const r = findClauseRange(page, { label: seg.label })
    expect(page.slice(r.start, r.end)).toBe('第 2 条 乙。')
  })

  it('条号找不到时按原文找；两样都找不到返回 null（宁可不高亮，不许乱高亮）', () => {
    expect(findClauseRange(text, { find: '乙' })).toEqual({ start: 11, end: 12 })
    expect(findClauseRange(text, { label: '第九条' })).toBeNull()
    expect(findClauseRange(text, { label: '第九条', find: '没有这段' })).toBeNull()
    expect(findClauseRange('', { label: '第一条' })).toBeNull()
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
    // 7F 之后实现搬进了工厂（policyIpc → recordFilesIpc → docsIpc），
    // 这一环转手不能把"规矩只有一份"转丢：白名单必须还是从 docsIpc 取的，
    // 而且不许在任何一层再抄一份字面量表。
    expect(mainSrc('policyIpc.js')).toMatch(/require\('\.\/recordFilesIpc'\)/)
    const impl = mainSrc('recordFilesIpc.js')
    expect(impl).toMatch(/require\('\.\/docsIpc'\)/)
    expect(impl).toMatch(/isAllowedExt/)
    for (const f of ['policyIpc.js', 'compIpc.js', 'recordFilesIpc.js']) {
      expect(mainSrc(f), `${f} 里抄了一份扩展名表`).not.toMatch(/new Set\(\s*\[\s*'pdf'/)
    }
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

/* ══════════════════ 7B：检索、分类统计、同标题版本归组 ══════════════════
 *
 * 这三件的共同点是**错了不会报错**：搜不到、把两份文件并成一组、把没标过的
 * 当成现行 —— 界面上都长得像正常结果。所以这里把口径钉死。
 */

const rec = (o) => ({ id: '', title: '', category: '', status: '', date: '', tags: '', ...o })

describe('检索：先轻字段，再正文', () => {
  it('多个词之间是「与」—— 搜两个词的人要的是交集，用「或」等于第二个词没输入', () => {
    const a = rec({ id: 'a', title: '学生资助管理办法', content: '家庭经济困难认定工作' })
    const b = rec({ id: 'b', title: '学生资助管理办法', content: '与国家奖学金配套执行' })
    expect(searchRecords([a, b], '资助 认定').map(r => r.id)).toEqual(['a'])
  })

  it('正文也算数（提取出来的原文优先于手打的正文）', () => {
    const parsed = rec({
      id: 'p', title: '通知',
      parsed: { kind: 'pdf', pages: [{ n: 1, text: '第三章 认定程序' }] }
    })
    expect(searchRecords([parsed], '认定程序').map(r => r.id)).toEqual(['p'])
    // 解析过的记录不再看 content —— 前面那个才是用户看到的那份文件
    const conflict = rec({ id: 'c', title: '通知', content: '认定程序', parsed: { kind: 'pdf', pages: [] } })
    expect(policyText(conflict)).toBe('认定程序')
  })

  it('轻字段命中就不去碰正文（正文可能十几万字）', () => {
    const r = rec({ id: 'x', title: '学生资助管理办法' })
    Object.defineProperty(r, 'content', { get() { throw new Error('不该读正文') } })
    expect(recordMatches(r, parseQuery('资助'))).toBe(true)
  })

  it('词切得开全角空格和不换行空格 —— 从 Word 里粘出来的标题就是这两种', () => {
    expect(parseQuery('学生\u3000资助')).toEqual(['学生', '资助'])
    expect(parseQuery('学生\u00a0资助')).toEqual(['学生', '资助'])
  })

  it('大小写不敏感（文号里有字母）', () => {
    const r = rec({ id: 'n', docNo: '教资助〔2024〕3号ABC' })
    expect(recordMatches(r, parseQuery('abc'))).toBe(true)
  })

  it('空关键词返回全部，而且是一份副本（不是返回空）', () => {
    const list = [rec({ id: '1' }), rec({ id: '2' })]
    const out = searchRecords(list, '   ')
    expect(out.map(r => r.id)).toEqual(['1', '2'])
    expect(out).not.toBe(list)
  })
})

describe('分类卡片：份数与现行数分开数', () => {
  const list = [
    rec({ id: '1', category: '学生管理', status: '现行' }),
    rec({ id: '2', category: '学生管理' }),            // 没标过 → 不进"现行数"
    rec({ id: '3', category: '资助政策', status: '已废止' }),
    rec({ id: '4', category: '档案管理' }),            // 不在分类表里的写法
    rec({ id: '5', category: '临时口径' }),
    rec({ id: '6' })                                  // 没写分类
  ]
  const byKey = () => new Map(categoryStats(list).map(s => [s.key, s]))

  it('「现行数」只数用户标过的，没标的不算', () => {
    const s = byKey()
    expect(s.get('学生管理')).toMatchObject({ total: 2, current: 1 })
    expect(s.get('资助政策')).toMatchObject({ total: 1, current: 0 })
  })

  it('零份的分类不出卡片（八个分类七个是 0，第一屏就全是空卡片了）', () => {
    const keys = categoryStats(list).map(s => s.key)
    expect(keys).not.toContain('就业政策')
    expect(keys).not.toContain('心理教育')
    expect(keys).toEqual(['学生管理', '资助政策', '档案管理', '临时口径', ''])
  })

  it('不在分类表里的写法照样出卡片 —— 不出的话那些记录在分类视图里就凭空消失了', () => {
    const s = byKey()
    expect(s.get('档案管理').total).toBe(1)
    expect(s.get('临时口径').total).toBe(1)
  })

  it('没写分类的归到「未分类」，筛选值用哨兵而不是空串', () => {
    const s = byKey()
    expect(s.get('')).toMatchObject({ label: '未分类', value: CATEGORY_UNCLASSIFIED, total: 1 })
  })

  it('未知分类按拼音排、未分类永远在最后', () => {
    const keys = categoryStats(list).map(s => s.key)
    expect(keys.indexOf('档案管理')).toBeLessThan(keys.indexOf('临时口径'))
    expect(keys[keys.length - 1]).toBe('')
  })

  it('空库返回空数组，不返回"全部为 0 的一张表"', () => {
    expect(categoryStats([])).toEqual([])
    expect(categoryStats(undefined)).toEqual([])
  })
})

describe('筛选口径：不筛选、未分类、未标注都不是空串', () => {
  it('不筛选：CATEGORY_ANY 和空串都放行', () => {
    expect(matchCategory({ category: '' }, CATEGORY_ANY)).toBe(true)
    expect(matchCategory({ category: '学生管理' }, CATEGORY_ANY)).toBe(true)
    // ⚠️ 空串在这里 = 「不筛选」，不是「未分类」—— 两者必须用不同的值
    expect(matchCategory({ category: '学生管理' }, '')).toBe(true)
  })

  it('「未分类」只匹配没写分类的', () => {
    expect(matchCategory({ category: '' }, CATEGORY_UNCLASSIFIED)).toBe(true)
    expect(matchCategory({ category: '   ' }, CATEGORY_UNCLASSIFIED)).toBe(true)
    expect(matchCategory({ category: '学生管理' }, CATEGORY_UNCLASSIFIED)).toBe(false)
  })

  it('旧数据分类两边带空白也能选中', () => {
    expect(matchCategory({ category: ' 学生管理 ' }, '学生管理')).toBe(true)
  })

  it('状态「未标注」= 除现行/已废止之外的一切，写错的词也从三档里消失不了', () => {
    expect(matchStatus({ status: '' }, STATUS_UNMARKED)).toBe(true)
    expect(matchStatus({ status: '部分废止' }, STATUS_UNMARKED)).toBe(true)
    expect(matchStatus({ status: '现行' }, STATUS_UNMARKED)).toBe(false)
    expect(matchStatus({ status: '现行' }, '')).toBe(true)
    expect(matchStatus({ status: '已废止' }, '现行')).toBe(false)
  })
})

describe('同标题多版本归组', () => {
  const v = (id, title, date, status = '') => rec({ id, title, date, status })

  it('标题只差空白算同一份', () => {
    const g = groupByTitle([v('1', '学生资助管理办法', '2024-01-01'), v('2', ' 学生资助管理办法 ', '2019-01-01')])
    expect(g).toHaveLength(1)
    expect(g[0].versions.map(r => r.id)).toEqual(['1', '2'])
  })

  it('没写标题的记录各自成组 —— 并成一组等于替它们编出"同一份文件的多个版本"', () => {
    const g = groupByTitle([v('1', '', '2024-01-01'), v('2', '   ', '2023-01-01')])
    expect(g).toHaveLength(2)
    expect(g.every(x => x.titled === false)).toBe(true)
  })

  it('一条都没标现行：currentId 为 null，不许挑一条冒充', () => {
    const g = groupByTitle([v('1', '通知', '2024-01-01'), v('2', '通知', '2019-01-01')])[0]
    expect(g.state).toBe(VERSION_STATE.MISSING)
    expect(g.currentId).toBeNull()
    expect(g.currentCount).toBe(0)
    // 主行只是"日期最新的一条"，不是"现行版"——界面上的话由 versionWarning 说
    expect(g.primary.id).toBe('1')
    expect(versionWarning(g)).toContain('没有标过')
  })

  it('两条都标现行：state=conflict，也把话说出来（数据本身矛盾）', () => {
    const g = groupByTitle([
      v('1', '通知', '2024-01-01', '现行'),
      v('2', '通知', '2019-01-01', '现行')
    ])[0]
    expect(g.state).toBe(VERSION_STATE.CONFLICT)
    expect(g.currentId).toBeNull()
    expect(versionWarning(g)).toContain('2 条都标着')
  })

  it('恰好一条现行：主行显示它，哪怕它不是最新的一版', () => {
    const g = groupByTitle([
      v('1', '通知', '2019-01-01', '现行'),
      v('2', '通知', '2024-01-01', '已废止')
    ])[0]
    expect(g.state).toBe(VERSION_STATE.OK)
    expect(g.primary.id).toBe('1')
    expect(g.currentId).toBe('1')
    expect(g.supersededCount).toBe(1)
    expect(versionWarning(g)).toBe('')
    expect(versionSummary(g)).toBe('同一标题共 2 个版本，其中 1 条已废止')
  })

  it('只有一个版本时不算"版本管理"，warning / summary 都是空串', () => {
    const g = groupByTitle([v('1', '通知', '2024-01-01', '现行')])[0]
    expect(g.state).toBe(VERSION_STATE.SINGLE)
    expect(versionWarning(g)).toBe('')
    expect(versionSummary(g)).toBe('')
  })

  it('组内按日期倒序，没填日期的排最后', () => {
    const g = groupByTitle([
      v('1', '通知', ''), v('2', '通知', '2020-01-01'), v('3', '通知', '2024-01-01')
    ])[0]
    expect(g.versions.map(r => r.id)).toEqual(['3', '2', '1'])
  })

  it('组之间按主行日期倒序', () => {
    const g = groupByTitle([
      v('a', '甲文件', '2020-01-01'), v('b', '乙文件', '2024-01-01'), v('c', '甲文件', '2019-01-01')
    ])
    expect(g.map(x => x.title)).toEqual(['乙文件', '甲文件'])
  })

  it('空数组不炸', () => {
    expect(groupByTitle([])).toEqual([])
    expect(groupByTitle(undefined)).toEqual([])
  })
})

describe('份数汇总：未标注那一档必须能露出来', () => {
  it('现行 + 已废止 + 未标注 = 总数（写错的词也算未标注）', () => {
    const c = statusCounts([
      rec({ status: '现行' }), rec({}), rec({ status: '已废止' }), rec({ status: '部分废止' })
    ])
    expect(c).toEqual({ total: 4, current: 1, repealed: 1, unmarked: 2 })
    expect(c.current + c.repealed + c.unmarked).toBe(c.total)
  })

  it('空库返回四个 0，不返回 undefined', () => {
    expect(statusCounts([])).toEqual({ total: 0, current: 0, repealed: 0, unmarked: 0 })
  })
})

describe('政策页用的是这套逻辑，不是自己又写一遍', () => {
  const vue = fs.readFileSync(path.join(ROOT, 'src/renderer/src/views/Policy.vue'), 'utf-8')

  it('筛选/检索/归组都从 utils/policy 引', () => {
    for (const fn of ['matchCategory(', 'matchStatus(', 'searchRecords(', 'groupByTitle(']) {
      expect(vue).toContain(fn)
    }
  })

  it('「库里一条都没有」和「筛选后一条都不剩」是两句话', () => {
    expect(vue).toContain('暂无政策文件')
    expect(vue).toContain('没有匹配的政策')
    // 后一种必须说得出是被什么条件筛掉的
    expect(vue).toContain('filterDesc')
  })

  it('折叠版本时仍说出"还有别的版本"（折叠不许变成"没有"）', () => {
    expect(vue).toContain('versionSummary(g)')
    expect(vue).toContain('展开另外')
  })
})
