/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 本地模型预热（J4）——从启动路径搬出来，改为**首次打开 AI 时才预热**。
 *
 * 原来在 App.vue 里：每次启动后 800ms 检查有没有装模型，装了就直接 load。
 * 两个问题：
 *   · 不用 AI 的用户也在为 4B/8B 模型掏内存（应用常年挂托盘时这笔账一直在）；
 *   · 启动路径上多了一次几秒的模型加载 —— 而启动本就是"越快越好"的地方。
 * 现在由 chatSession.initSession()（AI 面板/AI 页挂载时）调一次，只跑一趟；
 * 闸门仍沿用「润色」开关（叙述层不走模型的用户不预热），真正需要时按需再加载。
 */
import { llmAvailable, llmLoad, llmListModels } from '../llmClient'
import { isNarrationEnabled } from './narrate'

let warmed = false

export function warmUpLocalModel() {
  if (warmed) return
  warmed = true
  if (!isNarrationEnabled() || !llmAvailable()) return
  setTimeout(async () => {
    try {
      const lm = await llmListModels()
      const installed = !!(lm && lm.ok && (lm.tiers || []).some((/** @type {any} */ t) => t.installed))
      if (!installed) return
      await llmLoad()
    } catch (_) {
      /* 预热失败不打扰：状态机降级，提问时按需再加载 */
    }
  }, 300)
}
