import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('打开使用指南并切换场景', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: '使用指南' }).click()
    await expect(page.locator('.help-view')).toBeVisible()
    await expect(page.locator('.help-article')).toContainText('第一次把学生名单导进来')

    await page.locator('.help-nav__item[data-help-id="backup-migrate"]').click()
    await expect(page.locator('.help-article')).toContainText('换电脑')
    await expect(page).toHaveURL(/#\/help\?scenario=backup-migrate/)
  } finally {
    await ctx.close()
  }
})
