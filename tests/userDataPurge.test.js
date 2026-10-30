import { describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  isDirectChildOf,
  powershellPurgeScript,
  scheduleDeferredUserDataPurge
} from '../src/main/userDataPurge.js'

describe('userData 退出后补删', () => {
  it('只允许删除 AppData 的直接子目录', () => {
    const appData = path.join('C:', 'Users', 'tester', 'AppData', 'Roaming')
    expect(isDirectChildOf(path.join(appData, 'edu-workbench'), appData)).toBe(true)
    expect(isDirectChildOf(appData, appData)).toBe(false)
    expect(isDirectChildOf(path.join(appData, '..', 'Local'), appData)).toBe(false)
  })

  it('脚本等待父进程真正退出后才开始删除，并循环重试清理自身', () => {
    const script = powershellPurgeScript()
    expect(script).toContain('Get-Process -Id $parentPid')
    expect(script).toContain('EDU_WORKBENCH_PARENT_PID')
    expect(script).toContain('Remove-Item -LiteralPath $target -Recurse -Force')
    expect(script).toContain('$i -lt 120')
    expect(script).toContain('Remove-Item -LiteralPath $PSCommandPath -Force')
  })

  it('安排清理时不把目标路径拼进启动命令，只通过环境变量传入', () => {
    const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-purge-appdata-'))
    const target = path.join(appData, '班级 (实验) & 模型')
    fs.mkdirSync(target)
    const calls = []
    const result = scheduleDeferredUserDataPurge({
      dir: target,
      appDataRoot: appData,
      platform: 'win32',
      now: () => 123,
      parentPid: 4567,
      spawnImpl: (cmd, args, opts) => {
        calls.push({ cmd, args, opts })
        return { on() {}, unref() {} }
      }
    })

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].cmd).toBe('cmd.exe')
    expect(calls[0].args).toContain('start')
    expect(calls[0].args).toContain('-File')
    expect(calls[0].args.join(' ')).not.toContain('班级')
    expect(calls[0].opts.env.EDU_WORKBENCH_PURGE_DIR).toBe(target)
    expect(calls[0].opts.env.EDU_WORKBENCH_PARENT_PID).toBe('4567')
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

  it.skipIf(process.platform !== 'win32')('真实 PowerShell 脚本父进程不存在时会完成删除与自清理', async () => {
    const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-purge-live-'))
    const target = path.join(appData, '班级 (实验) & 模型')
    fs.mkdirSync(path.join(target, 'models'), { recursive: true })
    fs.writeFileSync(path.join(target, 'models', '4b.gguf'), 'model')

    const result = scheduleDeferredUserDataPurge({
      dir: target,
      appDataRoot: appData,
      parentPid: 999999
    })
    expect(result.ok).toBe(true)

    for (let i = 0; i < 120 && fs.existsSync(target); i += 1) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    expect(fs.existsSync(target)).toBe(false)
    fs.rmSync(appData, { recursive: true, force: true })
  }, 15000)
})
