/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * AI 回答的**排版计算**（批次八 · 8B）。
 *
 * 这个文件只做三件纯的事，不碰 DOM、不碰组件 —— 因为下面每一条判错的
 * 表现都是"界面看起来还行，但某个数字不见了"，那种错没有任何报错可看。
 *
 * ## 为什么需要 displayLines
 *
 * 改之前，同一个答案被印了**两遍**：`answerShape.js` 既拼出正文
 * （`1. 计算机2班 90 分`），又用**同一批数据**生成卡片行（`{label:'计算机2班',
 * text:'90 分'}`），面板两处都画。于是排名榜上那几行在屏幕上出现两次，
 * 而首行（标题）出现**三次**：提要 + 卡片标题 + 正文第一行。
 *
 * ## 抑制的边界：只在卡片被**画完**时才抑制
 *
 * `bubbleNote()` 在被截断时会对用户说「图中只画了前面这些，**完整数字见上面的
 * 文字**」。那句话是靠这些重复行成立的 —— 卡片超过十二行时把这些行抑制掉，
 * 就等于让界面说了一句假话，而且从第 13 名开始的正文会**凭空消失**。
 * 所以 `drawnCards` 里那条 `drawn.length !== total → 整张卡片一个字都不抑制`
 * 是这里最要紧的一行。
 *
 * 第 0 行（提要）**永远**不参与抑制：它是这一段的标题，也是 `card.title` 的来源；
 * 万一它被抑制掉，"结论块"可能整块没有内容，卡片会跟着一起没。
 *
 * 对比卡片底下那句差值（`c.delta`，界面在 `.ans-card__delta` 里照印）也是重复的，
 * 一并抑制 —— 判据只能逐字相等，因为那句话里没有 label/text 这种结构。
 *
 * 还有一条边界同样要紧：**整段只有一张卡片时才抑制**。多张卡片 = 多意图的一句话
 * （"成绩、考勤、谈话按班级分组"），那种正文里各段的标题**逐字相同**，区分它们
 * 全靠明细行；抑制掉就只剩几行一模一样的话。理由与实例写在 `displayLines` 里。
 *
 * 卡片上多出来的 `rank` / `meta` / `metric` 三个字段是**为这件事服务的**：
 * 卡片把那一行的每一样都画出来（名次、样本量、度量名），正文那一行才可以去掉
 * （见 answerShape.js §卡片 约定 ④）。
 */
import { bubbleBars, bubblePoints, cardRowCount } from './answerShape'

/** 去掉行尾冒号（与 answerShape.js 的 titleOf 同一口径，卡片标题就是这么来的） */
const stripColon = (/** @type {any} */ s) => String(s == null ? '' : s).replace(/[：:]\s*$/, '').trim()

