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
 * 继续重试整个 userData 目录。清理单位必须是产品专属的 userData 根目录，
 * 不能接收任意路径。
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
 * 生成 Windows 清理脚本。目录通过环境变量传入，不把目标路径直接拼进脚本，
 * 避免空格、括号等字符改变批处理命令结构。
 * @param {string} scriptPath
 * @returns {string}
 */
function windowsPurgeScript(scriptPath) {
  return [
    '@echo off',
    'setlocal enableextensions',
    'timeout /t 3 /nobreak >nul 2>&1',
    'set /a eduPurgeAttempts=0',
    ':eduPurgeRetry',
    'if not exist "%EDU_WORKBENCH_PURGE_DIR%" goto eduPurgeDone',
    'rmdir /s /q "%EDU_WORKBENCH_PURGE_DIR%" >nul 2>&1',
    'if not exist "%EDU_WORKBENCH_PURGE_DIR%" goto eduPurgeDone',
    'set /a eduPurgeAttempts+=1',
    'if %eduPurgeAttempts% GEQ 30 goto eduPurgeFailed',
    'timeout /t 1 /nobreak >nul 2>&1',
    'goto eduPurgeRetry',
    ':eduPurgeFailed',
    `del "${scriptPath}" >nul 2>&1`,
    'exit /b 1',
    ':eduPurgeDone',
    `del "${scriptPath}" >nul 2>&1`,
    'exit /b 0',
    ''
  ].join('\r\n')
}

/**
 * 安排应用退出后补删 userData。只接受 `%APPDATA%` 的直接子目录，
 * 防止误把整个 AppData、安装目录或用户目录交给递归删除。
 *
 * @param {{dir:string, appDataRoot:string, fsImpl?:any, pathImpl?:any,
 *   osImpl?:any, spawnImpl?:Function, env?:Record<string,string|undefined>,
 *   platform?:string, now?:()=>number}} o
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
  now = Date.now
}) {
  if (!isDirectChildOf(dir, appDataRoot, pathImpl)) {
    return { ok: false, error: '拒绝清理非产品数据目录' }
  }
  if (platform !== 'win32') {
    return { ok: false, error: '退出后补删目前仅支持 Windows' }
  }

  const scriptPath = pathImpl.join(
    osImpl.tmpdir(),
    `edu-workbench-purge-${process.pid}-${now()}.cmd`
  )
  try {
    fsImpl.writeFileSync(scriptPath, windowsPurgeScript(scriptPath), 'utf8')
    const child = spawnImpl(
      'cmd.exe',
      ['/d', '/s', '/c', `"${scriptPath.replace(/"/g, '""')}"`],
      {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: {
          ...env,
          EDU_WORKBENCH_PURGE_DIR: pathImpl.resolve(String(dir))
        }
      }
    )
    if (child && typeof child.unref === 'function') child.unref()
    return { ok: true, scriptPath }
  } catch (error) {
    try { fsImpl.rmSync(scriptPath, { force: true }) } catch (_) {}
    return { ok: false, error: String((error && error.message) || error) }
  }
}

module.exports = {
  isDirectChildOf,
  windowsPurgeScript,
  scheduleDeferredUserDataPurge
}
