/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 解析当前提交（gitHead），用于崩溃报告 / 诊断包把问题定位到**版本 + 提交**。
 *
 * 打包产物里没有 .git，所以提交号在构建期烘焙进 resources/git-head.json
 * （见 scripts/write-git-head.mjs + electron-builder.yml extraResources）；
 * dev 下退回 `git rev-parse HEAD`，拿不到就返回空串，绝不在崩溃路径上抛错。
 */

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

/** @type {string} */
let cached = ''
let resolved = false

/** 打包后：读 resources/git-head.json。 */
function readPackagedGitHead() {
  try {
    const file = path.join(process.resourcesPath, 'git-head.json')
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    return data && data.gitHead ? String(data.gitHead).slice(0, 12) : ''
  } catch (_) {
    return ''
  }
}

/** dev：git rev-parse HEAD（失败返回空串）。 */
function readDevGitHead() {
  try {
    const r = spawnSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      shell: process.platform === 'win32',
      timeout: 5000
    })
    return (r.stdout || '').trim().slice(0, 12)
  } catch (_) {
    return ''
  }
}

function gitHead() {
  if (!resolved) {
    cached = readPackagedGitHead() || readDevGitHead()
    resolved = true
  }
  return cached
}

module.exports = { gitHead }
