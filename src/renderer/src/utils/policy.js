/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 政策文件库的**字段与口径**（批次七 · 7A）。
 *
 * 这个文件存在的理由是 7D：政策问答要「带出处」，出处必须是**记录里的真字段**，
 * 不能是回答的时候现编一个「第二页写着」。所以字段名、状态的取值、正文怎么取、
 * 出处怎么拼，全部只在这里定义一次 —— 列表页、导入弹窗、检索、AI 引用都读它。
 *
 * 已有数据（7A 之前建的 policy 记录）只有 title/category/issuer/docNo/date/
 * summary/content/notes。下面这些函数一律**只读不补**：不给旧记录安一个它本来
 * 没有的状态，缺什么就是空什么，界面显示「未标注」。
 */
/**
 * 一条政策记录的字段形状（这一层只读不补：缺什么就是空什么，界面上显示「未标注」）。
 * 列全之后，`record.title` 这类取值才不再被当成「在 object 上乱取属性」。
 * @typedef {{id?:string, title?:string, docNo?:string, issuer?:string, category?:string,
 *   status?:string, date?:string, summary?:string, notes?:string, tags?:string,
 *   content?:string, parsed?:object, attachments?:Array<any>}} PolicyRecord
 */

import { splitTokens, joinTokens } from './nameList'
// 「这个地址能不能放进链接」的判定只有一处（safeUrl），出处里给的原文地址
// 与列表页上的外链必须是同一套口径 —— 两套的话，会出现"列表里点得开、
// AI 的出处里点不开"这种没人查得出来的差别。
import { safeUrl } from './safeUrl'
// 同义词/概念展开（第 4 期）：把「挂科」这类口语词接到官方写法上。
// 数据与展开规则都在 policySynonyms，避免检索口径在这一层又长出一份。
import { expandPolicyQuery } from './policySynonyms'
// 扩展名的取法只有 docParser 那一份（它本来就是"认文件类型"的地方）。
// 这里自己再写一个正则的话，"哪些扩展名算 PDF"迟早会有两种答案。
import { extOf } from './docParser'

/**
 * 分类。原先写死在 views/Policy.vue 里，政策页的分类卡片视图要用同一份，
 * 所以搬到这儿 —— 两份各写一份，迟早会在某一处多出一个分类。
 */
export const POLICY_CATEGORIES = [
  '学生管理', '资助政策', '就业政策', '心理教育', '安全稳定', '党团建设', '教学管理', '其他'
]

/**
 * 状态。空串 = **未标注**，不是「现行」。
 *
 * 旧记录没有这个字段，界面上必须能和「现行」区分开：给一批来历不明的政策盖上
 * 「现行」的章，等于替用户做了一个他没做过的判断，而「现行优先」的排序
 * 又会拿它去排。宁可显示「未标注」。
 */
export const POLICY_STATUSES = ['现行', '已废止']

/** 新记录默认状态：用户自己新建时，说「现行」是他刚点下这个按钮时的意思 */
export const DEFAULT_POLICY_STATUS = '现行'

/**
 * 标签的读写走 utils/nameList.js 的 splitTokens/joinTokens —— **只按标点分、
 * 不切空白**（标签里「教育部 2024」的空格是内容）。这里不再写一份正则，
 * 分隔符一旦有两份定义，迟早会有一处不认另一种写法。
 *
 * 注意下面这行 `export ... from` **不会**在本模块里建出 joinTags 这个名字，
 * 所以模块内部用的是 import 进来的 joinTokens。
 */
export { splitTokens as splitTags, joinTokens as joinTags } from './nameList'

/**
 * 能从文件里提出正文的类型。
 *
 * 其余扩展名（.doc 老式二进制、图片、压缩包…）**允许附到记录上**，只是提不出
 * 文字 —— 附件字段与解析能力是两件事，附件走 docsIpc 的白名单，解析只认这四种。
 * 图片 OCR 还没接（见 docParser.js），别在这里假装它能提。
 */
export const PARSEABLE_EXT = ['pdf', 'docx', 'txt', 'md']

/** @param {any} name */
export function parseableExt(name) {
  return PARSEABLE_EXT.includes(extOf(name))
}

