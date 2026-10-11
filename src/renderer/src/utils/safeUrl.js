/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 只放行 http/https 的链接 —— 用在 `:href` 上。
 *
 * 为什么需要单独一个函数：`<a href>` 的值如果来自用户录入的数据（学习资料的
 * 网址就是自由文本），那么 `javascript:...` 这样的值会被渲染层当成**能点执行
 * 的脚本**。本应用有 contextIsolation + sandbox + `setWindowOpenHandler`
 * （只放行 http/https/mailto，其余一律 deny），所以即便点下去也走不通 ——
 * 但"点了没反应"本身也是缺陷，而且不该靠三道外围防线去兜一个 href。
 * 入口处认不出来就当普通文本显示，是这一层该做的判断。
 *
 * 与主进程 EXTERNAL_PROTOCOLS 是同一套口径（那里多了 mailto，因为那是"导航"；
 * 这里是"外链"，mailto 不是网页地址，不需要额外放行）。
 */
export const ALLOWED_URL_PROTOCOLS = ['http:', 'https:']

/**
 * @param {string} value 用户录入的网址
 * @returns {string} 可安全放进 href 的地址；不合法时返回空串（调用方据此显示成纯文本）
 */
export function safeUrl(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  try {
    const u = new URL(raw)
    return ALLOWED_URL_PROTOCOLS.includes(u.protocol) ? u.href : ''
  } catch (_) {
    // 没写协议的常见情况（"www.example.com"）在 URL 构造时就会抛错的，
    // 一并按普通文本处理 —— 自动补一个 https:// 会把用户写错的东西
    // 变成一条看起来像真的的链接。
    return ''
  }
}
