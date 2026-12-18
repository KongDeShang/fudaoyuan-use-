/**
 * chatSession 的替身（组件测试用）。
 *
 * 为什么单独放一个文件：`vi.mock` 的工厂**不能引用测试文件里的变量**（会被提升到 import 之前），
 * 但它可以动态 import 一个模块。于是替身写成模块，测试与组件拿到的是**同一份** ref ——
 * 测试改 messages.value，组件下一次渲染就读到新值。
 */
import { ref } from 'vue'
import { vi } from 'vitest'

export const messages = ref([])
export const inputText = ref('')
export const busy = ref(false)
export const noModel = ref(false)
export const activeTruncated = ref(false)
export const generating = ref(false)
export const writePending = ref(null)
export const waitPhase = ref('idle')
export const busySince = ref(0)
export const llmState = ref('unavailable')
export const llmTag = ref({ type: 'info', text: '快速问答（免模型）' })
export const liveThinking = ref('')
export const liveAnswer = ref('')
export const liveProgress = ref(null)
export const lastTask = ref(null)

export const sendMessage = vi.fn(async () => {})
export const quickAsk = vi.fn(async () => {})
export const sendLens = vi.fn(async () => {})
export const copyAnswer = vi.fn(async () => {})
export const toTask = vi.fn(async () => {})
export const initSession = vi.fn(async () => {})
export const refreshModelPresence = vi.fn(async () => {})
export const confirmWriteProposal = vi.fn(async () => {})
export const cancelWriteProposal = vi.fn(async () => {})
export const rollbackWriteProposal = vi.fn(async () => {})
export const uploadImportFile = vi.fn(async () => ({ ok: true }))
export const refineFileImport = vi.fn(() => ({ ok: true }))
export const confirmFileImport = vi.fn(async () => ({ ok: true }))
export const cancelFileImport = vi.fn(() => ({ ok: true }))
export const rollbackFileImport = vi.fn(() => ({ ok: true }))
export const importPending = vi.fn(() => true)
export const stopGenerating = vi.fn(async () => {})
export const materializeReportCards = vi.fn(async () => {})
export const rollbackTo = vi.fn(async () => {})
export const continueMessage = vi.fn(async () => {})
export const openSession = vi.fn()
export const setAiContext = vi.fn()
export const continueLastTask = vi.fn(async () => {})

export function resetChatSessionMock() {
  messages.value = []
  inputText.value = ''
  busy.value = false
  noModel.value = false
  activeTruncated.value = false
  generating.value = false
  writePending.value = null
  waitPhase.value = 'idle'
  busySince.value = 0
  llmState.value = 'unavailable'
  llmTag.value = { type: 'info', text: '快速问答（免模型）' }
  liveThinking.value = ''
  liveAnswer.value = ''
  liveProgress.value = null
  lastTask.value = null
}
