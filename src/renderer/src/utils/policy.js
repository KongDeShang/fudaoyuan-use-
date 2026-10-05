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
import { joinTokens } from './nameList'

/**
 * 分类。原先写死在 views/Policy.vue 里，7B 的分类卡片视图要用同一份，
 * 所以搬到这儿 —— 两份各写一份，迟早会在某一处多出一个分类。
 */
export const POLICY_CATEGORIES = [
  '学生管理', '资助政策', '就业政策', '心理教育', '安全稳定', '党团建设', '教学管理', '其他'
]

/**
 * 状态。空串 = **未标注**，不是「现行」。
 *
 * 旧记录没有这个字段，界面上必须能和「现行」区分开：给一批来历不明的政策盖上
 * 「现行」的章，等于替用户做了一个他没做过的判断，而 7B 的「现行优先」排序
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

export function parseableExt(name) {
  const m = String(name || '').match(/\.([A-Za-z0-9]+)$/)
  return m ? PARSEABLE_EXT.includes(m[1].toLowerCase()) : false
}

/**
 * 附件体积上限（MB）。这个数**必须**与 main/docsIpc.js 的 MAX_BYTES 一致 ——
 * 渲染层先拦一道只是为了少传 64MB 过去再被拒，主进程那道才是真的闸门。
 * tests/policy.test.js 直接读主进程源码比这个数，两处对不上就红。
 */
export const MAX_ATTACH_MB = 64

/**
 * 一条政策记录里的**可检索正文**：优先用解析出来的原文，其次用手打的「正文」。
 *
 * 两份都空时返回空串 —— 调用方要据此说「这份文件还没有可用正文」，
 * 而不是拿摘要顶上（摘要不是原文，链到它当出处就是假的）。
 */
export function policyText(record) {
  if (!record) return ''
  const pages = record.parsed && Array.isArray(record.parsed.pages) ? record.parsed.pages : null
  if (pages && pages.length) {
    return pages.map(p => (p && p.text) || '').filter(Boolean).join('\n')
  }
  return typeof record.content === 'string' ? record.content : ''
}

/**
 * 出处标签：把「这是哪一条、第几页」拼成一句能给人看的话。
 *
 * 页码只在真的分页时才出现（docx / txt 没有页的概念，pages 里那一条 n 为 null），
 * 拼一个「第 0 页」出来比不写页码更糟。
 */
export function policyCitation(record, pageNo) {
  if (!record) return ''
  const parts = [record.title || '（无标题）']
  if (record.docNo) parts.push(record.docNo)
  const n = pageNo == null ? null : Number(pageNo)
  if (Number.isFinite(n) && n > 0) parts.push(`第 ${n} 页`)
  return parts.join(' · ')
}

/**
 * 把一条记录归一成**当前的字段形状**。只用于两个地方：
 *   ① 导入弹窗里刚解析完、还没入库的草稿；
 *   ② 备份导入 / 结构迁移之后补齐缺的键。
 * 绝不改已有记录里用户填过的值 —— 缺字段补空，有的字段原样留着。
 */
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
export function normalizeParsed(parsed) {
  if (!parsed || typeof parsed !== 'object' || typeof parsed.kind !== 'string' || !parsed.kind) {
    return null
  }
  const pages = Array.isArray(parsed.pages)
    ? parsed.pages
      .filter(p => p && typeof p.text === 'string')
      .map(p => ({ n: p.n == null ? null : Number(p.n), text: p.text }))
    : []
  return {
    kind: parsed.kind,
    pages,
    chars: Number(parsed.chars) || pages.reduce((n, p) => n + p.text.length, 0),
    truncated: !!parsed.truncated,
    note: typeof parsed.note === 'string' ? parsed.note : '',
    at: typeof parsed.at === 'string' ? parsed.at : ''
  }
}

/** 记录上有没有可检索正文 —— 列表页据此提示「这份还没入库正文」 */
export function hasSearchableText(record) {
  return policyText(record).trim().length > 0
}

/** 显示用的文件体积 */
export function sizeText(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
