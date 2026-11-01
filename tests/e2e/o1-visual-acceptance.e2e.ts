// @vitest-environment node
import { test, expect } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * O-1 首页引导 · 视觉验收（浏览器直连 dev 服务器，双端、两档宽度）。
 * 截屏留档 tests/e2e/artifacts/o1-visual/；断言三步引导文案、按钮齐全、无横向溢出。
 */

const root = resolve(__dirname, '../..')
const AXE = join(root, 'node_modules', 'axe-core', 'axe.min.js')
// 截图不放进 playwright 的 outputDir（它每次运行都会被清理），另立目录留档。
const OUT = join(root, 'tests', 'e2e', 'o1-visual-artifacts')
mkdirSync(OUT, { recursive: true })

async function noOverflow(page) {
  const m = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(m, `横向溢出 ${m}px`).toBeLessThanOrEqual(1)
}

test('辅导员端首启引导三步 + 首页（1366/1920）', async ({ browser }) => {
  for (const vp of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    const ctx = await browser.newContext({ viewport: vp })
    const page = await ctx.newPage()
    await page.goto('http://localhost:5173/#/home', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.ob-card, .home-view')).toBeVisible({ timeout: 30_000 })
    if (await page.locator('.ob-card').isVisible()) {
      await expect(page.locator('.ob-title')).toContainText('认识你')
      await page.screenshot({ path: join(OUT, `counselor-${vp.width}-step0.png`) })
      await page.getByRole('button', { name: '下一步' }).click()
      await expect(page.locator('.ob-title')).toContainText('把学生名单装进来')
      await page.screenshot({ path: join(OUT, `counselor-${vp.width}-step1.png`) })
      await noOverflow(page)
      await page.getByRole('button', { name: '下一步' }).click()
      await expect(page.locator('.ob-title')).toContainText('工作台')
      await page.getByRole('button', { name: '下一步' }).click()
      await expect(page.locator('.ob-title')).toContainText('AI')
      await page.screenshot({ path: join(OUT, `counselor-${vp.width}-step3.png`) })
      await page.getByRole('button', { name: '开始使用' }).click()
    }
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 20_000 })
    await page.screenshot({ path: join(OUT, `counselor-${vp.width}-home.png`) })
    await noOverflow(page)
    await ctx.close()
  }
})

test('班委端首启（称呼/界面锁）→ 专属介绍 → 建班 → 首页', async ({ browser }) => {
  for (const vp of [{ width: 1024, height: 768 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    const ctx = await browser.newContext({ viewport: vp })
    const page = await ctx.newPage()
    await page.goto('http://localhost:5174/#/home', { waitUntil: 'domcontentloaded' })
    // 首次使用向导（称呼/界面锁/找回码）：跳过称呼与界面锁，进入班委专属介绍。
    const skipName = page.getByRole('button', { name: '跳过称呼' })
    await expect(skipName).toBeVisible({ timeout: 30_000 })
    await page.screenshot({ path: join(OUT, `cadre-firstrun-${vp.width}.png`) })
    await skipName.click()
    const skipLock = page.getByRole('button', { name: '暂不设置，先进入工作台' })
    if (await skipLock.isVisible().catch(() => false)) {
      await skipLock.click()
    }

    await expect(page.getByRole('heading', { name: '一个班，一台电脑，一套清楚的数据' })).toBeVisible()
    await noOverflow(page)
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(OUT, `cadre-onboarding-${vp.width}-step1.png`) })
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('heading', { name: '班委一起维护，数据留在局域网里' })).toBeVisible()
    await noOverflow(page)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(OUT, `cadre-onboarding-${vp.width}-step2.png`) })
    if (vp.width === 1920) {
      await page.addScriptTag({ path: AXE })
      const violations = await page.evaluate(async () => {
        const results = await (window as any).axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }
        })
        return results.violations
          .filter((v: any) => v.impact === 'critical' || v.impact === 'serious')
          .map((v: any) => ({ id: v.id, impact: v.impact, help: v.help }))
      })
      expect(violations).toEqual([])
      await page.evaluate(() => document.documentElement.classList.add('dark'))
      await page.waitForTimeout(200)
      await expect(page.locator('.cadre-ob')).toHaveCSS('color', 'rgb(241, 245, 249)')
      const ghostSurface = await page.getByRole('button', { name: '上一步' }).evaluate(el => getComputedStyle(el).backgroundColor)
      expect(ghostSurface).not.toBe('rgb(255, 255, 255)')
      await page.screenshot({ path: join(OUT, 'cadre-onboarding-1920-step2-dark.png') })
      await page.evaluate(() => document.documentElement.classList.remove('dark'))
    }
    await page.getByRole('button', { name: '下一步' }).click()
    await expect(page.getByRole('heading', { name: '只交需要交接的内容，不让数据失去边界' })).toBeVisible()
    await noOverflow(page)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(OUT, `cadre-onboarding-${vp.width}-step3.png`) })
    await page.getByRole('button', { name: '开始绑定班级' }).click()

    const setup = page.getByPlaceholder('例如：机械2401班')
    await expect(setup).toBeVisible({ timeout: 20_000 })
    await setup.fill('机械2410班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 20_000 })
    await page.screenshot({ path: join(OUT, `cadre-home-${vp.width}.png`) })
    await noOverflow(page)
    await ctx.close()
  }
})

// 截图仅作失败排查用，成功运行的截图随 playwright outputDir 清理，不另做留档断言。

