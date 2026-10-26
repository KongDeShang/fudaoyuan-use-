/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 发布产物的判定与复核（第 5 期 · 补 B 的工程化缺口）。
 *
 * 这两件事原本都写在 release.js 里、且都没有测试 —— 而它们出错的后果都在**用户机器上**：
 * latest.yml 生成错了，客户端要么收不到更新、要么拉到对不上的文件，本地什么都看不出来。
 * 所以把纯逻辑挪到这里，用假 IO 把每条失败路径都验一遍。
 *
 * ## 修的是什么
 *
 * 1. **旧版本误判**：原来判「是不是本版本的包」用的是 `名字.includes(版本号)` ——
 *    子串匹配。版本 2.2.0 时，一个叫 `edu-workbench-12.2.0-setup.exe` 的**旧包**里
 *    也含 `2.2.0`，于是被当成当前版本的产物：latest.yml 照着旧包生成，
 *    版本号与内容对不上。改成**整名精确匹配**（artifactName 的模板只有一处）。
 *    顺带修掉一个假警告：脚本自己生成的固定名副本 `edu-workbench-setup.exe` 里没有版本号，
 *    下一次跑就会被报成「不属于本版本的安装包」。
 * 2. **latest.yml / blockmap 无复核**：写完就完事，没人回头看它指的文件在不在、
 *    sha512 与 size 对不对、差分的另一半（.blockmap）有没有生成 ——
 *    而这三样只要缺一样，**自动更新就断了**，且断在用户那边。
 */
const fs = require('node:fs')
const path = require('node:path')

/** 固定名副本（供落地页「始终下载最新」，由 release.js 复制生成） */
const STABLE_NAME = 'edu-workbench-setup.exe'

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 把产物名分成三类：当前版本 / 固定名副本 / 别的版本。
 *
 * 匹配用的是 electron-builder.yml 里 artifactName 的模板
 * （`edu-workbench-${version}-setup.${ext}`）—— 模板只有一处，这里跟着它走。
 *
 * @param {string[]} files 产物目录里的文件名
 * @param {string} version package.json 的 version
 * @returns {{current:string[], stable:string[], foreign:string[]}}
 */
function classifyArtifacts(files, version, { stableName = STABLE_NAME, exactPrefix = 'edu-workbench' } = {}) {
  const list = Array.isArray(files) ? files : []
  const exact = new RegExp('^' + escapeRe(exactPrefix) + '-' + escapeRe(version) + '-setup\\.exe$')
  const current = []
  const stable = []
  const foreign = []
  for (const f of list) {
    if (f === stableName) stable.push(f)
    else if (exact.test(f)) current.push(f)
    else foreign.push(f)
  }
  return { current, stable, foreign }
}

/**
 * 解析 latest.yml。**不是通用 YAML 解析器** —— 只认 release.js 自己写出来的那一种形状，
 * 也就够用了：复核的目的是抓「生成的东西自相矛盾」，不是解析任意 YAML。
 * 形状（见 release.js 的 latestYmlFor）：
 *   version / files[0].url / files[0].sha512 / files[0].size / path / sha512 / releaseDate
 */
function parseLatestYml(text) {
  const s = String(text == null ? '' : text)
  const out = { version: '', files: [], path: '', sha512: '' }
  const v = s.match(/^version:\s*(.+)$/m)
  if (v) out.version = v[1].trim()
  const p = s.match(/^path:\s*(.+)$/m)
  if (p) out.path = p[1].trim()
  const topSha = s.match(/^sha512:\s*(.+)$/m)
  if (topSha) out.sha512 = topSha[1].trim()
  // files 段里的每一条：`  - url: X` 后面跟着缩进的 sha512/size
  const block = s.match(/^files:\s*$([\s\S]*)/m)
  if (block) {
    const re = /^\s*-\s*url:\s*(.+)$/gm
    const entries = [...block[1].matchAll(re)]
    for (const m of entries) {
      const rest = block[1].slice(m.index + m[0].length)
      const sha = rest.match(/^\s+sha512:\s*(.+)$/m)
      const size = rest.match(/^\s+size:\s*(\d+)\s*$/m)
      out.files.push({
        url: m[1].trim(),
        sha512: sha ? sha[1].trim() : '',
        size: size ? Number(size[1]) : null
      })
    }
  }
  return out
}

/**
 * 复核一份 latest.yml 能不能真的驱动自动更新。
 *
 * IO 全部注入（`exists / size / sha512` 都是按<b>文件名</b>取值），于是每条失败路径
 * 都能用一个假目录验出来，不需要真造一个 250MB 的包。
 *
 * @param {object} o
 * @param {string} o.text latest.yml 的内容
 * @param {string} o.version 期望的版本号（package.json 的）
 * @param {{exists:(n:string)=>boolean, size:(n:string)=>number, sha512:(n:string)=>string}} o.io
 * @param {boolean} [o.expectBlockmap=true] 是否要求差分产物（electron-builder.yml 里开着）
 * @returns {{ok:boolean, problems:string[]}}
 */
function verifyLatestYml({ text, version, io, expectBlockmap = true }) {
  const problems = []
  const yml = parseLatestYml(text)
  if (!yml.version) problems.push('latest.yml 里没有 version')
  else if (String(yml.version) !== String(version)) {
    problems.push('latest.yml 的版本号是 ' + yml.version + '，而 package.json 是 ' + version)
  }
  if (!yml.files.length) problems.push('latest.yml 里没有 files 条目')
  for (const f of yml.files) {
    if (!f.url) { problems.push('files 条目缺 url'); continue }
    if (!io.exists(f.url)) { problems.push('latest.yml 指的安装包不在产物目录里：' + f.url); continue }
    if (f.size != null && io.size(f.url) !== f.size) {
      problems.push(f.url + ' 的 size 对不上（latest.yml ' + f.size + '，实算 ' + io.size(f.url) + '）')
    }
    if (!f.sha512) problems.push(f.url + ' 缺 sha512')
    else if (io.sha512(f.url) !== f.sha512) problems.push(f.url + ' 的 sha512 对不上')
    if (expectBlockmap && !io.exists(f.url + '.blockmap')) {
      problems.push('缺差分产物 ' + f.url + '.blockmap —— 没有它，老版本用户更新会失败')
    }
  }
  if (yml.path && yml.files.length && yml.path !== yml.files[0].url) {
    problems.push('path(' + yml.path + ') 与 files[0].url(' + yml.files[0].url + ') 不一致')
  }
  if (yml.sha512 && yml.files.length && yml.sha512 !== yml.files[0].sha512) {
    problems.push('顶层的 sha512 与 files[0].sha512 不一致')
  }
  return { ok: problems.length === 0, problems }
}

/** release.js 用的真实 IO（按产物目录取值） */
function dirIo(outDir) {
  return {
    exists: (n) => fs.existsSync(path.join(outDir, n)),
    size: (n) => fs.statSync(path.join(outDir, n)).size,
    sha512: (n) => require('node:crypto').createHash('sha512').update(fs.readFileSync(path.join(outDir, n))).digest('base64')
  }
}

module.exports = { classifyArtifacts, parseLatestYml, verifyLatestYml, dirIo, STABLE_NAME }