/**
 * 详情抽屉里怎么显示这份附件（批次七 · 7C）。**这是"预览能力"的唯一口径。**
 *
 *   'pdf'   用 pdfjs 画进 canvas
 *   'image' 塞进 blob: 的 <img>（生产 CSP 的 img-src 本来就放行 blob:）
 *   'text'  显示已提取出来的正文（docx/txt/md —— 提取过的记录才有）
 *   'none'  这一版不内嵌预览（老式 Office 二进制、压缩包、以及**我们提不出正文、
 *           浏览器也画不出来的那些**）
 *
 * 有两个地方是刻意不在里面的：
 *   · **.tif/.tiff 不算 image** —— 它确实是图片，但 Chromium 画不出来。
 *     归进 image 的话，用户会看到一个永远加载失败的空框，还以为是文件坏了。
 *   · **.doc/.rtf/.csv 不算 text** —— 它们也是"能看到字"的类型，但这一版
 *     没有提取它们的解析器（见 PARSEABLE_EXT）。归进 text 的话，抽屉里那个
 *     「提取正文」按钮点下去必然失败 —— 一个只会报错的按钮比没有按钮更糟。
 */
const PREVIEW_IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp']
const PREVIEW_TEXT_EXT = ['docx', 'txt', 'md']

/** @param {any} name */
export function previewKind(name) {
  const ext = extOf(name)
  if (ext === 'pdf') return 'pdf'
  if (PREVIEW_IMAGE_EXT.includes(ext)) return 'image'
  if (PREVIEW_TEXT_EXT.includes(ext)) return 'text'
  return 'none'
}

/**
 * 附件体积上限（MB）。这个数**必须**与 main/docsIpc.js 的 MAX_BYTES 一致 ——
 * 渲染层先拦一道只是为了少传 64MB 过去再被拒，主进程那道才是真的闸门。
 * tests/policy.test.js 直接读主进程源码比这个数，两处对不上就红。
 */
export const MAX_ATTACH_MB = 64

/**
 * 一条政策记录里的**分页正文**：[{n, text}]。解析出来的原文优先，其次手打的「正文」
 * （手打的那份没有页的概念，n 为 null）。
 *
 * 详情抽屉要按页显示、出处要写「第几页」，都得知道页边界 —— 所以取正文这件事
 * 定义在**页**这一层，`policyText` 只是把它拼起来。反过来（先拼成一整段、
 * 再想按页切开）就再也切不回去了。
 *
 * 「优先用解析出来的」有个前提：**解析结果里得真的有字**。扫描件 PDF 解析成功、
 * 一个字都没有，那时用户手打的「正文」才是这条记录唯一的正文 —— 有字才算有原文，
 * 空页不算。
 */
/** @param {any} record */
export function policyPages(record) {
  if (!record) return []
  const raw = record.parsed && Array.isArray(record.parsed.pages) ? record.parsed.pages : null
  const pages = raw
    ? raw.filter((/** @type {any} */ p) => p && typeof p.text === 'string' && p.text)
      .map((/** @type {any} */ p) => ({ n: p.n == null ? null : Number(p.n), text: p.text }))
    : []
  if (pages.length) return pages
  const content = typeof record.content === 'string' ? record.content : ''
  return content ? [{ n: null, text: content }] : []
}

/**
 * 一条政策记录里的**可检索正文**（各页拼起来）。
 *
 * 空串意味着「这份记录还没有可用正文」—— 调用方要据此说出来，
 * 而不是拿摘要顶上（摘要不是原文，链到它当出处就是假的）。
 */
/** @param {any} record */
export function policyText(record) {
  return policyPages(record).map((/** @type {any} */ p) => p.text).join('\n')
}

/**
 * 这一份文件是哪一年的（7D 的 AI 出处置「××文件（年份版）第×条」）。
 *
 * 两个来源，按这个顺序取，**不做推算**：
 *   ① `date`（发布日期，用户自己填的、也是记录自己的字段）；
 *   ② 文号里的四位年份（〔2024〕/（2024）/ 2024 年）。
 * 两个都没有就返回空串 —— 出处里少一句年份，比安一个猜出来的年份强：
 * 「（2024 年版）」这句话是给用户拿去核对版本的，编一个等于把核对这件事废掉。
 *
 * 注意 docNo 是**自由文本**（旧记录里可能什么都没填、也可能是任意写法），
 * 所以这个正则只认那三种最常见的括法，认不出就认不出。
 */
/** @param {any} record */
export function policyYear(record) {
  if (!record) return ''
  const fromDate = /^(\d{4})/.exec(String(record.date || '').trim())
  if (fromDate) return fromDate[1]
  const s = String(record.docNo || '')
  const m = /[〔[(（]\s*(\d{4})\s*[〕\])）]/.exec(s) || /(\d{4})\s*年/.exec(s)
  if (!m) return ''
  // 年份得像个年份：1800~2999。文号里的「12 号」「第 3 号」不该被当成年份。
  const y = Number(m[1])
  return y >= 1800 && y <= 2999 ? m[1] : ''
}

