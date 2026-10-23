import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('AI 抽屉支持拖拽、键盘和双击恢复宽度', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.keyboard.press('Control+J')
    const drawer = page.locator('.ai-drawer')
    await expect(drawer).toBeVisible()

    const initial = await drawer.boundingBox()
    expect(initial?.width).toBeGreaterThanOrEqual(430)
    expect(initial?.width).toBeLessThanOrEqual(450)

    const handle = page.locator('.ai-dock__resize')
    const box = await handle.boundingBox()
    expect(box).not.toBeNull()
    await handle.dispatchEvent('pointerdown', { button: 0, clientX: box!.x + 5, pointerId: 1 })
    await page.evaluate(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: window.innerWidth - 560, pointerId: 1 }))
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
    })
    await expect.poll(async () => (await drawer.boundingBox())?.width || 0).toBeGreaterThan(initial!.width + 80)
    await page.waitForTimeout(500)
    const afterDrag = await drawer.boundingBox()

    await handle.focus()
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(500)
    await expect.poll(async () => (await drawer.boundingBox())?.width || 0).toBeLessThan(afterDrag!.width - 10)

    await handle.dblclick()
    await expect.poll(async () => Math.round((await drawer.boundingBox())?.width || 0)).toBe(440)
  } finally {
    await ctx.close()
  }
})
