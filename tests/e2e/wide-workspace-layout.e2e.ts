import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

const widePages = [
  ['首页', '/#/home', '.home-view'],
  ['宿舍', '/#/dorm', '.dorm-view'],
  ['谈话', '/#/talks', '.talks-view'],
  ['评议', '/#/reviews', '.reviews-view'],
  ['成绩', '/#/scores', '.scores-view']
]

test('1920 宽屏下管理页面铺满主工作区', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await page.setViewportSize({ width: 1920, height: 1080 })
    const sidebarWidth = await page.locator('#app-sidebar').evaluate(el => Math.round(el.getBoundingClientRect().width))
    expect(sidebarWidth).toBeGreaterThanOrEqual(208)
    expect(sidebarWidth).toBeLessThanOrEqual(236)

    await page.getByRole('button', { name: '折叠侧边栏' }).click()
    await expect.poll(() => page.locator('#app-sidebar').evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(64)
    await page.getByRole('button', { name: '展开侧边栏' }).click()

    for (const [label, route, selector] of widePages) {
      await page.evaluate(hash => { window.location.hash = hash.slice(1) }, route)
      await expect(page.locator(selector), `${label} 页面未打开`).toBeVisible({ timeout: 20_000 })
      const width = await page.locator(selector).evaluate(el => Math.round(el.getBoundingClientRect().width))
      expect(width, `${label} 页面仍然过窄`).toBeGreaterThanOrEqual(1580)
    }

    await page.evaluate(() => { window.location.hash = '#/settings' })
    await expect(page.locator('.settings-view')).toBeVisible()
    expect(await page.locator('.settings-view').evaluate(el => Math.round(el.getBoundingClientRect().width))).toBeGreaterThanOrEqual(1450)

    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()
    expect(await page.locator('.import-center-view').evaluate(el => Math.round(el.getBoundingClientRect().width))).toBeGreaterThanOrEqual(1450)
  } finally {
    await ctx.close()
  }
})
