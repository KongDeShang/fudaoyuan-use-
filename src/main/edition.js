/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const fs = require('fs')
const path = require('path')

/**
 * 单安装包的角色判定（ADR-010）：安装向导在安装目录写 edition.json，
 * 主进程在 app.whenReady 之前按它取产品身份；环境变量优先（开发/测试）。
 *
 * 优先级：
 *   1. EDU_APP_EDITION 环境变量（vite/CI 注入的构建期身份、开发模式）；
 *   2. 安装目录下的 edition.json（NSIS 角色页写入，`{ "edition": "cadre" | "counselor" }`）；
 *   3. 默认 counselor。
 *
 * 这个文件不 import electron，纯 node 可测（tests/edition.test.js）。
 *
 * @param {{env?: Record<string, string|undefined>, execPath?: string, read?: Function}} [deps]
 * @returns {'counselor'|'cadre'}
 */
function resolveEdition(deps = {}) {
  const env = deps.env || process.env
  const declared = String(env.EDU_APP_EDITION || '').trim()
  if (declared === 'counselor' || declared === 'cadre') return declared

  const execPath = deps.execPath || process.execPath
  const read = deps.read || ((/** @type {string} */ p) => fs.readFileSync(p, 'utf8'))
  try {
    // 安装目录 = 可执行文件所在目录（NSIS 把 edition.json 与 exe 放在同一层）
    const marker = path.join(path.dirname(execPath), 'edition.json')
    const parsed = JSON.parse(read(marker))
    if (parsed && parsed.edition === 'cadre') return 'cadre'
  } catch (_) {
    // 没有文件/读不出/不是 JSON：按默认 counselor，绝不因此启动失败
  }
  return 'counselor'
}

module.exports = { resolveEdition }
