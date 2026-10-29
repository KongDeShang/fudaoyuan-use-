import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const tasksCsv = join(__dirname, '..', 'fixtures', 'e2e', 'tasks-2.csv')

test('E5 新增待办类型可批量导入并在工作任务里看到', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()
    await page.getByRole('button', { name: /查看全部 \d+ 类/ }).click()

    const title = page.locator('.import-center-card__title', { hasText: /^待办$/ })
    const card = page.locator('.import-center-card').filter({ has: title })
    await card.getByRole('button', { name: /导入/ }).click()
    await page.locator('input.imp-file').setInputFiles(tasksCsv)
    await page.getByRole('button', { name: '下一步' }).click()
    await page.getByRole('button', { name: /确认导入/ }).click()
    await expect(page.getByText(/导入完成/)).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: '完成' }).click()

    await page.evaluate(() => { window.location.hash = '#/tasks' })
    await expect(page.locator('.tasks-view')).toBeVisible()
    await page.getByRole('tab', { name: '备忘录' }).click()
    await expect(page.locator('.tasks-view')).toContainText('E2E 导入待办')
    await expect(page.locator('.tasks-view')).toContainText('E2E 第二条待办')
  } finally {
    await ctx.close()
  }
})
