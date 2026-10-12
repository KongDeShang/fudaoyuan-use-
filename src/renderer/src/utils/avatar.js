/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ==================================================
 *
 * 对话头像（2.3.4）：动画人物头像按辅导员性别区分男女。
 * public/ 下三张：avatar-male.png / avatar-female.png / avatar-ai.png。
 */

/** 用户（辅导员）动画头像：按性别取图，默认男 */
export function avatarFor(gender) {
  return String(gender || '') === '女' ? '/avatar-female.png' : '/avatar-male.png'
}

/** AI 助手动画头像（固定） */
export const AI_AVATAR = '/avatar-ai.png'
