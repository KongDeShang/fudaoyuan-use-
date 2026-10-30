import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('设置搜索命中分区并切到对应页', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings' })
    await expect(page.locator('.settings-view')).toBeVisible()

    const search = page.getByPlaceholder(/搜索设置项/)
    await search.fill('恢复出厂')
    const hit = page.locator('.settings-search__item', { hasText: '恢复出厂设置' })
    await expect(hit).toBeVisible()
    await hit.click()

    await expect(page.getByRole('button', { name: '恢复出厂设置' })).toBeVisible()
  } finally {
    await ctx.close()
  }
})

test('界面锁只保留一个管理入口，设置与恢复在同一弹窗', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings?tab=security' })
    await expect(page.locator('.settings-view')).toBeVisible()

    const lockRow = page.locator('.settings-row').filter({ has: page.getByText('界面锁', { exact: true }) })
    await expect(lockRow).toBeVisible()
    await expect(lockRow).toContainText('未开启')
    await expect(lockRow).not.toContainText('启动称呼')

    await lockRow.getByRole('button', { name: '管理界面锁' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('设置访问 PIN')
    await expect(dialog).toContainText('关闭')
  } finally {
    await ctx.close()
  }
})

test('数据栏提供批量导入和存储明细，清理动作只落在安全类别', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings?tab=data' })
    await expect(page.locator('.settings-view')).toBeVisible()

    await expect(page.getByRole('button', { name: '打开批量导入中心' })).toBeVisible()
    await page.getByRole('button', { name: /数据明细/ }).click()

    const details = page.locator('#storage-details')
    await expect(details).toBeVisible()
    await expect(details).toContainText('学生与业务记录')
    await expect(details).toContainText('缓存与临时文件')
    await expect(details.locator('.storage-pill.is-clean')).toHaveCount(2)

    await details.getByRole('button', { name: '学生与业务记录：去数据体检' }).click()
    await expect(page).toHaveURL(/#\/health/)
  } finally {
    await ctx.close()
  }
})

test('关于页反馈合并为一个完整弹窗', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings?tab=support' })
    await expect(page.locator('.settings-view')).toBeVisible()
    await expect(page.locator('.settings-card .card-title').filter({ hasText: '关于本程序' })).toBeVisible()
    await expect(page.getByText('使用指南', { exact: true })).toHaveCount(0)
    await expect(page.getByText('当前版本', { exact: true })).toBeVisible()
    await expect(page.getByText('更新详情', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: '打开反馈' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('问题反馈')
    await expect(dialog).toContainText('优化建议')
    await expect(dialog).toContainText('应用版本与当前页面')
    await expect(dialog.getByRole('button', { name: '导出反馈包' })).toBeVisible()
  } finally {
    await ctx.close()
  }
})

test('恢复出厂先展示影响预览，并要求输入删除全部', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings?tab=support' })
    await expect(page.locator('.settings-view')).toBeVisible()

    const resetButton = page.getByRole('button', { name: '恢复出厂设置' })
    await expect(resetButton).toBeVisible()
    await resetButton.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('将删除')
    await expect(dialog).toContainText('将保留')
    await expect(dialog).toContainText('学生')
    await expect(dialog).toContainText('业务记录')
    await expect(dialog.getByPlaceholder('删除全部')).toBeVisible()
    await expect(dialog.getByRole('button', { name: '永久删除' })).toBeVisible()
    await dialog.getByRole('button', { name: '取消' }).click()
  } finally {
    await ctx.close()
  }
})

test('设置变更进入操作日志，最近修改可直达设置筛选', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings?tab=profile' })
    await expect(page.locator('.settings-view')).toBeVisible()

    await page.getByRole('button', { name: '编辑个人资料' }).click()
    await page.getByPlaceholder('您的姓名').fill('测试老师')

    const recent = page.locator('.settings-recent')
    await expect(recent).toBeVisible({ timeout: 10_000 })
    await expect(recent).toContainText('修改个人资料与工作范围')
    await recent.click()

    await expect(page.locator('.logs-view')).toBeVisible()
    await expect(page.locator('.log-list')).toContainText('修改个人资料与工作范围')
  } finally {
    await ctx.close()
  }
})

test('设置搜索可直接执行动作，而不是停在栏目页', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings' })
    await expect(page.locator('.settings-view')).toBeVisible()

    const search = page.getByPlaceholder(/搜索设置项/)
    await search.fill('修改 PIN')
    const hit = page.locator('.settings-search__item', { hasText: '管理界面锁' })
    await expect(hit).toBeVisible()
    await hit.click()
    await expect(page.getByRole('dialog')).toContainText('设置访问 PIN')
  } finally {
    await ctx.close()
  }
})

test('安全与 AI 栏目提供带预览的分区恢复默认', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings?tab=security' })
    await expect(page.locator('.settings-view')).toBeVisible()
    await expect(page.getByRole('button', { name: '恢复本节默认' })).toBeVisible()

    await page.getByRole('button', { name: '恢复本节默认' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('启动时要求解锁')
    await expect(dialog).toContainText('不会影响学生数据')
    await dialog.getByRole('button', { name: '取消' }).click()
  } finally {
    await ctx.close()
  }
})
