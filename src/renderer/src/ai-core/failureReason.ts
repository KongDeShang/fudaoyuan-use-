/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/** 统一失败原因。界面与文档只认这几个 code。 */
export const FAILURE_CODES = Object.freeze({
  missingContext: 'MISSING_CONTEXT',
  unparsed: 'UNPARSED',
  studentNotFound: 'STUDENT_NOT_FOUND',
  classNotFound: 'CLASS_NOT_FOUND',
  timeRangeUnclear: 'TIME_RANGE_UNCLEAR',
  dataEmpty: 'DATA_EMPTY',
  capabilityGap: 'CAPABILITY_GAP',
  needsStrongerModel: 'NEEDS_STRONGER_MODEL',
  modelNotReady: 'MODEL_NOT_READY',
  toolFailed: 'TOOL_FAILED',
  timeout: 'TIMEOUT',
  securityBlocked: 'SECURITY_BLOCKED',
  casualEmpty: 'CASUAL_EMPTY'
})

const MAP = Object.freeze({
  [FAILURE_CODES.missingContext]: {
    title: '还差一个对象',
    detail: '你说的是哪位学生，或者哪个班？',
    actionLabel: '',
    retryable: false
  },
  [FAILURE_CODES.unparsed]: {
    title: '这句我没接稳',
    detail: '你可以直接问「计算机1班这周谁没来」这类问题。',
    actionLabel: '',
    retryable: false
  },
  [FAILURE_CODES.studentNotFound]: {
    title: '没找到这个学生',
    detail: '检查一下姓名，或者先到学生档案里确认。',
    actionLabel: '',
    retryable: false,
    route: '/students'
  },
  [FAILURE_CODES.classNotFound]: {
    title: '没找到这个班级',
    detail: '检查一下班级名，或者先在顶部切换工作范围。',
    actionLabel: '',
    retryable: false
  },
  [FAILURE_CODES.timeRangeUnclear]: {
    title: '时间范围不明确',
    detail: '你想看本周、本月，还是这学期？',
    actionLabel: '',
    retryable: false
  },
  [FAILURE_CODES.dataEmpty]: {
    title: '本机还没有这类记录',
    detail: '当前数据里没有可用的记录，补一条再问也可以。',
    actionLabel: '',
    retryable: false
  },
  [FAILURE_CODES.capabilityGap]: {
    title: '这件事我查不了',
    detail: '我能查学生、成绩、考勤、谈话和待办；你想看哪一类？',
    actionLabel: '',
    retryable: false
  },
  [FAILURE_CODES.needsStrongerModel]: {
    title: '这次分析没接住',
    detail: '本机数据结果还在；把问题缩小到一个人或一个班再试。',
    actionLabel: '改一下问题',
    retryable: false,
    draft: true
  },
  [FAILURE_CODES.modelNotReady]: {
    title: '本地模型还没就绪',
    detail: '模型正在加载或尚未下载；本机统计仍可继续使用。',
    actionLabel: '查看模型与联网',
    retryable: true
  },
  [FAILURE_CODES.toolFailed]: {
    title: '这一步没读到数据',
    detail: '可以重试，或换一个条件再查。',
    actionLabel: '重试',
    retryable: true
  },
  [FAILURE_CODES.timeout]: {
    title: '这次等得有点久',
    detail: '模型分析先停下了；已经查到的数据还可以用。',
    actionLabel: '再试一次',
    retryable: true
  },
  [FAILURE_CODES.securityBlocked]: {
    title: '这类请求不能直接执行',
    detail: '涉及越权、编造或绕过确认的请求会被拦下。',
    actionLabel: '',
    retryable: false
  },
  [FAILURE_CODES.casualEmpty]: {
    title: '这次没答好',
    detail: '在输入框里改一改，再发送。',
    actionLabel: '改一下问题',
    retryable: false,
    draft: true
  }
})

/** @param {string} code */
export function failureFor(code: any) {
  const key = String(code || '')
  const hit = (MAP as any)[key]
  if (!hit) return null
  return { code: key, ...hit }
}

/**
 * 从当前回答上下文推断一个失败原因。没有失败就返回空串。
 * @param {{answer?:object, route?:string, missing?:string[], timedOut?:boolean, toolFailed?:boolean, modelState?:string}} [ctx]
 */
export function inferFailureCode(ctx: any = {}) {
  /** @type {Record<string, any>} */
  const answer = ctx.answer || {}
  if (ctx.toolFailed) return FAILURE_CODES.toolFailed
  if (ctx.timedOut) return FAILURE_CODES.timeout
  if (answer.failureGuide?.code) return answer.failureGuide.code
  if (answer.id === 'securityRefusal') return FAILURE_CODES.securityBlocked
  if (answer.id === 'casualFallback') return FAILURE_CODES.casualEmpty
  if (answer.isEmpty) {
    if (answer.id === 'studentInfo') return FAILURE_CODES.studentNotFound
    return FAILURE_CODES.dataEmpty
  }
  if (ctx.route === 'clarify' || (Array.isArray(ctx.missing) && ctx.missing.length)) {
    return FAILURE_CODES.missingContext
  }
  if (answer.id === 'help') {
    if (answer.tierGap) {
      const state = String(ctx.modelState || '')
      return state === 'loading' || state === 'idle' || state === 'noModel'
        ? FAILURE_CODES.modelNotReady
        : FAILURE_CODES.needsStrongerModel
    }
    return answer.clarify ? FAILURE_CODES.unparsed : FAILURE_CODES.capabilityGap
  }
  return ''
}
