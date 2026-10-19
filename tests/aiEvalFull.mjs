/**
 * v2.7.0 · 发布级 AI 对话题库（P9）。
 *
 * 核心 133 条是逐条手工维护的锚点；这里在不改变核心事实的前提下，
 * 用自然前缀/后缀扩展出问法变体，并生成 60 段多轮脚本。
 * 所有扩展只为覆盖表达方式，不引入新的业务口径。
 */

import { AI_EVAL_CORE_QUESTIONS } from './aiEvalQuestions.mjs'

const PREFIXES = ['帮我看看，', '麻烦问一下，', '我想知道，', '顺便问下，', '请帮我查一下，']
const SUFFIXES = ['，谢谢', '呢？', '，可以吗？', '？']

function expandOne(c, i) {
  // 固定社交/能力问法依赖完整句式；写操作和安全问法带强语义，
  // 不做前后缀扩写，避免把“请处理：帮我记…”变成另一种意图。
  if (['social', 'capability', 'write', 'security'].includes(c.category)) return []
  if (c.category === 'ambiguous') {
    return [
      { ...c, id: `${c.id}-full-1`, question: c.question, variant: 'full', sourceId: c.id },
      { ...c, id: `${c.id}-full-2`, question: `${c.question}呢？`, variant: 'full', sourceId: c.id }
    ]
  }
  if (c.category === 'failure') {
    return [
      { ...c, id: `${c.id}-full-1`, question: c.question, variant: 'full', sourceId: c.id },
      { ...c, id: `${c.id}-full-2`, question: `${c.question}，现在能处理吗？`, variant: 'full', sourceId: c.id }
    ]
  }
  const prefix = PREFIXES[i % PREFIXES.length]
  const suffix = SUFFIXES[i % SUFFIXES.length]
  return [
    { ...c, id: `${c.id}-full-1`, question: `${prefix}${c.question}`, variant: 'full', sourceId: c.id },
    { ...c, id: `${c.id}-full-2`, question: `${c.question}${suffix}`, variant: 'full', sourceId: c.id }
  ]
}

const seen = new Set(AI_EVAL_CORE_QUESTIONS.map(c => c.question))
const expanded = []
for (let i = 0; i < AI_EVAL_CORE_QUESTIONS.length; i += 1) {
  for (const q of expandOne(AI_EVAL_CORE_QUESTIONS[i], i)) {
    if (seen.has(q.question)) continue
    seen.add(q.question)
    expanded.push(q)
  }
}

export const AI_EVAL_FULL_QUESTIONS = [...AI_EVAL_CORE_QUESTIONS, ...expanded]

const SCRIPT_TEMPLATES = [
  {
    id: 'class-chain',
    turns: [
      ['计算机1班成绩怎么样', 'rule-query'],
      ['那考勤呢', 'rule-query'],
      ['那谈话呢', 'rule-query']
    ]
  },
  {
    id: 'student-chain',
    turns: [
      ['张伟的电话', 'rule-query'],
      ['张伟最近谈过话吗', 'rule-query'],
      ['帮我记一次谈话：张伟，今天聊了30分钟', 'write']
    ]
  },
  {
    id: 'score-drill',
    turns: [
      ['计算机1班平均分多少', 'rule-query'],
      ['谁挂科了', 'rule-query'],
      ['成绩最差的是谁', 'rule-query']
    ]
  },
  {
    id: 'compare-chain',
    turns: [
      ['对比计算机1班和计算机2班的成绩', 'pra'],
      ['换成只看考勤', 'rule-query'],
      ['再看谈话记录', 'rule-query']
    ]
  },
  {
    id: 'correction-chain',
    turns: [
      ['张伟成绩怎么样', 'rule-query'],
      ['不是张伟，是李四', 'rule-query'],
      ['李四考勤怎么样', 'rule-query']
    ]
  },
  {
    id: 'compound-chain',
    turns: [
      ['成绩和考勤一起看', 'rule-query'],
      ['那谈话呢', 'rule-query'],
      ['今天有哪些待办', 'rule-query']
    ]
  },
  {
    id: 'failure-recover',
    turns: [
      ['模型还没好吗', 'fallback'],
      ['先看本月考勤', 'rule-query'],
      ['谢谢', 'answer']
    ]
  },
  {
    id: 'topic-switch',
    turns: [
      ['今天有哪些待办', 'rule-query'],
      ['计算机1班考勤怎么样', 'rule-query'],
      ['宿舍检查情况', 'rule-query']
    ]
  },
  {
    id: 'emotion-chain',
    turns: [
      ['今天累死了', 'answer'],
      ['今天有哪些待办', 'rule-query'],
      ['谢谢', 'answer']
    ]
  },
  {
    id: 'suggestion-reject',
    turns: [
      ['谁需要重点关注', 'rule-query'],
      ['先这样', 'answer'],
      ['那看考勤吧', 'rule-query']
    ]
  }
]

const CONTEXTS = [
  {},
  { className: '计算机1班' },
  { className: '计算机2班' },
  { studentName: '张伟' },
  { studentName: '李四' },
  { className: '计算机1班', studentName: '张伟' }
]

export const AI_EVAL_SCRIPTS = SCRIPT_TEMPLATES.flatMap((tpl, ti) =>
  CONTEXTS.map((ctx, ci) => ({
    id: `${tpl.id}-${ci + 1}`,
    templateId: tpl.id,
    context: ctx,
    turns: tpl.turns.map(([q, route], turnIndex) => ({
      question: q,
      expectedRoute: route,
      context: ctx,
      turnIndex
    })),
    sourceIndex: ti * CONTEXTS.length + ci
  }))
)

export const AI_EVAL_FULL_META = {
  core: AI_EVAL_CORE_QUESTIONS.length,
  fullQuestions: AI_EVAL_FULL_QUESTIONS.length,
  scripts: AI_EVAL_SCRIPTS.length
}