/** 只剩标点与空白时就算"什么都不剩" */
const RESIDUE_RE = /[\s：:，,、。.．!！?？·…\-—–~～（）()［］【】「」『』“”"'’‘[\]]/g

/**
 * 这张卡在气泡里**画的是哪几行** —— `bars` 看 `rows`、`trend` 看 `points`，
 * 其余形状（csv）返回 `null`：它在气泡里只印一行「完整 CSV · N 行」，没有行可数。
 *
 * 这一层筛必需，不是防御式编程：csv 卡的 `rows` 是个**数字**（行数），
 * 顺手拿它去 `.slice` 会直接抛 `slice is not a function` —— 而这条路的调用方
 * 是渲染，抛出去就是整个消息区白屏。模块导出那种回答正好会带上 csv 卡。
 */
/** @param {any} card */
function drawnRows(card) {
  if (!card) return null
  if (card.kind === 'bars') return Array.isArray(card.rows) ? bubbleBars(card) : []
  if (card.kind === 'trend') return Array.isArray(card.points) ? bubblePoints(card) : []
  return null
}

/**
 * 一张卡片**真的会被画出来**的那些行 —— 只收"画完"的卡片（见文件头）。
 * 「整段只有一张卡片」那条边界不在这里判，在 `displayLines` 里 —— 这里只回答
 * "这张卡片画了几行"，不回答"这一整段能不能抑制"。
 *
 * `delta` 是**对比**卡片下面那一句（`renderCompare` 把它原样取自正文最后一行），
 * 界面在 `.ans-card__delta` 里照印一遍，所以正文里那一行同样是重复的。它不按
 * "label + text"匹配（那句话里没有 label 这种结构），只能逐字比。
 */
/** @param {any} cards */
function drawnCards(cards) {
  const out = []
  for (const card of Array.isArray(cards) ? cards : []) {
    const drawn = drawnRows(card)
    if (!drawn || !drawn.length) continue
    if (drawn.length !== cardRowCount(card)) continue
    out.push({
      rows: drawn,
      metric: String((card && card.metric) || ''),
      delta: String((card && card.delta) == null ? '' : card.delta).trim()
    })
  }
  return out
}

/**
 * 正文这一行，卡片**逐字画得出来**吗？
 *
 * 判据：把卡片画出的那几样（行首名次、label、text、样本量 `meta`、度量名 `metric`）
 * 从这一行里一一抠掉，剩下的**只有标点**。剩下还有字（不管是数字还是词）就说明
 * 这一行里带着卡片上没有的东西 —— 那这一行就得留着。
 *
 * 为什么不能只比"这一行包不包含 label 与 text"：`1. 王芳（计算机2班） 90 分`
 * 里那个行首的 `1.` 不在卡片上（老的卡片不画名次），抠掉 label/text 后还剩
 * `1.`，整行会**悄悄少一个名次**而界面上看不出任何异常。同理，`数据结构：2 条，
 * 加权平均分 90 分` 里的 `2 条`（样本量）与 `加权平均分`（度量名）也都不在卡片上。
 *
 * 所以这条规则的另一面是**对卡片的要求**：卡片上多画一样（`rank` / `meta` /
 * `metric`），正文里就允许少印一行。画不出来的东西，一个字都不许从屏幕上消失。
 */
/** @param {any} line @param {any} row @param {any} card */
function coveredByRow(line, row, card) {
  const label = String((row && row.label) || '')
  const text = String((row && row.text) || '')
  // 空的 label/text 会让下面的 `includes('')` 恒真 —— 整段正文会被一口吞掉
  if (!label || !text) return false
  if (!line.includes(label) || !line.includes(text)) return false
  let rest = line
  // 行首名次（`1. `）只在卡片也画了 `rank` 时才允许抠掉
  if (row.rank != null) rest = rest.replace(/^\s*\d+\s*[.、．)]\s*/, '')
  if (row.meta) rest = rest.split(String(row.meta)).join(' ')
  if (card.metric) rest = rest.split(card.metric).join(' ')
  rest = rest.split(label).join(' ').split(text).join(' ')
  return rest.replace(RESIDUE_RE, '') === ''
}

/**
 * 把 `answer.text` 拆成"提要 + 明细 + 被抑制掉的行"。
 *
 * 抑制判据只有一条：**把卡片画出来的那几样从这一行里抠掉，剩下的只有标点**。
 * 换句话说，凡是从这一行里能读到的信息，卡片上都有（见 `coveredByRow`）。
 *
 * @returns {{lead:string, body:string[], hidden:string[]}}
 */
export function displayLines(/** @type {any} */ authority, /** @type {any} */ cards) {
  const text = String(authority == null ? '' : authority)
  if (!text) return { lead: '', body: [], hidden: [] }
  const lines = text.split('\n')
  const lead = lines[0]
  const drawn = drawnCards(cards)
  /**
   * **只在"整段只有一张卡片"时才抑制。** 这一条不是保守，是必须的 ——
   * 多张卡片意味着这是**多意图**的一句话（"成绩、考勤、谈话按班级分组"），
   * 那种正文长这样：
   *
   *     按班级分组（共 2 组，按条数降序）：      ← 成绩那段
   *     计算机1班：2 条，加权平均分 65.3 分
   *     按班级分组（共 2 组，按条数降序）：      ← 考勤那段（同一个形状，同一句话）
   *     计算机1班：2 人，本月出勤率 50%
   *     …
   *
   * 三段的标题**逐字相同**（形状名不含量纲），区分它们全靠底下的明细行
   * （"加权平均分"/"本月出勤率"/"几条"）。明细行一抑制，正文就塌成
   * 三行一模一样的话，读者连"这里讲了三个栏目"都看不出来 —— 而卡片那边
   * 三张卡标题也一模一样，靠 `metric`（「加权平均分」）才分得开。
   * 一句话：多卡片时正文兼着"这一段的标题是哪一句"的分组说明，不能动。
   */
  const cards0 = drawn.length === 1 ? drawn : []
  const body = []
  const hidden = []
  for (const line of lines.slice(1)) {
    const t = line.trim()
    // 差值那一句是**逐字**复制到卡片上的（`renderCompare` 直接引用正文最后一行），
    // 所以相等就是画得出来；其余行必须靠上面那条"抠完只剩标点"的判据。
    const hit = cards0.some(
      (/** @type {any} */ c) => (c.delta && c.delta === t) || c.rows.some((/** @type {any} */ r) => coveredByRow(line, r, c))
    )
    if (hit) {
      hidden.push(line)
      continue
    }
    body.push(line)
  }
  return { lead, body, hidden }
}

