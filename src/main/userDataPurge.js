/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 退出后的数据目录补删。
 *
 * Chromium 的 Cache / Network / 本地模型 mmap 在主进程仍运行时可能一直被占用。
 * 应用内先把能删的都删掉，再由一个不持有这些文件的系统清理进程在应用退出后
 * 继续重试产品专属数据目录与 updater 缓存目录。清理单位必须是 AppData /
 * LocalAppData 的直接子目录，不能接收任意路径。
 */

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn: defaultSpawn } = require('child_process')

/**
 * @param {string} target
 * @param {string} appDataRoot
 * @param {any} pathImpl
 */
function isDirectChildOf(target, appDataRoot, pathImpl = path) {
  const resolvedTarget = pathImpl.resolve(String(target || ''))
  const resolvedRoot = pathImpl.resolve(String(appDataRoot || ''))
  return !!resolvedTarget
    && resolvedTarget !== resolvedRoot
    && pathImpl.dirname(resolvedTarget) === resolvedRoot
}

/**
 * 生成 Windows PowerShell 清理脚本。目录和父进程 PID 通过环境变量传入，
 * 不把目标路径直接拼进脚本，避免空格、括号等字符改变命令结构。
 * @returns {string}
 */
function powershellPurgeScript() {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    '$target = [string]$env:EDU_WORKBENCH_PURGE_DIR',
    '$parentPid = [int]$env:EDU_WORKBENCH_PARENT_PID',
    'if ([string]::IsNullOrWhiteSpace($target)) { exit 2 }',
    'while ($parentPid -gt 0 -and (Get-Process -Id $parentPid -ErrorAction SilentlyContinue)) {',
    '  Start-Sleep -Milliseconds 500',
    '}',
    'for ($i = 0; $i -lt 120; $i++) {',
    '  if (-not (Test-Path -LiteralPath $target)) { break }',
    '  Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction SilentlyContinue',
    '  if (-not (Test-Path -LiteralPath $target)) { break }',
    '  Start-Sleep -Seconds 1',
    '}',
    'if (Test-Path -LiteralPath $target) {',
    '  Remove-Item -LiteralPath $PSCommandPath -Force',
    '  exit 1',
    '}',
    'Remove-Item -LiteralPath $PSCommandPath -Force',
    'exit 0',
    ''
  ].join('\r\n')
}

/**
 * 安排应用退出后补删。只接受 AppData / LocalAppData 的直接子目录，
 * 防止误把整个 AppData、安装目录或用户目录交给递归删除。
 *
 * @param {{dir:string, appDataRoot:string, fsImpl?:any, pathImpl?:any,
 *   osImpl?:any, spawnImpl?:Function, env?:Record<string,string|undefined>,
 *   platform?:string, now?:()=>number, parentPid?:number}} o
 * @returns {{ok:boolean, scriptPath?:string, error?:string}}
 */
function scheduleDeferredUserDataPurge({
  dir,
  appDataRoot,
  fsImpl = fs,
  pathImpl = path,
  osImpl = os,
  spawnImpl = defaultSpawn,
  env = process.env,
  platform = process.platform,
  now = Date.now,
  parentPid = process.pid
}) {
  if (!isDirectChildOf(dir, appDataRoot, pathImpl)) {
    return { ok: false, error: '拒绝清理非产品数据目录' }
  }
  if (platform !== 'win32') {
    return { ok: false, error: '退出后补删目前仅支持 Windows' }
  }

  const scriptPath = pathImpl.join(
    osImpl.tmpdir(),
    `edu-workbench-purge-${process.pid}-${now()}.ps1`
  )
  try {
    fsImpl.writeFileSync(scriptPath, powershellPurgeScript(), 'utf8')
    const child = spawnImpl(
      'cmd.exe',
      [
        '/d',
        '/s',
        '/c',
        'start',
        '',
        '/b',
        'powershell.exe',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        // 以临时目录为工作目录，只传无空格的文件名，避开 cmd `start`
        // 对“带引号的第二个参数”误判为窗口标题的兼容性问题。
        '-File', pathImpl.basename(scriptPath)
      ],
      {
        cwd: osImpl.tmpdir(),
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: {
          ...env,
          EDU_WORKBENCH_PURGE_DIR: pathImpl.resolve(String(dir)),
          EDU_WORKBENCH_PARENT_PID: String(parentPid)
        }
      }
    )
    if (child && typeof child.on === 'function') child.on('error', () => {})
    if (child && typeof child.unref === 'function') child.unref()
    return { ok: true, scriptPath }
  } catch (error) {
    try { fsImpl.rmSync(scriptPath, { force: true }) } catch (_) {}
    return { ok: false, error: String((error && error.message) || error) }
  }
}

module.exports = {
  isDirectChildOf,
  powershellPurgeScript,
  scheduleDeferredUserDataPurge
}
