/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 递归统计目录体积（2.3.4 · G8：此前 diagnostics.js 与 llm/modelManager.js 各有
 * 一份手写实现，签名还不一样）。这里收敛成唯一一份：fs / path 可注入（单测），
 * maxDepth 封顶（防符号链接环 / 超深目录），任何读不到的条目按 0 跳过不抛。
 *
 * @param {string} dir 起始目录
 * @param {typeof import('fs')} fs   注入 fs（默认 node:fs）
 * @param {typeof import('path')} path 注入 path（默认 node:path）
 * @param {number} [maxDepth=Infinity] 目录深度封顶
 * @returns {number} 字节总数
 */
function dirSize(dir, fs = require('fs'), path = require('path'), maxDepth = Infinity) {
  let total = 0
  const walk = (/** @type {string} */ d, /** @type {number} */ depth) => {
    let names
    try {
      names = fs.readdirSync(d, { withFileTypes: true })
    } catch (_) {
      return
    }
    for (const ent of names) {
      const full = path.join(d, ent.name)
      try {
        if (ent.isDirectory()) {
          if (depth < maxDepth) walk(full, depth + 1)
        } else {
          total += fs.statSync(full).size
        }
      } catch (_) { /* 单个条目读不到就跳过 */ }
    }
  }
  walk(dir, 0)
  return total
}

module.exports = { dirSize }
