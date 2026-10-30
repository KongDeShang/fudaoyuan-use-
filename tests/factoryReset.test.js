import { describe, it, expect } from 'vitest'
import { runFactoryResetSteps } from '../src/renderer/src/utils/factoryReset.js'

/**
 * 恢复出厂的步骤编排（评审 0.2）。
 *
 * 这一组钉的是「失败必须说出来」：恢复出厂不可逆，原先那整段被一个空 catch 包着，
 * 任何一步抛错用户都看不到 —— 点了没反应，很容易以为已经清干净了。
 */

const okReset = async () => ({ ok: true, failed: [] })

describe('恢复出厂：每一步的失败都要如实收进 failures', () => {
  it('三步都成功 → 一条 failure 都没有', async () => {
    let cleared = 0
    const { failures } = await runFactoryResetSteps({
      isElectron: true,
      resetElectron: okReset,
      destroyStorage: async () => {},
      clearSession: () => { cleared++ }
    })
    expect(failures).toEqual([])
    expect(cleared).toBe(1)
  })

  it('清库抛错 → 记一条，且措辞说清是哪一步', async () => {
    const { failures } = await runFactoryResetSteps({
      isElectron: false,
      resetElectron: okReset,
      destroyStorage: async () => { throw new Error('配额不足') }
    })
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain('本地数据库')
    expect(failures[0]).toContain('配额不足')
  })

  it('非桌面端不去删数据目录（resetElectron 一次都不调）', async () => {
    let called = 0
    await runFactoryResetSteps({
      isElectron: false,
      resetElectron: async () => { called++; return okReset() },
      destroyStorage: async () => {}
    })
    expect(called).toBe(0)
  })

  it('主进程返回 ok:false + failed 清单 → 逐项进 failures', async () => {
    const { failures } = await runFactoryResetSteps({
      isElectron: true,
      resetElectron: async () => ({ ok: false, failed: [{ name: 'a.json' }, { name: 'b.json' }] }),
      destroyStorage: async () => {}
    })
    expect(failures).toEqual(['a.json', 'b.json'])
  })

  it('主进程返回补删状态时保留给设置页，用于提示退出后完成清理', async () => {
    const { failures, electronResult } = await runFactoryResetSteps({
      isElectron: true,
      resetElectron: async () => ({
        ok: true,
        failed: [],
        deferred: true,
        quitRequired: true,
        removedBytes: 1024
      }),
      destroyStorage: async () => {}
    })
    expect(failures).toEqual([])
    expect(electronResult).toMatchObject({ deferred: true, quitRequired: true, removedBytes: 1024 })
  })

  it('主进程整段抛错 → 也记一条（原先这个异常被空 catch 吞掉）', async () => {
    const { failures } = await runFactoryResetSteps({
      isElectron: true,
      resetElectron: async () => { throw new Error('IPC 断了') },
      destroyStorage: async () => {}
    })
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain('数据目录')
    expect(failures[0]).toContain('IPC 断了')
  })

  it('主进程返回 error 字段 → 进 failures', async () => {
    const { failures } = await runFactoryResetSteps({
      isElectron: true,
      resetElectron: async () => ({ ok: true, error: '目录被占用' }),
      destroyStorage: async () => {}
    })
    expect(failures).toEqual(['目录被占用'])
  })

  it('会话存储清不掉不记账（它只在本次会话内有效，不影响数据安全）', async () => {
    const { failures } = await runFactoryResetSteps({
      isElectron: false,
      resetElectron: okReset,
      destroyStorage: async () => {},
      clearSession: () => { throw new Error('隐私模式') }
    })
    expect(failures).toEqual([])
  })

  it('顺序：先停住本地存储，再让主进程删目录', async () => {
    const order = []
    await runFactoryResetSteps({
      isElectron: true,
      destroyStorage: async () => { order.push('storage') },
      resetElectron: async () => { order.push('electron'); return okReset() }
    })
    expect(order).toEqual(['storage', 'electron'])
  })

  it('两步都失败 → 两条都留着，不互相顶掉', async () => {
    const { failures } = await runFactoryResetSteps({
      isElectron: true,
      resetElectron: async () => ({ ok: false, failed: [{ name: 'x' }] }),
      destroyStorage: async () => { throw new Error('磁盘只读') }
    })
    expect(failures).toHaveLength(2)
    expect(failures[0]).toContain('磁盘只读')
    expect(failures[1]).toBe('x')
  })
})
