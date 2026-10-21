/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 政策检索的同义词表（第 4 期 · RAG 的第一档：先关键词+同义词，向量检索留到 4b）。
 *
 * ## 解决的是哪一个真问题
 *
 * 现有检索把查询**只按空白切词**，于是：
 *
 *   1. 用户搜「挂科」，找不到《学业预警管理办法》—— 官方文件里不写「挂科」；
 *   2. 中文查询常常不带空格（「学生挂科怎么办」），切出来是一整句，
 *      字面匹配几乎必然落空，而用户看到的是「没有匹配的」。
 *
 * ## 语义（与原有的「与」口径并存，没有偷偷改成「或」）
 *
 *   · **组内是「或」**：命中「资助」组，正文里出现「助学金」也算；
 *   · **组间仍是「与」**：搜「挂科 心理」要两个概念都命中；
 *   · 被某个概念吸收的词，不再要求字面命中（否则「学生挂科怎么办」永远搜不到）；
 *   · **含数字或字母的查询当文号看**，不参与概念吸收（否则搜文号退化成搜一整类文件）。
 *
 * ## 两条硬约束
 *
 * 1. **一个词只能属于一组**（有测试钉着）。分属两组的行为是「同时要求两个概念」，
 *    而那一定不是用户的意思 —— 与其猜，不如在建表时就禁止这种歧义。
 * 2. **一组只能装同一个主题的词**。第一版把「挂科/学业预警」和「补考/重修」装在一起，
 *    后果是问「学业预警标准是什么」时**补考重修那一组也跟着命中**，于是检索词里混进了
 *    「免修/缓考」—— 而无关文件里恰好写着这些词，答案就从权威制度条目变成了引一份无关文件。
 *    是跑整套测试时炸出来的：split 成两组之后就各自安分了。
 *
 * ## detect: false 是什么意思
 *
 * 有些组**检索时可以互相顶替，但「在问哪件事」上不可以**：就业/考研/保研是三件事，
 * 把它们当同义词，问「就业政策」就会被认成在问保研推免。这样的组标 `detect: false`：
 * 页面检索仍然受益，而 AI 的主题判定只认组内原词。
 */

/** 同义词组。`words` 是一组可互相顶替的说法；`detect: false` 表示不参与主题判定。 */
export const POLICY_SYNONYM_GROUPS = [
  // 学业（**按主题分组**：预警与补考重修是两件事，混在一起会互相带偏）
  { words: ['挂科', '不及格', '学业预警', '学业困难', '学业帮扶', '降级', '留级'] },
  { words: ['补考', '重修', '缓考', '免修', '免听'] },
  // 考勤与离校
  { words: ['考勤', '缺勤', '旷课', '迟到', '早退', '考勤管理'] },
  { words: ['请假', '离校', '返校', '销假', '外出报备'] },
  // 行为与纪律
  { words: ['处分', '违纪', '记过', '警告', '严重警告', '留校察看', '开除学籍', '纪律处分'] },
  // 心理与关怀
  { words: ['心理', '心理咨询', '心理危机', '抑郁', '焦虑', '心理摸排', '危机干预', '疏导'] },
  { words: ['谈话', '谈心', '约谈', '回访', '思想动态'] },
  // 资助与评优（**刻意分开**：困难帮扶与奖励评优是两套文件）
  { words: ['资助', '贫困', '家庭经济困难', '困难认定', '助学金', '绿色通道', '勤工助学', '建档立卡'] },
  { words: ['评优', '奖学金', '荣誉', '三好学生', '优秀学生', '表彰', '先进个人'] },
  // 学籍与毕业就业
  { words: ['学籍', '休学', '复学', '退学', '转专业', '保留学籍', '延长学制'] },
  { words: ['就业', '毕业', '去向', '签约', '求职', '招聘'], detect: false },
  { words: ['考研', '升学', '推免', '保研'], detect: false },
  // 生活与安全
  { words: ['宿舍', '住宿', '晚归', '夜不归宿', '校外住宿', '公寓'] },
  { words: ['安全', '突发事件', '应急预案', '隐患排查', '防诈骗', '安全教育'] },
  // 家校与党团
  { words: ['家长', '家访', '家校联系', '监护人', '家校'] },
  { words: ['入党', '党员', '积极分子', '党课', '团支部', '团组织', '推优'] }
]

/** 词 → 所在组（小写精确匹配）。表里没有就是 undefined。 */
const GROUP_OF = new Map()
for (const group of POLICY_SYNONYM_GROUPS) {
  for (const w of group.words) GROUP_OF.set(String(w).toLowerCase(), group)
}

/** 这个词所在的整组**词表**（含它自己）；不在表里就返回 null */
/** @param {any} term */
export function synonymsOf(term) {
  const key = String(term == null ? '' : term).toLowerCase()
  const group = GROUP_OF.get(key)
  return group ? group.words : null
}

/**
 * 主题判定用的词表：只认「这组词确实能互相顶替」的组。
 * `detect: false` 的组（就业/考研这类**主题**）返回 null —— 检索时能互相顶替，
 * 但「在问哪件事」上不能。
 */
/** @param {any} term */
export function detectSynonymsOf(term) {
  const key = String(term == null ? '' : term).toLowerCase()
  const group = GROUP_OF.get(key)
  if (!group || group.detect === false) return null
  return group.words
}

/** 空白切词（与 policy.js 的 parseQuery 同口径：用 \s，它含全角与不换行空格） */
/** @param {any} text */
function splitTerms(text) {
  return String(text == null ? '' : text).split(/\s+/).map(s => s.toLowerCase()).filter(Boolean)
}

/** 含数字或字母的查询当**文号/编号**看，不参与概念吸收 */
const IDENT_LIKE = /[0-9a-z]/

/**
 * 把一次查询解析成「必须满足什么」。
 *
 * @param {string|string[]} input 原始查询串，或已经切好的词表（recordMatches 会传词表）
 * @returns {{terms:string[], required:string[], concepts:string[][]}}
 *   terms    切出来的词（原样保留，供界面回显）
 *   required 仍然要求**字面命中**的词
 *   concepts 要求「组内任意一个命中」的概念组
 */
export function expandPolicyQuery(input) {
  const isArray = Array.isArray(input)
  const raw = isArray ? input.join(' ') : String(input == null ? '' : input)
  const terms = isArray ? input.map(t => String(t == null ? '' : t).toLowerCase()).filter(Boolean) : splitTerms(raw)
  if (!terms.length) return { terms: [], required: [], concepts: [] }

  const concepts = []
  const seen = new Set()
  const required = []
  for (const t of terms) {
    let hits = 0
    for (const group of POLICY_SYNONYM_GROUPS) {
      // 词等于组内某词，或**包含**组内某词（中文查询常常整句不带空格）
      const matched = group.words.filter(w => t === w || t.includes(w))
      if (!matched.length) continue
      hits += matched.length
      if (!seen.has(group)) {
        seen.add(group)
        concepts.push(group.words)
      }
    }
    // 只有「散文」里的同义词才被概念吸收；文号照旧字面命中（见文件头）
    const prose = !IDENT_LIKE.test(t)
    if (!(hits && prose)) required.push(t)
  }
  return { terms, required, concepts }
}