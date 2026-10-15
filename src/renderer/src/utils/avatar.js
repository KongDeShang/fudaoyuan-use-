/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ==================================================
 *
 * 对话头像（2.3.4）：动画人物头像按辅导员性别区分男女。
 * public/ 下三张：avatar-male.png / avatar-female.png / avatar-ai.png。
 *
 * ⚠️ 素材路径必须走 `import.meta.env.BASE_URL`（P0-7），绝不能写
 * `'/avatar-male.png'` 这类**绝对路径**：Vite 的 base:'./' 只重写 index.html
 * 与 import，不碰运行期字符串；打包版经 file:// 加载时，'/x.png' 会按盘根
 * 解析（file:///D:/x.png）→ 404 —— 用户实测"对话两侧头像全空"就是这个原因，
 * 而 dev 下一切正常，所以开发与截图中看不出来。
 * BASE_URL：dev = '/'，build = './'，相对文档 URL 解析，两者都落在正确目录。
 * 源码守卫：tests/assetPaths.test.js 禁止运行期绝对素材路径。
 */

const BASE = import.meta.env.BASE_URL

/** 用户（辅导员）动画头像：按性别取图，默认男 */
export function avatarFor(gender) {
  return String(gender || '') === '女' ? `${BASE}avatar-female.png` : `${BASE}avatar-male.png`
}

/** AI 助手动画头像（固定） */
export const AI_AVATAR = `${BASE}avatar-ai.png`
