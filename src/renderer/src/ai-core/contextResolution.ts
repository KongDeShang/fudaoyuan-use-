/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * AI 指代消解与上下文行。
 *
 * 只做**无歧义替换**：
 *   · 「这个班 / 本班 / 我们班」→ 当前工作范围的班级；
 *   · 「他 / 她 / 这个学生 / 该生」→ 当前打开的学生；
 *   · 当前学期保留原词（规则层的学期解析已经认「这学期」）；
 *   · 没有上下文时**不猜**，返回一个 `needs`，由界面只问一个关键问题。
 *
 * @typedef {{ className?:string, semesterLabel?:string, studentId?:string, studentName?:string, page?:string }} AiContext
 * @typedef {{ question:string, needs:''|'class'|'student', changed:boolean }} ResolvedQuestion
 */

const CLASS_REF = /这个班|这个班级|本班|班里|我们班|该班/g
const STUDENT_REF = /这个学生|这名学生|该生/g
// 「其他」「他们」不是指当前学生；只替换独立的他/她。
const PRONOUN_REF = /(?<!其)他(?!人|们)|(?<!其)她(?!人|们)/g

/**
 * @param {string} question
 * @param {AiContext} [context]
 * @returns {ResolvedQuestion}
 */
export function resolveQuestionContext(question: any, context: any = {}) {
  const original = String(question || '').trim()
  if (!original) return { question: '', needs: '', changed: false }

  const className = String(context.className || '').trim()
  const studentName = String(context.studentName || '').trim()
  const mentionsClass = CLASS_REF.test(original)
  CLASS_REF.lastIndex = 0
  const mentionsStudent = STUDENT_REF.test(original) || PRONOUN_REF.test(original)
  STUDENT_REF.lastIndex = 0
  PRONOUN_REF.lastIndex = 0

  if (mentionsStudent && !studentName) {
    return { question: original, needs: 'student', changed: false }
  }
  if (mentionsClass && !className) {
    return { question: original, needs: 'class', changed: false }
  }

  let text = original
  if (className) text = text.replace(CLASS_REF, className)
  if (studentName) {
    text = text.replace(STUDENT_REF, studentName)
    text = text.replace(PRONOUN_REF, studentName)
  }
  CLASS_REF.lastIndex = 0
  STUDENT_REF.lastIndex = 0
  PRONOUN_REF.lastIndex = 0
  return { question: text, needs: '', changed: text !== original }
}

/** 缺上下文时只问一个关键问题。 */
export function clarificationFor(needs: any) {
  if (needs === 'student') {
    return '你指的是哪位学生？可以说姓名，或先在学生档案里打开他。'
  }
  if (needs === 'class') {
    return '你指的是哪个班？可以说班级名，或先在顶部把工作范围切到某个班。'
  }
  return ''
}

/**
 * 给本地模型/查询层看的上下文行。
 * 不把整份工作台状态塞进去，只放四个会改变指代含义的字段。
 * @param {AiContext} context
 * @returns {string[]}
 */
export function contextLines(context: any = {}) {
  const out = []
  const className = String(context.className || '').trim()
  const semester = String(context.semesterLabel || '').trim()
  const student = String(context.studentName || '').trim()
  const page = String(context.page || '').trim()
  if (className) out.push(`当前班级：${className}`)
  if (semester) out.push(`当前学期：${semester}`)
  if (student) out.push(`当前学生：${student}`)
  if (page) out.push(`当前页面：${page}`)
  return out
}

/** 面板顶部那一行：班级 · 学期（有学生时再带姓名）。 */
export function contextLabel(context: any = {}) {
  const className = String(context.className || '').trim() || '全部班级'
  const semester = String(context.semesterLabel || '').trim()
  const student = String(context.studentName || '').trim()
  return [className, semester, student].filter(Boolean).join(' · ')
}
