import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('导入中心可以打开班级交接包对话框', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()

    await page.getByRole('button', { name: '导入班级交接包' }).click()
    await expect(page.getByText('还没有选择班级交接包', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: '选择文件' })).toBeVisible()
  } finally {
    await ctx.close()
  }
})
