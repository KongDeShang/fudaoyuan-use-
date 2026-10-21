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
    title: '还缺一个条件',
    detail: '补上学生或班级，我就能继续查。',
    actionLabel: '补上姓名或班级',
    retryable: false
  },
  [FAILURE_CODES.unparsed]: {
    title: '没太听懂这句',
    detail: '换个说法，或者带上姓名、班级再问一次。',
    actionLabel: '换个问法',
    retryable: false
  },
  [FAILURE_CODES.studentNotFound]: {
    title: '没找到这个学生',
    detail: '请检查姓名是否准确，或先到学生档案里确认。',
    actionLabel: '查看学生档案',
    retryable: false,
    route: '/students'
  },
  [FAILURE_CODES.classNotFound]: {
    title: '没找到这个班级',
    detail: '请检查班级名，或先在顶部切换工作范围。',
    actionLabel: '检查班级',
    retryable: false
  },
  [FAILURE_CODES.timeRangeUnclear]: {
    title: '时间范围不明确',
    detail: '可以说明是本周、本月还是这学期。',
    actionLabel: '补上时间范围',
    retryable: false
  },
  [FAILURE_CODES.dataEmpty]: {
    title: '本机暂无这类记录',
    detail: '这不是模型不会，而是当前数据里还没有可用的记录。',
    actionLabel: '去录入数据',
    retryable: false
  },
  [FAILURE_CODES.capabilityGap]: {
    title: '这个问题暂时答不了',
    detail: '可以改成查学生、班级、成绩、考勤、谈话、预警或待办。',
    actionLabel: '换个问法',
    retryable: false
  },
  [FAILURE_CODES.needsStrongerModel]: {
    title: '这次分析没接住',
    detail: '本机数据结果还在；换个更具体的问题再试一次。',
    actionLabel: '换个问法',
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
    actionLabel: '换个问法',
    retryable: false
  },
  [FAILURE_CODES.casualEmpty]: {
    title: '这次没答好',
    detail: '先在输入框里改一改，再发送。',
    actionLabel: '换个说法',
    retryable: false,
    draft: true
  }
})

/** @param {string} code */
export function failureFor(code) {
  const key = String(code || '')
  const hit = /** @type {Record<string, any>} */ (MAP)[key]
  if (!hit) return null
  return { code: key, ...hit }
}

/**
 * 从当前回答上下文推断一个失败原因。没有失败就返回空串。
 * @param {{answer?:object, route?:string, missing?:string[], timedOut?:boolean, toolFailed?:boolean, modelState?:string}} [ctx]
 */
export function inferFailureCode(ctx = {}) {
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
