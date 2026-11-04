import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))

vi.mock('../src/renderer/src/utils/ebridge.js', () => ({
  isElectron: vi.fn(() => true)
}))

vi.mock('../src/renderer/src/utils/backupFlow.js', () => ({
  autoBackupFlow: vi.fn()
}))

vi.mock('../src/renderer/src/utils/demo.js', () => ({
  generateDemoData: vi.fn(),
  clearDemoData: vi.fn()
}))

const { ElMessage, ElMessageBox } = await import('element-plus')
const { isElectron } = await import('../src/renderer/src/utils/ebridge.js')
const { autoBackupFlow } = await import('../src/renderer/src/utils/backupFlow.js')
const { generateDemoData, clearDemoData } = await import('../src/renderer/src/utils/demo.js')
const { generateDemoWorkspace, clearDemoWorkspace } =
  await import('../src/renderer/src/utils/demoWorkspaceFlow.js')

const demoResult = {
  students: 400,
  scores: 800,
  validation: { problems: [], stats: { dormFullRate: 100, mixedDorms: 0 } }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  isElectron.mockReturnValue(true)
  ElMessageBox.confirm.mockResolvedValue('confirm')
  generateDemoData.mockReturnValue(demoResult)
  clearDemoData.mockReturnValue({ total: 0, removed: {} })
})

describe('generateDemoWorkspace：确认、备份、动态生成', () => {
  it('第一次确认被取消时，不备份也不写入演示数据', async () => {
    ElMessageBox.confirm.mockRejectedValueOnce(new Error('cancel'))
    const store = { students: [{ id: 'real' }] }

    const result = await generateDemoWorkspace(store)

    expect(result).toMatchObject({ ok: false, canceled: true, stage: 'confirm' })
    expect(autoBackupFlow).not.toHaveBeenCalled()
    expect(generateDemoData).not.toHaveBeenCalled()
  })

  it('桌面端有真实数据时，先自动备份成功，再动态加载并生成演示数据', async () => {
    autoBackupFlow.mockResolvedValue({ ok: true, path: 'D:/backups/最新备份.json' })
    const store = { students: [{ id: 'real' }], settings: {} }

    const result = await generateDemoWorkspace(store)

    expect(autoBackupFlow).toHaveBeenCalledWith(store)
    expect(generateDemoData).toHaveBeenCalledWith(store, { classCount: 10, studentCount: 400 })
    expect(result.ok).toBe(true)
    expect(ElMessageBox.confirm.mock.calls[0][0]).toContain('400 名学生')
    expect(ElMessageBox.confirm.mock.calls[0][0]).toContain('每班约 40 人')
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('已先备份'))
  })

  it('班委端单班 profile：确认文案点明本班，生成器收到 1 个班 + 工作区班级名', async () => {
    autoBackupFlow.mockResolvedValue({ ok: false, skipped: true, reason: 'empty' })
    const store = { students: [], settings: {} }

    const result = await generateDemoWorkspace(store, {
      studentCount: 40, classCount: 1, classNames: ['机械2401班']
    })

    expect(result.ok).toBe(true)
    expect(generateDemoData).toHaveBeenCalledWith(store, {
      studentCount: 40, classCount: 1, classNames: ['机械2401班']
    })
    expect(ElMessageBox.confirm.mock.calls[0][0]).toContain('机械2401班')
    expect(ElMessageBox.confirm.mock.calls[0][0]).toContain('40 名')
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('本班'))
  })

  it('空库自动备份被跳过时，仍继续生成，但不声称已经备份', async () => {
    autoBackupFlow.mockResolvedValue({ ok: false, skipped: true, reason: 'empty' })
    const store = { students: [], settings: {} }

    const result = await generateDemoWorkspace(store)

    expect(result.ok).toBe(true)
    expect(generateDemoData).toHaveBeenCalledOnce()
    const message = ElMessage.success.mock.calls[0]?.[0] || ''
    expect(message).toContain('空库无需备份')
    expect(message).not.toContain('已先备份')
  })

  it('备份失败后必须二次确认；第二次取消时不写入数据', async () => {
    autoBackupFlow.mockResolvedValue({ ok: false, error: '备份目录不可写' })
    ElMessageBox.confirm
      .mockResolvedValueOnce('confirm')
      .mockRejectedValueOnce(new Error('cancel'))

    const result = await generateDemoWorkspace({ students: [{ id: 'real' }] })

    expect(result).toMatchObject({ ok: false, canceled: true, stage: 'backup' })
    expect(ElMessageBox.confirm).toHaveBeenCalledTimes(2)
    expect(ElMessageBox.confirm.mock.calls[1][0]).toContain('备份目录不可写')
    expect(ElMessageBox.confirm.mock.calls[1][2].confirmButtonText).toBe('仍要生成')
    expect(generateDemoData).not.toHaveBeenCalled()
  })

  it('备份失败但用户明确要求继续时，才生成演示数据', async () => {
    autoBackupFlow.mockResolvedValue({ ok: false, error: '磁盘空间不足' })

    const result = await generateDemoWorkspace({ students: [{ id: 'real' }] })

    expect(result.ok).toBe(true)
    expect(generateDemoData).toHaveBeenCalledOnce()
  })

  it('自动备份流程本身抛错时，也先展示原因并要求二次确认', async () => {
    autoBackupFlow.mockRejectedValueOnce(new Error('备份服务暂不可用'))

    const result = await generateDemoWorkspace({ students: [{ id: 'real' }] })

    expect(result.ok).toBe(true)
    expect(ElMessageBox.confirm).toHaveBeenCalledTimes(2)
    expect(ElMessageBox.confirm.mock.calls[1][0]).toContain('备份服务暂不可用')
    expect(generateDemoData).toHaveBeenCalledOnce()
  })

  it('浏览器预览不触发自动备份下载，但仍可生成演示数据', async () => {
    isElectron.mockReturnValue(false)

    const result = await generateDemoWorkspace({ students: [], settings: {} })

    expect(autoBackupFlow).not.toHaveBeenCalled()
    expect(result.ok).toBe(true)
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('浏览器预览未自动备份'))
  })

  it('生成器抛错时返回失败并给出可读错误，不向调用方抛出', async () => {
    autoBackupFlow.mockResolvedValue({ ok: false, skipped: true, reason: 'empty' })
    generateDemoData.mockImplementation(() => { throw new Error('数据自检失败') })

    const result = await generateDemoWorkspace({ students: [], settings: {} })

    expect(result.ok).toBe(false)
    expect(ElMessage.error).toHaveBeenCalledWith(expect.stringContaining('数据自检失败'))
  })
})

