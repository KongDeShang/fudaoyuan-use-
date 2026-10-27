/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 从一轮对话里抽取长期记忆（第 4 期 4c）。
 *
 * ## 只记「用户说过的」
 *
 * 这是整块记忆最要紧的一条。抽取器**不做推断、不做补全**：
 *
 *   · 班级名与学生名必须**在名册里真实存在**才会被记下来 ——
 *     「我们班考勤怎么样」里的「我们班」解析不出来就不记，宁可少记，
 *     也不能让一个编出来的名字进入之后的每一轮 prompt；
 *   · 主题、时间范围都是**用户原话里出现过的词**；
 *   · 「记住 X」是用户明确要求记的，照记。
 *
 * 为什么这么保守：记忆会进每一轮的 prompt。一条错的记忆不是错一次，
 * 而是**此后每一轮都在错**，而且用户看不出来是哪里来的。
 *
 * ## 与 AI 面板的其它部分一样：纯函数
 *
 * 输入是（原话 + 名册 + 形态 + 页面），输出是一组要记的事。零依赖、可断言。
 */
import { remember, normalizeMemory } from './memory'

/** 主题词表：原话里出现就记下这个主题（第一个命中的） */
const TOPIC_WORDS = [
  { topic: '考勤', words: ['考勤', '缺勤', '旷课', '迟到', '请假'] },
  { topic: '成绩', words: ['成绩', '分数', '挂科', '及格', '平均分', '绩点'] },
  { topic: '预警', words: ['预警', '风险'] },
  { topic: '心理', words: ['心理', '危机', '摸排'] },
  { topic: '谈话', words: ['谈话', '谈心', '回访'] },
  { topic: '资助', words: ['资助', '助学', '贫困', '困难认定'] },
  { topic: '任务', words: ['任务', '待办', '逾期'] },
  { topic: '政策', words: ['政策', '规定', '制度'] }
]

/** 时间范围词：同上，记原话里出现的那个 */
const RANGE_WORDS = ['本月', '上个月', '这学期', '本学期', '上学期', '最近一周', '最近一个月', '近三个月', '今年']

/** 页面 → 入口名（habit）。键是路由里的域，值与菜单一致。 */
const PAGE_NAMES = {
  students: '学生名单', attendance: '考勤', scores: '成绩', psych: '心理',
  talks: '谈话', tasks: '任务', policy: '政策库', alerts: '预警', home: '首页'
}

/** 「记住 X」：用户点名要记的事。收在 2~40 字之间 —— 太短是噪声，太长不是一件事。 */
const NOTE_RE = /记住[：:，, ]*([^。；;\n]{2,40})/

/** 一轮最多记几个学生：问「这几个学生怎么样」时不该把全班记成关注对象 */
const MAX_STUDENTS_PER_TURN = 3

/** @param {any} text @param {any} word */
function mentions(text, word) {
  return !!word && text.includes(word)
}

/**
 * 抽取这一轮该记的事。
 *
 * @param {{question?:string, store?:{students?:Array<any>}, shape?:string, page?:string}} [o]
 *   question 用户原话；store 是 appStore（要有真实名册；没有就只抽不依赖名册的那几类）；
 *   shape 是这一轮命中的输出形态（排名/趋势/对比…），由 answer 层给出；
 *   page 是当前页面域（路由 meta.domain）
 * @returns {Array<{kind:string, value:string}>}
 */
export function extractMemories({ question, store, shape, page } = {}) {
  const q = String(question == null ? '' : question)
  /** @type {Array<{kind:string, value:string}>} */
  const out = []
  if (!q.trim()) return out

  // 1) 用户明确让记住的
  const note = q.match(NOTE_RE)
  if (note && note[1]) out.push({ kind: 'note', value: note[1].trim() })

  // 2) 班级 / 学生：**必须在名册里**
  const students = (store && Array.isArray(store.students)) ? store.students : []
  /** @type {string[]} */
  const classes = []
  for (const s of students) {
    const c = s && s.class
    if (c && !classes.includes(c)) classes.push(c)
  }
  for (const c of classes) {
    if (mentions(q, c)) out.push({ kind: 'class', value: c })
  }
  let studentHits = 0
  for (const s of students) {
    if (studentHits >= MAX_STUDENTS_PER_TURN) break
    const name = s && s.name
    // 单个字的名字太容易误伤（「王」老师、「李」同学），只认两个字以上
    if (typeof name !== 'string' || name.length < 2) continue
    if (!mentions(q, name)) continue
    out.push({ kind: 'student', value: name })
    studentHits += 1
  }

  // 3) 主题 / 时间范围 / 形态 / 页面
  for (const t of TOPIC_WORDS) {
    if (t.words.some(w => mentions(q, w))) { out.push({ kind: 'topic', value: t.topic }); break }
  }
  for (const r of RANGE_WORDS) {
    if (mentions(q, r)) { out.push({ kind: 'range', value: r }); break }
  }
  const shapeName = String(shape == null ? '' : shape).trim()
  if (shapeName) out.push({ kind: 'shape', value: shapeName })
  const pageName = (/** @type {any} */ (PAGE_NAMES))[String(page == null ? '' : page)]
  if (pageName) out.push({ kind: 'habit', value: pageName })

  return out
}

/**
 * 把这一轮吸收进记忆。返回新的记忆对象（不改传入的那份）。
 * 抽取器与记忆层在这里合上，调用方只需要这一个口子。
 */
export function absorbTurn(/** @type {any} */ memory, turn = {}, at = 0) {
  let next = normalizeMemory(memory)
  for (const item of extractMemories(turn)) {
    next = remember(next, item.kind, item.value, at)
  }
  return next
}
