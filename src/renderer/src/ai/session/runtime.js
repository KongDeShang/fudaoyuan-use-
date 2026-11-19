// @ts-check
import { computed, reactive, ref } from 'vue'
import { llmAvailable, llmListModels, llmStatus } from '../../utils/llmClient'

/**
 * AI 会话的运行时状态（T2-B1 第一刀，从 utils/ai/chatSession.js 抽出）。
 *
 * 这一层只管「应用级单例状态」与模型状态刷新，不认识业务流程；
 * 会话持久化、提问编排仍在 chatSession（后续继续拆）。
 * 模块级 ref = 单例：AI 页与全局抽屉共用同一份，不另建 Pinia。
 */
export const messages = ref([])
export const inputText = ref('')

/** 当前工作上下文（班级 / 学期 / 学生 / 页面），由界面写入；不落盘。 */
export const aiContext = reactive({
  className: '',
  semesterLabel: '',
  studentId: '',
  studentName: '',
  page: ''
})

const AI_CONTEXT_KEYS = /** @type {const} */ (['className', 'semesterLabel', 'studentId', 'studentName', 'page'])

/** @param {Record<string, any>} [patch] */
export function setAiContext(patch = {}) {
  for (const key of AI_CONTEXT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) aiContext[key] = String(patch[key] || '')
  }
}

/** 上一轮任务（问题 + 结论摘要），用于「继续上次那件事」。 */
export const lastTask = ref(null)
/** 一次提问从“算”到“上屏”的全过程是否还在进行（期间禁用输入）。 */
export const busy = ref(false)
/** 本轮等待的阶段：idle | local-data | model。只用于挑等待文案。 */
export const waitPhase = ref('idle')
/** 本轮开始时刻（毫秒）。界面用它判断模型是不是已经加载太久了。 */
export const busySince = ref(0)
/**
 * 排队中的下一问（2026-11-03 批 3）。
 *
 * Agent 跑长问题时（CPU 上一次 30–90s），用户新提问此前被 sendMessage 直接
 * return **静默丢弃**——打好的字消失、没有任何解释。现在改为排队：
 * 当前轮结束的 finally 里自动发送。上限 1 条，后提交的覆盖先提交的
 * （用户最新的意图优先）。
 *
 * 不落盘：排队只是这一瞬间的编排状态，重启即弃，不属于会话历史。
 * 用户消息也**不在排队时上屏**——真正发送时才上屏；被覆盖的那条如果上过屏，
 * 会变成一条永远没有回答的孤儿问题。
 */
export const pendingAsk = ref('')
/** 思考过程流式缓冲；只展示，不参与校验，不落盘。 */
export const liveThinking = ref('')
/** 回答正文流式缓冲；只展示，不参与校验，不落盘。 */
export const liveAnswer = ref('')
/** 当前真实工具步骤（只存标签，不存工具返回正文）。 */
export const liveProgress = ref(null)
/** 一个档位都没装：界面把“有些复杂问题为什么答不了”说出来。 */
export const noModel = ref(false)

/** 引擎状态：idle|loading|ready|generating|failed|unavailable。 */
export const llmState = ref('unavailable')
/** 本机当前加载的模型档位 id（light/plus/strong），'' = 还不知道。 */
export const llmTierId = ref('')

export const llmTag = computed(() => {
  switch (llmState.value) {
    case 'ready':
    case 'generating':
      return { type: 'success', text: '本地模型已就绪' }
    case 'loading':
      return { type: 'warning', text: '本地模型加载中…' }
    case 'failed':
      return { type: 'danger', text: '本地模型不可用（仍可快速问答）' }
    default:
      // 2026-11-19「最后一厘米」1.1：原「内置统计应答」是实现层说法，
      // 用户不知道它意味着「没装模型也能用」。这里直接说人话。
      return { type: 'info', text: '快速问答（免模型）' }
  }
})

export async function refreshStatus() {
  try {
    const st = await llmStatus()
    llmState.value = st.state
    if (st && st.currentTierId) llmTierId.value = st.currentTierId
  } catch (_) { /* 浏览器模式等场景，保持 unavailable 即可 */ }
}

export async function refreshModelPresence() {
  if (!llmAvailable()) return
  try {
    const lm = await llmListModels()
    noModel.value = !(lm && lm.ok && (lm.tiers || []).some((/** @type {any} */ t) => t.installed))
  } catch (_) { noModel.value = false }
}
