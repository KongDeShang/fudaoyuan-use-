import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')

test('导入 5 名学生，再用 AI 问班级人数', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()

    const card = page.locator('.import-center-card', { hasText: '学生名单' })
    await card.getByRole('button', { name: /导入/ }).click()
    await expect(page.getByText(/选一份 CSV \/ Excel/)).toBeVisible()

    await page.locator('input.imp-file').setInputFiles(csvPath)
    const next = page.getByRole('button', { name: '下一步' })
    await expect(next).toBeVisible({ timeout: 15_000 })
    await next.click()

    const confirm = page.getByRole('button', { name: /确认导入/ })
    await expect(confirm).toBeVisible({ timeout: 15_000 })
    await confirm.click()

    await expect(page.getByText(/导入完成/)).toBeVisible()
    await expect(page.getByText(/新增 5 条/)).toBeVisible()
    await page.getByRole('button', { name: '完成' }).click()

    await page.evaluate(() => { window.location.hash = '#/ai' })
    await expect(page.locator('.ai-view')).toBeVisible()
    const input = page.getByPlaceholder(/问点什么/)
    await input.fill('一共有多少学生')
    await page.locator('.chat-composer__send').click()

    const answer = page.locator('.chat-msg--assistant').last()
    await expect(answer).toContainText('5', { timeout: 30_000 })
  } finally {
    await ctx.close()
  }
})
