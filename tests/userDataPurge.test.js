import { describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  isDirectChildOf,
  scheduleDeferredUserDataPurge,
  windowsPurgeScript
} from '../src/main/userDataPurge.js'

describe('userData 退出后补删', () => {
  it('只允许删除 AppData 的直接子目录', () => {
    const appData = path.join('C:', 'Users', 'tester', 'AppData', 'Roaming')
    expect(isDirectChildOf(path.join(appData, 'edu-workbench'), appData)).toBe(true)
    expect(isDirectChildOf(appData, appData)).toBe(false)
    expect(isDirectChildOf(path.join(appData, '..', 'Local'), appData)).toBe(false)
  })

  it('脚本先等待应用退出，再循环重试删除，并清理自身', () => {
    const script = windowsPurgeScript('C:\\Temp\\purge.cmd')
    expect(script).toContain('timeout /t 3')
    expect(script).toContain('rmdir /s /q "%EDU_WORKBENCH_PURGE_DIR%"')
    expect(script).toContain('if %eduPurgeAttempts% GEQ 30')
    expect(script).toContain('del "C:\\Temp\\purge.cmd"')
  })

  it('安排清理时不把目标路径拼进批处理命令，只通过环境变量传入', () => {
    const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-purge-appdata-'))
    const target = path.join(appData, '班级 (实验) & 模型')
    fs.mkdirSync(target)
    const calls = []
    const result = scheduleDeferredUserDataPurge({
      dir: target,
      appDataRoot: appData,
      platform: 'win32',
      now: () => 123,
      spawnImpl: (cmd, args, opts) => {
        calls.push({ cmd, args, opts })
        return { unref() {} }
      }
    })

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].cmd).toBe('cmd.exe')
    expect(calls[0].args.join(' ')).not.toContain('班级')
    expect(calls[0].opts.env.EDU_WORKBENCH_PURGE_DIR).toBe(target)
    expect(fs.readFileSync(result.scriptPath, 'utf8')).not.toContain('班级')
    fs.rmSync(result.scriptPath, { force: true })
    fs.rmSync(appData, { recursive: true, force: true })
  })

  it('拒绝 AppData 根本身与越界路径', () => {
    const appData = path.join('C:', 'Users', 'tester', 'AppData', 'Roaming')
    const result = scheduleDeferredUserDataPurge({
      dir: appData,
      appDataRoot: appData,
      platform: 'win32'
    })
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('拒绝') })
  })
})
