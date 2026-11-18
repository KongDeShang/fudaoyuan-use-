import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('评议总览使用大卡片时间轴和待归入工作区', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await page.getByRole('button', { name: '生成演示数据' }).first().click()
    await page.getByRole('button', { name: '确定生成' }).click()
    // 演示规模 2026-11-04 由 320/8 班调成 400/10 班（6bf0e24a），文案随之变化；
    // 这条断言当时漏改，E2E 自那天起红。钉当前口径（400），不再写死旧规模。
    await expect(page.getByText(/已生成 400 名学生/)).toBeVisible({ timeout: 30_000 })

    await page.evaluate(() => { window.location.hash = '#/reviews' })
    await expect(page.locator('.review-board')).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('.review-timeline--vertical')).toBeVisible()
    await expect(page.locator('.review-timeline-card')).toHaveCount(3)
    const dates = await page.locator('.review-timeline-card__date time').allTextContents()
    expect([...dates].sort((a, b) => b.localeCompare(a))).toEqual(dates)
    await expect(page.locator('.review-followup')).toContainText('条记录尚未关联评议')

    for (const width of [1366, 1024]) {
      await page.setViewportSize({ width, height: 900 })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${width}px 页面横向溢出`).toBeLessThanOrEqual(0)
    }
  } finally {
    await ctx.close()
  }
})
