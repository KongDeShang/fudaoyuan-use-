import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp, launchCadreApp } from './fixtures/app'

const AXE = join(__dirname, '..', '..', 'node_modules', 'axe-core', 'axe.min.js')
const PAGES = [
  { hash: '#/home', view: '.home-view', label: '首页' },
  { hash: '#/ai', view: '.ai-view', label: 'AI 助手' },
  { hash: '#/settings', view: '.settings-view', label: '设置' },
  { hash: '#/students', view: '.students-view', label: '学生档案' },
  { hash: '#/tasks', view: '.tasks-view', label: '工作任务' },
  { hash: '#/scores', view: '.scores-view', label: '成绩管理' },
  { hash: '#/health', view: '.health-view', label: '数据体检' },
  { hash: '#/import-center', view: '.import-center-view', label: '批量导入' }
]

test('O5 八个核心面板没有 critical/serious a11y 违规', async () => {
  test.setTimeout(180_000)
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    for (const item of PAGES) {
      await page.evaluate((hash) => { window.location.hash = hash }, item.hash)
      await expect(page.locator(item.view)).toBeVisible({ timeout: 20_000 })
      await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' })
      await page.waitForTimeout(100)
      await page.addScriptTag({ path: AXE })
      const violations = await page.evaluate(async () => {
        const results = await (window as any).axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }
        })
        return results.violations
          .filter((v: any) => v.impact === 'critical' || v.impact === 'serious')
          .map((v: any) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.slice(0, 5).map((n: any) => ({ target: n.target.join(' '), html: n.html, msg: n.any && n.any[0] && n.any[0].message }))
          }))
      })
      console.log('A11Y', item.label, JSON.stringify(violations, null, 2))
      expect(violations, `${item.label} a11y: ${JSON.stringify(violations)}`).toEqual([])
    }
  } finally {
    await ctx.close()
  }
})

test('班委端核心面板没有 critical/serious a11y 违规', async () => {
  test.setTimeout(120_000)
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await page.getByPlaceholder('例如：机械2401班').fill('机械2405班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2405班')
    await page.getByRole('link', { name: '学生档案' }).click()
    await expect(page.locator('.students-view, .view')).toBeVisible({ timeout: 20_000 })
    for (const item of [
      { hash: '#/settings', view: '.settings-view', label: '班委-设置' },
      { hash: '#/policy', view: '.policy-view', label: '班委-政策智库' }
    ]) {
      await page.evaluate((hash) => { window.location.hash = hash }, item.hash)
      await expect(page.locator(item.view)).toBeVisible({ timeout: 20_000 })
      await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' })
      await page.waitForTimeout(100)
      await page.addScriptTag({ path: AXE })
      const violations = await page.evaluate(async () => {
        const results = await (window as any).axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }
        })
        return results.violations
          .filter((v: any) => v.impact === 'critical' || v.impact === 'serious')
          .map((v: any) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map((n: any) => ({ target: n.target.join(' '), html: n.html })) }))
      })
      console.log('A11Y', item.label, JSON.stringify(violations))
      expect(violations, item.label + ' a11y: ' + JSON.stringify(violations)).toEqual([])
    }
  } finally {
    await ctx.close()
  }
})
