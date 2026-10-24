import { test, expect } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')

async function importStudents(page) {
  await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => { window.location.hash = '#/import-center' })
  await expect(page.locator('.import-center-view')).toBeVisible()
  await page.locator('.import-center-card', { hasText: '学生名单' })
    .getByRole('button', { name: /导入/ })
    .click()
  await page.locator('input.imp-file').setInputFiles(csvPath)
  await page.getByRole('button', { name: '下一步' }).click()
  const confirm = page.getByRole('button', { name: /确认导入/ })
  await expect(confirm).toBeVisible({ timeout: 15_000 })
  await confirm.click()
  await expect(page.getByText(/新增 5 条/)).toBeVisible()
  await page.getByRole('button', { name: '完成' }).click()
}

test('恢复出厂真的清空本机并回到首次引导', async () => {
  const ctx = await launchApp()
  try {
    await importStudents(ctx.page)
    await ctx.page.evaluate(() => { window.location.hash = '#/settings?tab=support' })
    await expect(ctx.page.locator('.settings-view')).toBeVisible()

    await ctx.page.getByRole('button', { name: '恢复出厂设置' }).click()
    const dialog = ctx.page.getByRole('dialog')
    await dialog.getByPlaceholder('删除全部').fill('删除全部')
    await dialog.getByRole('button', { name: '永久删除' }).click()

    // 重置成功后 lock.json 一并清掉，启动门控回到首次设置（称呼 → PIN）。
    await expect(ctx.page.locator('.setup-progress')).toBeVisible({ timeout: 30_000 })
    await expect(ctx.page.getByRole('button', { name: '跳过称呼' })).toBeVisible()
    expect(existsSync(join(ctx.userData, 'lock.json'))).toBe(false)
  } finally {
    await ctx.close()
  }
})