/**
 * 出处标签：把「这是哪一条、第几页」拼成一句能给人看的话。
 *
 * 页码只在真的分页时才出现（docx / txt 没有页的概念，pages 里那一条 n 为 null），
 * 拼一个「第 0 页」出来比不写页码更糟。
 *
 * @param {PolicyRecord} record
 * @param {number|null} pageNo
 * @param {{ year?: boolean, clause?: string }} [extra] 政策问答（第 7 批 · D）要那两个：
 *   `year` 把年份写进标题后面（同一份文件有多个版本时，这是区分版本的唯一线索），
 *   `clause` 是「第×条」——**原文里就有的那几个字**，不是我们编的序号。
 */
export function policyCitation(record, pageNo, extra = {}) {
  if (!record) return ''
  const year = extra && extra.year ? policyYear(record) : ''
  const title = record.title
    // 标题按公文习惯用《》。没标题时那个占位词不加书名号 —— 「《（无标题）》」不像话
    ? (year ? `《${record.title}（${year} 年版）》` : `《${record.title}》`)
    : '（无标题）'
  const parts = [title]
  if (record.docNo) parts.push(record.docNo)
  const n = pageNo == null ? null : Number(pageNo)
  if (n !== null && Number.isFinite(n) && n > 0) parts.push(`第 ${n} 页`)
  if (extra && extra.clause) parts.push(String(extra.clause))
  return parts.join(' · ')
}

/**
 * 这条记录是**从哪儿来的**（批次八 · 10d）：`source.site` + 它的发布日期，
 * 拼成「校教务处公告 2026-10-04」。AI 的出处里那句「来源：」用它在前面点名。
 *
 * 日期取 `record.date`（**这份文件自己的发布日期**），不取 `source.fetchedAt`
 * （我们哪天去抓的）。用户核对一份文件时问的是"这是哪天的文件"，而不是
 * "这个软件哪天替我下载的"；date 没有就只给 site —— 拿 fetchedAt 顶上去是
 * 两个意思混成一个，而它俩在界面上看起来完全一样。
 *
 * 不是采集来的记录（手输、导入、竞赛转过来的）没有 source，返回空串，
 * 出处里就少这一截，其余照旧。
 *
 * 没有站点名时**整句不成立**（返回空串），不留一个光秃秃的日期：日期在
 * 「来源：」那一格里是排在**头的**，只有它的时候就变成了「来源：2026-10-04 · 《××》」
 * —— 读起来像"这份文件来源于 2026-10-04"这个日子。而这一句存在的唯一理由是
 * 回答"这谁说的"，答不出名字就该闭嘴。（站点名会是空的并不罕见：归档时采集源
 * 已经被删掉，enrich 写下的就是 `{site: '', url, fetchedAt}`。）
 */
/** @param {any} record */
export function policySourceLabel(record) {
  const src = record && record.source
  if (!src || typeof src !== 'object') return ''
  const site = String(src.site || '').trim()
  if (!site) return ''
  const day = String((record && record.date) || '').trim()
  return day ? `${site} ${day}` : site
}

/**
 * 这条记录的**原文地址**（能直接放进链接的那种）。没有、或者不是 http(s) 就返回空串。
 *
 * 读的是记录自己的 `sourceUrl`（详情里显示、用户能改的那个字段），而不是
 * `source.url`：后者是"这条是从哪个地址采来的"的机器记录，用户把 sourceUrl
 * 改成学校换了域名之后的新地址时，那一份不该跟着变 —— 采集历史是历史。
 */
/** @param {any} record */
export function policyOriginalUrl(record) {
  return safeUrl(record && record.sourceUrl)
}

/* ────────────────── 条款切分（批次七 · 7D）──────────────────
 *
 * 7D 的出处要精确到「第×条」，抽屉要能把用户带到那一条并高亮它 —— 两件事读的
 * 必须是**同一份切分**。所以它住在这里，和 policyPages / policyCitation 做邻居，
 * 而不是各自在 AI 层和组件里各写一个正则（那两份迟早会有一份认不出「第 3 条」
 * 中间那个空格，表现是"AI 说引自第三条，点开却什么都没高亮"）。
 *
 * 「第×条」**是原文里就有的那几个字**，我们只是把它找出来 —— 这一版不认
 * 「第三章」「（一）」这类层级，也不给没有条号的段落编条号（那种段落只按页/按
 * 段落文字定位，出处里就不写条号）。
 */

