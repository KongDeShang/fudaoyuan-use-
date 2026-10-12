import { describe, it, expect } from 'vitest'
import { readableIpcError } from '../src/renderer/src/utils/ipcError.js'

/**
 * IPC 错误话术（深度测试·第三层：错误话术）。
 *
 * 这是**用户唯一能看到的那半句**：主进程写的原因被 Electron 套了一层壳，
 * 不剥壳就会显示 "Error invoking remote method 'docs:addFile': Error: 不支持的文件类型"，
 * 用户不仅看不懂，还会以为是自己点错了 —— 而真相往往是"这个类型本来就不收"。
 */

describe('readableIpcError：给用户看的那半句', () => {
  it('剥掉 Electron 的 invoke 外壳，只留主进程写的原因', () => {
    const e = new Error("Error invoking remote method 'docs:addFile': Error: 不支持的文件类型：.exe")
    expect(readableIpcError(e)).toBe('不支持的文件类型：.exe')
  })

  it('没有外壳时原样交回（渲染层自己的错误本来就是人话）', () => {
    expect(readableIpcError(new Error('读文件失败'))).toBe('读文件失败')
  })

  it('英文内部错误翻成人话（结构化克隆失败不该让用户猜英文）', () => {
    expect(readableIpcError(new Error('An object could not be cloned.'))).toBe('数据无法传给后台进程（内部错误）')
  })

  it('各种空值都给得出"未知原因"，不给用户看 undefined / [object Object]', () => {
    for (const v of [null, undefined, '', {}, []]) {
      const out = readableIpcError(v)
      expect(typeof out).toBe('string')
      expect(out.length).toBeGreaterThan(0)
      expect(out).not.toContain('undefined')
      expect(out).not.toContain('[object')
    }
  })

  it('字符串错误（不是 Error 实例）也认', () => {
    expect(readableIpcError('Error invoking remote method \'x:y\': Error: 拒绝写入')).toBe('拒绝写入')
  })
})
