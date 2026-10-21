import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('设置搜索命中折叠项时自动展开', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/settings' })
    await expect(page.locator('.settings-view')).toBeVisible()

    const search = page.getByPlaceholder(/搜索设置项/)
    await search.fill('恢复出厂')
    const hit = page.locator('.settings-search__item', { hasText: '维护与高级' })
    await expect(hit).toBeVisible()
    await hit.click()

    await expect(page.getByRole('button', { name: '恢复出厂' })).toBeVisible()
  } finally {
    await ctx.close()
  }
})
