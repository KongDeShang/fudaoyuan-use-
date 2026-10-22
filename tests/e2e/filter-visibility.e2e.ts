import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('筛选后在工具栏留下可见的条件和结果数', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/talks' })
    await expect(page.locator('.talks-view')).toBeVisible()
    await page.getByPlaceholder('搜索学生/主题/内容…').fill('不存在的人')
    await expect(page.locator('.filter-bar__chip', { hasText: '搜索：不存在的人' })).toBeVisible()
    await expect(page.locator('.filter-bar__summary')).toContainText('筛选后 0 条')
    await expect(page.getByText('没有符合筛选条件的谈话记录')).toBeVisible()
    await page.locator('.filter-bar__chip', { hasText: '搜索：不存在的人' }).click()
    await expect(page.getByText('暂无谈话记录')).toBeVisible()
  } finally {
    await ctx.close()
  }
})