/** 条号标记：第一条 / 第十条 / 第 3 条 / 第二十条。「条」前面的数字认中文与阿拉伯数字。 */
const CLAUSE_MARK = /第\s*([一二三四五六七八九十百零〇两]{1,6}|\d{1,4})\s*条/g

/** 条号归一：去掉中间的空格，「第 3 条」与「第3条」认作同一条 */
/** @param {any} label */
export function normalizeClauseLabel(label) {
  const m = /^第\s*([一二三四五六七八九十百零〇两]{1,6}|\d{1,4})\s*条$/.exec(String(label || '').trim())
  return m ? `第${m[1]}条` : ''
}

/**
 * 扫出这段文字里所有的条号位置（start，以及到下一个条号为止的 end）
 * @param {any} text
 */
function clauseMarks(text) {
  const s = String(text || '')
  /** @type {any[]} */
  const marks = []
  CLAUSE_MARK.lastIndex = 0
  let m
  while ((m = CLAUSE_MARK.exec(s))) marks.push({ at: m.index, label: `第${m[1]}条` })
  for (let i = 0; i < marks.length; i++) {
    marks[i].end = i + 1 < marks.length ? marks[i + 1].at : s.length
  }
  return marks
}

/**
 * 把一段正文切成条款：[{ label, text }]。
 *
 * `label` 为空的只有一种情况：**第一个条号之前的那段话**（公文的标题/发文机关/引言）。
 * 它不是"第零条"，所以出处里不写条号。这一段**切分时留着**（切分是忠实的，不该悄悄
 * 吞掉一行字），但引用它的地方不要拿它当条款 —— 见 clauseSegmentsOf 里那段注释。
 *
 * 一个条号都没有时返回空数组（交给调用方按段落处理），**不是**把整段当成一条：
 * 把五万字的通知当成"一条"，无论显示还是引用都是错的。
 */
/** @param {any} text */
export function splitClauses(text) {
  const s = String(text || '')
  const marks = clauseMarks(s)
  if (!marks.length) return []
  const out = []
  const head = s.slice(0, marks[0].at).trim()
  if (head) out.push({ label: '', text: head })
  for (const mk of marks) {
    const body = s.slice(mk.at, mk.end).trim()
    if (body) out.push({ label: mk.label, text: body })
  }
  return out
}

/** 按空行分段。整段没有空行时就是一段（调用方会截断显示，见 7D 的要点上限）。 */
/** @param {any} text */
export function splitParagraphs(text) {
  return String(text || '')
    .split(/\n\s*\n/)
    .map(s => s.trim())
    .filter(Boolean)
}

/**
 * 一条记录切成**带页码的条款段**：[{ page, label, text }]。
 *
 * 逐页切（而不是先拼成一大段再切）是因为出处要写「第几页」：拼起来之后再想按页
 * 拆回去就拆不回去了。有「第×条」就按条切，这一页没有条号就按段落切 ——
 * 一条没有条号的通知同样值得被引用。
 *
 * **第一个条号之前的那段话不算条款**，这一页有条号时丢掉它。它按定义就是标题/发文
 * 机关/「现将…印发给你们」那类引言，不是规定。留着出过一个现成的笑话：一份 PDF 的
 * 第一页只有大标题和一条不打紧的条文，标题里恰好有「资助」两个字，于是 AI 的要点里
 * 出现了一行「· 资助管理办法」，下面还端端正正跟着出处《资助管理办法》第 1 页 ——
 * 用户问的是资助标准，收回来的却是这份文件自己的名字，占着要点名额，点开还什么都
 * 高亮不了（标题不是条款）。**这一页一个条号都没有**时才按段落切，那种分法切出来的
 * 本来就是正文，没有这个问题。
 */
/** @param {any} record */
export function clauseSegmentsOf(record) {
  const out = []
  for (const p of policyPages(record)) {
    const clauses = splitClauses(p.text)
    const parts = clauses.length
      ? clauses.filter(c => c.label)
      : splitParagraphs(p.text).map(t => ({ label: '', text: t }))
    for (const c of parts) out.push({ page: p.n == null ? null : Number(p.n), label: c.label, text: c.text })
  }
  return out
}

/**
 * 在这一段文字里定位某个条款，返回 `{ start, end }`（end 不含）。
 *
 * 两种定位方式，按顺序试：
 *   ① `label`（「第十条」）—— 切分给的条号，命中时范围是这一条的**整条**；
 *   ② `find`（原文里的一小段字）—— 没有条号的段落用这个，命中范围就是那段字。
 * 找不到返回 null —— 调用方据此**什么都不高亮**，而不是随便高亮一段看起来像的东西。
 */
