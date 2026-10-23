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
    const hit = page.locator('.settings-search__item', { hasText: '重置' })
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

    const lockRow = page.locator('.settings-row', { hasText: '界面锁' })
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
