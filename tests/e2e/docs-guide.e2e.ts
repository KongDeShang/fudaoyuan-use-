import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('辅导员资料库显示只读指南且不能删除', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/docs' })
    await expect(page.locator('.docs-view')).toBeVisible({ timeout: 15_000 })

    const guide = page.locator('.doc-item--bundled').filter({ hasText: '高性价比人生指南' })
    await expect(guide).toBeVisible()
    await expect(guide).toContainText('只读')
    await expect(guide).not.toContainText('随程序安装')
    await expect(guide.getByRole('button', { name: '打开' })).toBeVisible()
    await expect(guide.getByRole('button', { name: '删除' })).toHaveCount(0)
  } finally {
    await ctx.close()
  }
})
