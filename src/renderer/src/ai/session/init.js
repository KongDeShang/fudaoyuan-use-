// @ts-check
import { useAppStore } from '../../stores/appStore'
import { refreshModelPresence, refreshStatus } from './runtime'
import { restoreConversation } from './persistence'
import { warmUpLocalModel } from '../../utils/ai/warmup'

/** @type {Promise<void>|null} */
let initPromise = null
export function initSession() {
  if (!initPromise) initPromise = doInit()
  return initPromise
}

async function doInit() {
  const store = useAppStore()
  await store.initStore()
  restoreConversation()
  await refreshStatus()
  // 预热搬到这里（J4）：**首次打开 AI 时**才加载模型 —— 不用 AI 的人不再为
  // 4B/8B 常驻内存买单；warmup 内部只跑一次，且受「润色」开关闸门管。
  warmUpLocalModel()
  // 再查一下"到底有没有装模型"，好在界面上把"有些复杂问题为什么答不了"
  // 直接说出来，而不是让用户自己猜。
  await refreshModelPresence()
}
