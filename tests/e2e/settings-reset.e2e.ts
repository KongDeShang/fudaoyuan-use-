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

test('恢复出厂首轮清空后退出，并由后台补删本机目录', async () => {
  test.setTimeout(120_000)
  const ctx = await launchApp()
  try {
    await importStudents(ctx.page)
    await ctx.page.evaluate(() => { window.location.hash = '#/settings?tab=support' })
    await expect(ctx.page.locator('.settings-view')).toBeVisible()

    await ctx.page.getByRole('button', { name: '恢复出厂设置' }).click()
    const dialog = ctx.page.getByRole('dialog')
    await dialog.getByPlaceholder('删除全部').fill('删除全部')
    await dialog.getByRole('button', { name: '永久删除' }).click()

    // 5.3.0 起恢复出厂会清空全部应用数据；被 Chromium / 模型短暂占用的文件
    // 由应用退出后的补删进程完成，界面会明确要求退出。
    const finalDialog = ctx.page.locator('.el-message-box').filter({ hasText: '最后一步清理' })
    await expect(finalDialog).toBeVisible({ timeout: 30_000 })
    await finalDialog.getByRole('button', { name: '退出并完成清理' }).click()
    await expect.poll(() => existsSync(ctx.userData), { timeout: 30_000 }).toBe(false)
  } finally {
    await ctx.close()
  }
})
