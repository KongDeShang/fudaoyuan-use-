/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { ElLoading } from 'element-plus'

/**
 * 统一的「进行中」反馈（UX 计划 · 批次 A）。
 *
 * 异步动作（解析 / 导出 / 生成）在等待期间用全屏 loading 告诉用户「正在做」，
 * 结束时自动收起；结果原样透传，异常原样抛出 —— 成败提示仍由调用方决定，
 * 这里只负责那一段「点了之后不要一片安静」。
 *
 * @template T
 * @param {() => Promise<T>} fn
 * @param {{text?: string}} [options]
 * @returns {Promise<T>}
 */
export async function withBusy(fn, { text = '正在处理…' } = {}) {
  const loading = ElLoading.service({
    lock: true,
    text,
    background: 'rgba(0, 0, 0, 0.35)'
  })
  try {
    return await fn()
  } finally {
    loading.close()
  }
}
