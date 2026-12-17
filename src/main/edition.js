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
 * 主进程在 app.whenReady 之前按它取产品身份。
 *
 * 优先级（**打包后与开发模式不同**，这一点是安全边界，不要合并）：
 *   1. 开发模式（未打包）或"进程内已锁定"时：`EDU_APP_EDITION` 环境变量。
 *      —— 开发/CI 的两端构建、以及 `src/main/cadre.js` 这个独立入口都靠它。
 *   2. `edition.json`（安装目录，NSIS 角色页写入，`{ "edition": "cadre" | "counselor" }`）。
 *   3. 默认 counselor。
 *
 * ## 为什么打包后不再认环境变量（5.3.1 补）
 *
 * 原来的顺序是"环境变量永远第一"。于是打包后的班干部版可以被这样启动：
 *
 *     set EDU_APP_EDITION=counselor && 教育工作台.exe
 *
 * 后果不是"少几个按钮"，而是**整个产品翻面**：加载辅导员的渲染产物、
 * 使用辅导员的 `userData`（`%APPDATA%\edu-workbench`）、注册全部辅导员域。
 * 装的时候明确选了"班干部"，一行 `set` 就绕开了——`AGENTS.md` §4 的
 * "装后不可切换角色"和"两端绝不共用 userData"同时失守。
 *
 * 但环境变量不能一刀切禁掉：独立班委包的入口 `src/main/cadre.js` 就是
 * 在**进程内**写 `EDU_APP_EDITION='cadre'` 再 require 主进程的。所以区分
 * "进程内自己写的"与"外面带进来的"——前者由 `envLocked` 标记（同一次进程里、
 * 文件加载期写入，外部的同名变量在它之前就存在、会被它覆盖）。
 *
 * 这个文件不 import electron，纯 node 可测（tests/edition.test.js）。
 *
 * @param {{env?: Record<string, string|undefined>, execPath?: string, read?: Function,
 *   isPackaged?: boolean, envLocked?: boolean}} [deps]
 * @returns {{edition: 'counselor'|'cadre', envDeclared: string, envIgnored: boolean}}
 */
function resolveEditionDetail(deps = {}) {
  const env = deps.env || process.env
  const isPackaged = deps.isPackaged === true
  const envLocked = deps.envLocked === true
  const declared = String(env.EDU_APP_EDITION || '').trim()
  const declaredValid = declared === 'counselor' || declared === 'cadre'

  // 打包后只认"进程内锁定"的身份；开发模式照旧认环境变量。
  const trustEnv = !isPackaged || envLocked
  if (declaredValid && trustEnv) {
    return { edition: declared, envDeclared: declared, envIgnored: false }
  }

  let edition = /** @type {'counselor'|'cadre'} */ ('counselor')
  const execPath = deps.execPath || process.execPath
  const read = deps.read || ((/** @type {string} */ p) => fs.readFileSync(p, 'utf8'))
  try {
    // 安装目录 = 可执行文件所在目录（NSIS 把 edition.json 与 exe 放在同一层）
    const marker = path.join(path.dirname(execPath), 'edition.json')
    const parsed = JSON.parse(read(marker))
    if (parsed && parsed.edition === 'cadre') edition = 'cadre'
  } catch (_) {
    // 没有文件/读不出/不是 JSON：按默认 counselor，绝不因此启动失败
  }

  // 打包后外部塞了环境变量：不采用，但要让它在诊断日志里留下痕迹。
  return {
    edition,
    envDeclared: declaredValid ? declared : '',
    envIgnored: isPackaged && !envLocked && declaredValid
  }
}

/**
 * 只要角色的调用方（单测、llmEngine 等）用这个。
 * @param {Parameters<typeof resolveEditionDetail>[0]} [deps]
 * @returns {'counselor'|'cadre'}
 */
function resolveEdition(deps = {}) {
  return resolveEditionDetail(deps).edition
}

module.exports = { resolveEdition, resolveEditionDetail }