describe('clearDemoWorkspace：选择性清除与模板恢复说明', () => {
  it('取消确认时不调用清除器', async () => {
    ElMessageBox.confirm.mockRejectedValueOnce(new Error('cancel'))

    const result = await clearDemoWorkspace({})

    expect(result).toMatchObject({ ok: false, canceled: true })
    expect(clearDemoData).not.toHaveBeenCalled()
  })

  it('确认文案明确说明演示日程会删除、学期事项模板会恢复默认', async () => {
    clearDemoData.mockReturnValue({ total: 8, removed: { students: 8 } })

    await clearDemoWorkspace({})

    const text = ElMessageBox.confirm.mock.calls[0][0]
    expect(text).toContain('学期事项模板')
    expect(text).toContain('恢复')
    expect(text).toContain('你自己录入的数据不会受影响')
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('已清除 8 条演示记录'))
  })

  it('没有演示数据时给出说明，且不报成功清除', async () => {
    clearDemoData.mockReturnValue({ total: 0, removed: {} })

    const result = await clearDemoWorkspace({})

    expect(result.ok).toBe(true)
    expect(result.total).toBe(0)
    expect(ElMessage.info).toHaveBeenCalledWith('没有找到演示数据（可能已经清理过了）')
    expect(ElMessage.success).not.toHaveBeenCalled()
  })
})
