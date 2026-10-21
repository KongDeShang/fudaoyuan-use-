import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('启动应用并进入工作台', async () => {
  const ctx = await launchApp()
  try {
    await expect(ctx.page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await expect(ctx.page.locator('.app-container')).toBeVisible()
  } finally {
    await ctx.close()
  }
})
