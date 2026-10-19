/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 组装 Qwen 系 chat 模板。
 *
 * 单独抽出来的理由和 qaPrompt 一样：主进程、评测脚本必须用同一份模板。
 * `noThink` 会在 user 段末尾加 `/no_think`，assistant 段不再注入 thinking 标记；
 * 此时模型输出整段都是回答正文（见 ModelSession.generate 的 noThink 分支）。
 *
 * @param {string} userPrompt
 * @param {string} systemPrompt
 * @param {{ noThink?: boolean }} [opts]
 */
function buildChatPrompt(userPrompt, systemPrompt, { noThink = false } = {}) {
  const user = noThink ? `${userPrompt}\n/no_think` : userPrompt
  return [
    '<|im_start|>system\n' + systemPrompt + '<|im_end|>\n',
    '<|im_start|>user\n' + user + '<|im_end|>\n',
    noThink ? '<|im_start|>assistant\n' : '<|im_start|>assistant\n<|thinking_start|>'
  ].join('')
}

module.exports = { buildChatPrompt }
