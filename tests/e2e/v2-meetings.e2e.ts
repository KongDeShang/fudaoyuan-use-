import { test, expect } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { launchApp, dismissStartupPrompt } from './fixtures/app'

test('党团页能新建会议记录并在重启后保留', async () => {
  const userData = mkdtempSync(join(process.cwd(), '.e2e-v2-meeting-'))
  const first = await launchApp({ userData, keepUserData: true })
  try {
    const page = first.page
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/party' })
    await expect(page.locator('.party-view')).toBeVisible()
    await page.locator('.party-section-switch').getByText('会议记录', { exact: true }).click()
    await page.getByRole('button', { name: '新增会议' }).click()
    await page.getByPlaceholder('如：2026 年秋季支部党员大会').fill('E2E 支部党员大会')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('会议已创建，可以继续添加材料')).toBeVisible()
    await page.getByRole('button', { name: '取消' }).click()
    await expect(page.getByText('E2E 支部党员大会')).toBeVisible()
    // 给持久化留一点时间；关闭窗口走的是进程退出，不等 beforeunload 的落盘。
    await page.waitForTimeout(600)
  } finally {
    await first.close()
  }

  const second = await launchApp({ userData, keepUserData: true })
  try {
    const page = second.page
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await dismissStartupPrompt(page)
    await page.evaluate(() => { window.location.hash = '#/party' })
    await page.locator('.party-section-switch').getByText('会议记录', { exact: true }).click()
    await expect(page.getByText('E2E 支部党员大会')).toBeVisible()
  } finally {
    await second.close()
    rmSync(userData, { recursive: true, force: true })
  }
})
