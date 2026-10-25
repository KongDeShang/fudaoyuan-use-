import { test, expect } from '@playwright/test'
import { launchCadreApp } from './fixtures/app'

test('首次创建单班工作区后进入共享学生页', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.cadre-app')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('创建单班工作区', { exact: false })).toBeVisible()

    await page.getByPlaceholder('例如：机械2401班').fill('机械2401班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.getByText('机械2401班', { exact: true })).toBeVisible()
    await expect(page.locator('.cadre-app__nav')).toBeVisible()
    await page.getByRole('button', { name: '学生', exact: true }).click()
    await expect(page.locator('.students-view, .view')).toBeVisible({ timeout: 15_000 })
  } finally {
    await ctx.close()
  }
})
