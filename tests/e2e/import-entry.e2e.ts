import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('批量导入不再占侧栏，仍可从命令面板和学生空态进入', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('#app-sidebar')).not.toContainText('批量导入')

    await page.keyboard.press('Control+k')
    await expect(page.locator('.command-palette')).toBeVisible()
    await expect(page.locator('.cmd__item', { hasText: '批量导入' })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.evaluate(() => { window.location.hash = '#/students' })
    await expect(page.getByRole('button', { name: '导入学生名单' })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: '导入学生名单' }).click()
    await expect(page.locator('.import-dialog')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('导入学生名单').last()).toBeVisible()
  } finally {
    await ctx.close()
  }
})
