import { test, expect } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { launchApp, dismissStartupPrompt } from './fixtures/app'

test('AI 会话在完全退出后重新进入仍能看到历史', async () => {
  const userData = mkdtempSync(join(process.cwd(), '.e2e-ai-history-'))
  const first = await launchApp({ userData, keepUserData: true })
  try {
    await expect(first.page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await first.page.evaluate(() => { window.location.hash = '#/ai' })
    await expect(first.page.locator('.ai-view')).toBeVisible({ timeout: 30_000 })
    const input = first.page.locator('textarea').last()
    await input.fill('你好')
    await input.press('Enter')
    await expect(first.page.locator('.chat-msg--assistant').last()).toBeVisible({ timeout: 30_000 })
    await first.page.waitForTimeout(1500)
    const before = await first.page.locator('.chat-msg').count()
    console.log('[ai-history] before messages=', before)
    expect(before).toBeGreaterThan(0)
  } finally {
    await first.close()
  }

  const second = await launchApp({ userData, keepUserData: true })
  try {
    await expect(second.page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await dismissStartupPrompt(second.page)
    await second.page.locator('.ai-dock__btn').click()
    await expect(second.page.locator('.ai-drawer')).toBeVisible({ timeout: 30_000 })
    await second.page.waitForTimeout(1200)
    const after = await second.page.locator('.ai-drawer .chat-msg').count()
    console.log('[ai-history] after dock messages=', after)
    expect(after).toBeGreaterThan(0)
  } finally {
    await second.close()
    rmSync(userData, { recursive: true, force: true })
  }
})