/**
 * @param {any} text
 * @param {any} target
 */
export function findClauseRange(text, target = {}) {
  const s = String(text || '')
  if (!s) return null
  const label = normalizeClauseLabel(target.label)
  if (label) {
    const mk = clauseMarks(s).find(m => m.label === label)
    if (mk) return { start: mk.at, end: mk.end }
  }
  const find = String(target.find || '')
  if (find) {
    const at = s.indexOf(find)
    if (at >= 0) return { start: at, end: at + find.length }
  }
  return null
}

/**
 * 把一条记录归一成**当前的字段形状**。只用于两个地方：
 *   ① 导入弹窗里刚解析完、还没入库的草稿；
 *   ② 备份导入 / 结构迁移之后补齐缺的键。
 * 绝不改已有记录里用户填过的值 —— 缺字段补空，有的字段原样留着。
 */
/** @param {any} input */
export function normalizePolicyRecord(input) {
  const r = input && typeof input === 'object' ? input : {}
  return {
    ...r,
    title: typeof r.title === 'string' ? r.title : '',
    category: typeof r.category === 'string' ? r.category : '',
    issuer: typeof r.issuer === 'string' ? r.issuer : '',
    docNo: typeof r.docNo === 'string' ? r.docNo : '',
    date: typeof r.date === 'string' ? r.date : '',
    effectiveDate: typeof r.effectiveDate === 'string' ? r.effectiveDate : '',
    status: POLICY_STATUSES.includes(r.status) ? r.status : '',
    tags: typeof r.tags === 'string' ? r.tags : joinTokens(r.tags),
    sourceUrl: typeof r.sourceUrl === 'string' ? r.sourceUrl : '',
    summary: typeof r.summary === 'string' ? r.summary : '',
    content: typeof r.content === 'string' ? r.content : '',
    notes: typeof r.notes === 'string' ? r.notes : '',
    file: normalizeAttachedFile(r.file),
    parsed: normalizeParsed(r.parsed)
  }
}

/** 附件引用：记录里**只存这几个标量**，文件本体在 userData/policy-files/ 下 */
/** @param {any} file */
export function normalizeAttachedFile(file) {
  if (!file || typeof file !== 'object') return null
  const storedName = typeof file.storedName === 'string' ? file.storedName : ''
  if (!storedName) return null
  return {
    name: typeof file.name === 'string' ? file.name : storedName,
    storedName,
    ext: typeof file.ext === 'string' ? file.ext : '',
    size: Number(file.size) || 0,
    addedAt: typeof file.addedAt === 'string' ? file.addedAt : ''
  }
}

/**
 * 解析结果。`pages[].n` 为 null 表示这份文件**没有页**（docx / txt），
 * 而不是「第 0 页」；出处里据此决定要不要写页码。
 *
 * 只要 `kind` 在，就返回一个对象 —— **哪怕一页都没有**。
 * "解析过、但一个字都没提出来"（扫描件 PDF）与"从没解析过"是两件不同的事，
 * 前者要能对用户解释，后者不该假装解释得出来；返回 null 会把它们并成一个。
 */
/** @param {any} parsed */
export function normalizeParsed(parsed) {
  if (!parsed || typeof parsed !== 'object' || typeof parsed.kind !== 'string' || !parsed.kind) {
    return null
  }
  const pages = Array.isArray(parsed.pages)
    ? parsed.pages
      .filter((/** @type {any} */ p) => p && typeof p.text === 'string')
      .map((/** @type {any} */ p) => ({ n: p.n == null ? null : Number(p.n), text: p.text }))
    : []
  return {
    kind: parsed.kind,
    pages,
    chars: Number(parsed.chars) || pages.reduce((/** @type {any} */ n, /** @type {any} */ p) => n + p.text.length, 0),
    truncated: !!parsed.truncated,
    note: typeof parsed.note === 'string' ? parsed.note : '',
    at: typeof parsed.at === 'string' ? parsed.at : ''
  }
}

/** 记录上有没有可检索正文 —— 列表页据此提示「这份还没入库正文」 */
/** @param {any} record */
export function hasSearchableText(record) {
  return policyText(record).trim().length > 0
}

