/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 反馈发件中继配置。
 *
 * 反馈用开发者自己的 QQ 邮箱做 SMTP 中继：既当发件账号，也当收件箱（反馈直接
 * 落在开发者 QQ 里）。用户侧只需要"填自己邮箱 → 收验证码 → 验证"，无需懂 SMTP。
 *
 * ⚠ 安全提示：这串 QQ 授权码会随安装包一起分发（否则用户端发不出信）。它是
 *    应用专用码、仅用于发信、有日限额，被提取后滥用空间有限；不要在这里放
 *    QQ 登录密码。真要更稳妥，可后续换成企业邮箱 / 独立发件 API。
 */
const FEEDBACK_RELAY = {
  host: 'smtp.qq.com',
  port: 465,
  secure: true,
  user: '3081554731@qq.com',
  pass: 'vpihvvhpaqnhddfb',
  from: '3081554731@qq.com'
}

module.exports = { FEEDBACK_RELAY }
