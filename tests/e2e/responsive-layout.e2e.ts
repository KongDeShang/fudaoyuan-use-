import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

const VIEWPORTS = [
  { width: 1024, height: 768, label: '1024×768' },
  { width: 1366, height: 960, label: '1366×960' },
  { width: 1440, height: 900, label: '1440×900' },
  { width: 1920, height: 1080, label: '1920×1080' },
  { width: 2560, height: 1440, label: '2560×1440' }
]

const PAGES = [
  { hash: '#/home', view: '.home-view', label: '首页' },
  { hash: '#/settings', view: '.settings-view', label: '设置' },
  { hash: '#/students', view: '.students-view', label: '学生档案' },
  { hash: '#/tasks', view: '.tasks-view', label: '工作任务' },
  { hash: '#/scores', view: '.scores-view', label: '成绩管理' },
  { hash: '#/import-center', view: '.import-center-view', label: '批量导入' },
  { hash: '#/ai', view: '.ai-view', label: 'AI 助手' }
]

test('核心页面在五档桌面宽度下没有全局横向溢出', async () => {
  test.setTimeout(180_000)
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      for (const item of PAGES) {
        await page.evaluate((hash) => { window.location.hash = hash }, item.hash)
        await expect(page.locator(item.view)).toBeVisible({ timeout: 20_000 })
        const overflow = await page.evaluate(() => {
          const root = document.documentElement
          return {
            scrollWidth: root.scrollWidth,
            clientWidth: root.clientWidth,
            bodyScrollWidth: document.body.scrollWidth
          }
        })
        expect(
          overflow.scrollWidth,
          `${viewport.label} ${item.label} 根节点横向溢出：${JSON.stringify(overflow)}`
        ).toBeLessThanOrEqual(overflow.clientWidth + 1)
        expect(
          overflow.bodyScrollWidth,
          `${viewport.label} ${item.label} body 横向溢出：${JSON.stringify(overflow)}`
        ).toBeLessThanOrEqual(overflow.clientWidth + 1)
      }
    }
  } finally {
    await ctx.close()
  }
})

test('125% / 150% 缩放下核心页面仍不产生全局横向溢出', async () => {
  test.setTimeout(120_000)
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.setViewportSize({ width: 1366, height: 960 })
    for (const zoom of [1.25, 1.5]) {
      await ctx.app.evaluate(({ BrowserWindow }, factor) => {
        BrowserWindow.getAllWindows()[0]?.webContents.setZoomFactor(factor)
      }, zoom)
      await page.waitForTimeout(200)
      for (const item of PAGES) {
        await page.evaluate((hash) => { window.location.hash = hash }, item.hash)
        await expect(page.locator(item.view)).toBeVisible({ timeout: 20_000 })
        const overflow = await page.evaluate(() => {
          const root = document.documentElement
          return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth }
        })
        expect(
          overflow.scrollWidth,
          `${zoom * 100}% 缩放 · ${item.label} 横向溢出：${JSON.stringify(overflow)}`
        ).toBeLessThanOrEqual(overflow.clientWidth + 1)
      }
    }
    await ctx.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.setZoomFactor(1)
    })
  } finally {
    await ctx.close()
  }
})