/**
 * 解析器返回的结果 → 记录里的 `parsed` 字段。
 *
 * 导入弹窗、详情抽屉的「替换文件」与「现在提取」三处都走这里：那个字段有六个键、
 * 还有"解析成功但没提出字也要留一份"这条规则（见 normalizeParsed），
 * 三处各拼一遍，迟早有一处漏掉 `truncated` 或 `kind`。
 *
 * **解析失败一律返回 null**，不编一份记录出来：这一版的 `parsed.kind` 说的是
 * "按哪种格式解析的"，失败时给不出真话，而 normalizeParsed 见到空 kind 会把
 * 整条丢掉 —— 下次加载就没了，界面上还什么都不会变。与其存一份会被悄悄清掉的
 * 东西，不如不存：记录就落在「有附件、没有正文」，这与事实相符，用户还能在详情里
 * 点「现在提取」再试一次，那时失败原因原样报给他。
 *
 * @param {{ok?:boolean, kind?:string, pages?:Array<any>, chars?:number, truncated?:boolean,
 *   note?:string, at?:string}|null} result parseDocumentFile 的返回值
 */
export function parsedFromResult(result) {
  if (!result || result.ok !== true) return null
  return {
    kind: result.kind,
    pages: result.pages,
    chars: result.chars,
    truncated: !!result.truncated,
    note: result.note || '',
    at: result.at
  }
}