/**
 * 这一条结论**界面上要显示的那几行**（提要 + 明细，重复行已经去掉），拼成一段。
 *
 * 这是 `displayLines` 的唯一调用方该走的口：`chatSession` 把它当打字机的目标、
 * `conversation` 拿它在落盘/读回时现算一份（**不读 `msg.shown`**，那个字段是
 * 打字机的进度，正好在关窗那一刻只写了一行也是有的）。
 */
export function displayText(/** @type {any} */ authority, /** @type {any} */ cards) {
  const { lead, body } = displayLines(authority, cards)
  if (!lead) return ''
  return body.length ? `${lead}\n${body.join('\n')}` : lead
}

/**
 * 独立的数字。
 *
 * 判据是"两边都不是粘连字符"：`90 分`、`71.9%`、`第 3 名` 算；
 * `计算机2班`、`24机械1班`、`2026-10-08` 不算（那些数字是**名字的一部分**，
 * 强调出来读起来像口吃）。行首的 `1.` 也不算 —— 那是序号不是数字。
 *
 * 粘连字符 = 字母（含汉字）/ 数字 / `_` / `.` / `-`。`.` 和 `-` 在里头的
 * 代价是 `2.0` 里的 `0`、`-5` 里的 `5` 不会被单独强调，而这**正是**想要的：
 * 它们本来就不是独立出现的数字。
 */
const NUM_RE = /(?<![\p{L}\p{N}_.-])\d+(?:\.\d+)?%?(?![\p{L}\p{N}_.-])/gu

/**
 * 把一段文字切成 `[{text, num}]`。**无损**：拼回去逐字等于入参。
 * `num:true` 的那些片段由视图加重点样式。
 */
export function splitNumbers(/** @type {any} */ text) {
  const s = String(text == null ? '' : text)
  if (!s) return []
  const out = []
  let last = 0
  for (const m of s.matchAll(NUM_RE)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), num: false })
    out.push({ text: m[0], num: true })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ text: s.slice(last), num: false })
  return out
}

/**
 * 卡片标题该不该藏起来。
 *
 * 只有在**整段只有一张卡片**、且它的标题与提要同一句话时才藏 —— 那时标题
 * 纯粹是把上一行又印了一遍。三张同名卡（多意图回答）时**一律保留**：
 * 那时候标题是告诉人"这张是哪一段"的唯一线索，藏了就只能靠猜。
 */
export function cardTitleRedundant(/** @type {any} */ lead, /** @type {any} */ cards) {
  const list = Array.isArray(cards) ? cards.filter(Boolean) : []
  if (list.length !== 1) return false
  const title = stripColon(list[0].title)
  const head = stripColon(lead)
  return !!title && title === head
}

/**
 * 这一段有没有"明细"（卡片要画）—— 视图据此决定要不要印「明细」这个小标题。
 *
 * 与 `drawnRowPairs` 不同：**被截断的卡片也算有明细**（它确实画了几行，
 * 只是没画完），所以这里只看"画出来几行"，不看"是不是画完了"。
 */
export function hasDetail(/** @type {any} */ cards) {
  for (const card of Array.isArray(cards) ? cards : []) {
    const drawn = drawnRows(card)
    if (drawn && drawn.length) return true
  }
  return false
}
