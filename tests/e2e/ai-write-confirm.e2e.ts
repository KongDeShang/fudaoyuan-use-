import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')

async function importStudents(page) {
  await page.evaluate(() => { window.location.hash = '#/import-center' })
  await expect(page.locator('.import-center-view')).toBeVisible()
  const card = page.locator('.import-center-card', { hasText: '学生名单' })
  await card.getByRole('button', { name: /导入/ }).click()
  await page.locator('input.imp-file').setInputFiles(csvPath)
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByRole('button', { name: /确认导入/ }).click()
  await expect(page.getByText(/导入完成/)).toBeVisible()
  await page.getByRole('button', { name: '完成' }).click()
}

test('AI 写提案：确认前不落库，确认后写入并显示已写入', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await importStudents(page)

    await page.evaluate(() => { window.location.hash = '#/ai' })
    await expect(page.locator('.ai-view')).toBeVisible()
    const input = page.getByPlaceholder(/问点什么/)
    await input.fill('记一下：张伟今天谈了30分钟，状态不错')
    await page.locator('.chat-composer__send').click()

    const card = page.locator('.write-card', { hasText: '张伟' }).last()
    await expect(card).toBeVisible({ timeout: 30_000 })
    await expect(card.locator('.write-card__badge')).toContainText('待确认')
    await card.getByRole('button', { name: '确认写入' }).click()
    await expect(card.locator('.write-card__badge')).toContainText('已写入')

    // 真的落库：谈话页能看到这条
    await page.evaluate(() => { window.location.hash = '#/talks' })
    await expect(page.locator('.talks-view')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.talks-view')).toContainText('总记录1')
  } finally {
    await ctx.close()
  }
})