/** 显示用的文件体积 */
/** @param {any} bytes */
export function sizeText(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/* ────────────────── 7B：检索、分类统计、同标题版本归组 ──────────────────
 *
 * 这一节全是纯函数。理由不是"好测试"，是这三件事的**口径必须只有一份**：
 *   · 「搜得到」—— 列表页要搜，7D 的政策问答也要搜。两处各自实现，用户迟早会遇到
 *     「列表里搜得到、问 AI 却说库里没有」，而且没有任何地方会报错；
 *   · 「现行」—— 7D 的「现行优先」排序直接吃这里的结果，判错了就是把废止的文件
 *     当依据答出去；
 *   · 「同一份文件的多个版本」—— 归错组会把两份不相干的文件并成一份，或者
 *     把一份拆成两份，两种都不会报错，只会静静显示错的东西。
 */

/** 状态筛选里多出来的那一档：**未标注**（7A 之前建的记录）。它不是「现行」。 */
export const STATUS_UNMARKED = '__unmarked__'

/**
 * 分类筛选的两个哨兵。
 *
 * 「不筛选」和「没写分类的那些」**不能都用空串** —— 一个值干两件事，界面必然
 * 分不清，而症状是「点「未分类」却显示了全部」（看着像点了没反应）。
 * 这两个串只是内部的筛选值，不会写进任何记录：category 字段照旧存原文。
 */
export const CATEGORY_ANY = '*'
export const CATEGORY_UNCLASSIFIED = '__unclassified__'

/** 一条记录的分类（去空白；旧数据里可能是任意自由文本）。 */
/** @param {any} record */
export function categoryValueOf(record) {
  return String((record && record.category) || '').trim()
}

/** 分类筛选的**唯一**口径：列表页和将来的分类入口都走它。 */
/**
 * @param {any} record
 * @param {any} value
 */
export function matchCategory(record, value) {
  if (!value || value === CATEGORY_ANY) return true
  const c = categoryValueOf(record)
  return value === CATEGORY_UNCLASSIFIED ? !c : c === value
}

/**
 * 状态筛选的**唯一**口径。
 *
 * 「未标注」不是第三种状态，是**除这两者之外的一切**（含空、含旧数据里可能出现的
 * 意外写法）。用 `!status` 判的话，一个写错的「已废」会从三个筛选项里一起消失。
 */
/**
 * @param {any} record
 * @param {any} value
 */
export function matchStatus(record, value) {
  if (!value) return true
  const s = String((record && record.status) || '')
  if (value === STATUS_UNMARKED) return !POLICY_STATUSES.includes(s)
  return s === value
}

/**
 * 标题归一，版本归组的键。
 *
 * 只收空白：公文标题里「（试行）」和「(试行)」是同一份，但把括号也归一就过了 ——
 * 归一越多，两**份**不同的文件被并成一组的风险越大，而那种错误是静默的。
 */
/** @param {any} title */
export function normalizedTitle(title) {
  return String(title == null ? '' : title).replace(/\s+/g, ' ').trim()
}

/**
 * 关键词切成词：多个词之间是「与」（见 recordMatches）。
 *
 * 用 `\s` 而不是写一串分隔符：JS 的 `\s` **本来就含全角空格 U+3000 与不换行空格
 * U+00A0**，公文的标题里这两种很常见（从 Word 里粘出来就是）。手写 `[ ]` 只会写进
 * 一个半角空格，用户搜「学生 资助」时全角那个词就切不开，表现是"看着搜了、没结果"。
 */
/** @param {any} query */
export function parseQuery(query) {
  return String(query == null ? '' : query)
    .split(/\s+/)
    .map(s => s.toLowerCase())
    .filter(Boolean)
}

/**
 * 一条记录的**轻字段**：标题、文号、单位、分类、摘要、备注、标签。**不含正文**。
 *
 * 单独拆出来是为了让检索能先拿它挡一道 —— 正文可能有十几万字，命中概率却低得多，
 * 每敲一个字把全库正文重拼一遍纯属浪费。
 */
/** @param {any} record */
export function policyMetaText(record) {
  if (!record) return ''
  const tags = Array.isArray(record.tags) ? record.tags.join('\n') : splitTokens(record.tags).join('\n')
  return [
    record.title, record.docNo, record.issuer, record.category,
    record.summary, record.notes, tags
  ].filter(s => typeof s === 'string' && s).join('\n')
}

/**
 * 关键词命中：**多个词之间是「与」**（搜「资助 认定」要两个词都在）。
 *
 * 「或」看着更宽松，但搜两个词的人想要的是交集；用「或」的话，第二个词等于没输入。
 * 轻字段先命中就不碰正文；剩下的词才去正文里找。
 *
 * ── 第 4 期：同义词展开 ──
 * 在「与」的基础上加了一层：一个词若命中同义词组，**组内算「或」**（搜「挂科」
 * 也能命中写「学业预警」的文件）；而组间仍是「与」。中文查询常常不带空格，
 * 所以整句里出现过的组同样算数 —— 否则「学生挂科怎么办」切出来是一整句，
 * 字面匹配必然落空。展开规则与词表都在 policySynonyms.js。
 */
/**
 * @param {any} record
 * @param {any} terms
 */
export function recordMatches(record, terms) {
  const q = expandPolicyQuery(terms)
  if (!q.required.length && !q.concepts.length) return true
  const meta = policyMetaText(record).toLowerCase()
  // 正文懒取：轻字段就能满足时一个字都不读（有的正文十几万字，见上面注释）
  /** @type {any} */
  let body = null
  const bodyOf = () => (body === null ? (body = policyText(record).toLowerCase()) : body)
  // 概念：组内**任意一个**命中即可（「资助」也认「助学金」）
  for (const group of q.concepts) {
    if (group.some(w => meta.includes(w))) continue
    if (group.some(w => bodyOf().includes(w))) continue
    return false
  }
  // 剩下的词仍按字面「与」
  for (const t of q.required) {
    if (meta.includes(t)) continue
    if (bodyOf().includes(t)) continue
    return false
  }
  return true
}

/**
 * 检索。空关键词 = 原样返回（**不是**返回空 —— 「没输入」和「没匹配上」在界面上
 * 必须分得开，前者显示全部，后者显示"没有匹配的"）。
 */
/**
 * @param {any[]} records
 * @param {any} query
 */
export function searchRecords(records, query) {
  const terms = parseQuery(query)
  if (!terms.length) return [...(records || [])]
  return (records || []).filter(r => recordMatches(r, terms))
}

/** 日期倒序。日期字符串是 YYYY-MM-DD，字典序即时间序；相同则保持原顺序（sort 稳定）。 */
/**
 * @param {any} a
 * @param {any} b
 */
function byDateDesc(a, b) {
  return String((b && b.date) || '').localeCompare(String((a && a.date) || ''))
}

/**
 * 分类统计：每一类的**份数**与其中标了「现行」的**份数**。
 *
 * 两条口径写死在这里：
 *   · 「现行数」只数用户**标过**的。空状态不进这个数 —— 卡片上写「现行 3」而其中
 *     两条是程序猜的，等于替用户盖了个他没收过的章，而 7D 会拿它去排序。
 *   · **零份的分类不出卡片**。八个分类里七个是 0，会让整页第一屏全是空卡片；
 *     分类本身在编辑弹窗的下拉里是完整可见的。
 *
 * category 字段是自由文本，所以除了已知分类，**出现过但不在表里的值也要出卡片** ——
 * 不出的话，那些记录在分类视图里就凭空消失了（旧数据的 category 可能是任意写法）。
 * 空分类排在最后，标签写「未分类」。
 */
/** @param {any[]} records */
export function categoryStats(records) {
  const map = new Map()
  const bucket = (/** @type {any} */ raw) => {
    const key = categoryValueOf({ category: raw })
    if (!map.has(key)) {
      map.set(key, {
        key,
        value: key || CATEGORY_UNCLASSIFIED,
        label: key || '未分类',
        total: 0,
        current: 0
      })
    }
    return map.get(key)
  }
  for (const r of records || []) {
    if (!r) continue
    const s = bucket(r.category)
    s.total++
    if (r.status === '现行') s.current++
  }
  const known = POLICY_CATEGORIES.filter(c => map.has(c)).map(c => map.get(c))
  const unknown = [...map.values()]
    .filter(s => s.key && !POLICY_CATEGORIES.includes(s.key))
    .sort((a, b) => String(a.label).localeCompare(String(b.label), 'zh'))
  const unclassified = map.has('') ? [map.get('')] : []
  return [...known, ...unknown, ...unclassified]
}

/** 份数 / 现行 / 已废止 / 未标注。列表页顶上那句「共 N 条」用它，别在组件里现数。 */
/** @param {any[]} records */
export function statusCounts(records) {
  const out = { total: 0, current: 0, repealed: 0, unmarked: 0 }
  for (const r of records || []) {
    if (!r) continue
    out.total++
    if (r.status === '现行') out.current++
    else if (r.status === '已废止') out.repealed++
    else out.unmarked++
  }
  return out
}

/** 一组版本的状态。**没有「猜一个现行」这一档**。 */
export const VERSION_STATE = {
  /** 只有一个版本，没什么可归的 */
  SINGLE: 'single',
  /** 多版本，有且仅有一条标着「现行」 */
  OK: 'ok',
  /** 多版本，一条都没标 —— 哪一版作数，程序不知道，也不许挑一条冒充 */
  MISSING: 'missing',
  /** 多版本，有 N 条都标着「现行」—— 数据本身矛盾，要摆出来 */
  CONFLICT: 'conflict'
}

/**
 * 同标题归组。
 *
 * 「现行」只认**显式标过**的那一条：一条都没标时 `currentId` 为 null，界面据此说
 * 「这一组没标过现行」，而不是按日期挑最新的一条当现行 —— 后者在看板上和真的标过
 * 长得一模一样，而用户从来没做过这个判断。
 *
 * 空标题的记录**各自成组**：把一堆「忘了写标题」的记录并成一组，等于替它们编出
 * 一个「这是同一份文件的多个版本」的关系。
 *
 * @returns {any[]} 按 primary 的日期倒序
 */
/** @param {any[]} records */
export function groupByTitle(records) {
  const map = new Map()
  let untitled = 0
  for (const r of records || []) {
    if (!r) continue
    const t = normalizedTitle(r.title)
    const key = t || `#untitled:${r.id == null ? ++untitled : r.id}`
    if (!map.has(key)) map.set(key, { key, title: t, titled: !!t, versions: [] })
    map.get(key).versions.push(r)
  }
  const groups = []
  for (const g of map.values()) {
    g.versions.sort(byDateDesc)
    const marked = g.versions.filter((/** @type {any} */ v) => v.status === '现行')
    g.currentCount = marked.length
    g.currentId = marked.length === 1 ? marked[0].id : null
    g.supersededCount = g.versions.filter((/** @type {any} */ v) => v.status === '已废止').length
    // 主行显示谁：标过现行就显示那一条；没标过就显示日期最新的那条，
    // 但它只是一行记录，不是"这一组的现行版"（界面上那句话由 versionWarning 说）
    g.primary = marked.length === 1 ? marked[0] : g.versions[0]
    g.state = g.versions.length === 1
      ? VERSION_STATE.SINGLE
      : marked.length === 1
        ? VERSION_STATE.OK
        : marked.length === 0 ? VERSION_STATE.MISSING : VERSION_STATE.CONFLICT
    groups.push(g)
  }
  groups.sort((a, b) =>
    byDateDesc(a.primary, b.primary) || String(a.title).localeCompare(String(b.title), 'zh'))
  return groups
}

/**
 * 多版本组上那句**警告**。正常的多版本返回空串 —— 没问题就不吭声，
 * 不然每一组都挂一条黄字，真正有问题的那一组就没人看了。
 */
/** @param {any} group */
export function versionWarning(group) {
  if (!group || group.versions.length <= 1) return ''
  if (group.currentCount === 0) return '这一组没有标过「现行」的版本，哪一版作数要你自己定'
  if (group.currentCount > 1) return `这一组有 ${group.currentCount} 条都标着「现行」，同一份文件只该有一条`
  return ''
}

/** 多版本组上那句**中性**说明（一直显示，包括正常的情况）。单版本返回空串。 */
/** @param {any} group */
export function versionSummary(group) {
  if (!group || group.versions.length <= 1) return ''
  const tail = group.supersededCount ? `，其中 ${group.supersededCount} 条已废止` : ''
  return `同一标题共 ${group.versions.length} 个版本${tail}`
}
