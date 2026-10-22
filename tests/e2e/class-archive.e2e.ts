import { test, expect } from '@playwright/test'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')

async function importStudents(page) {
  await page.evaluate(() => { window.location.hash = '#/import-center' })
  await expect(page.locator('.import-center-view')).toBeVisible()
  await page.locator('.import-center-card', { hasText: '学生名单' })
    .getByRole('button', { name: /导入/ }).click()
  await page.locator('input.imp-file').setInputFiles(csvPath)
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByRole('button', { name: /确认导入/ }).click()
  await expect(page.getByText(/新增 5 条/)).toBeVisible()
  await page.getByRole('button', { name: '完成' }).click()
}

test('班级档案包：选班级导出 zip，原生保存对话框可替换', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'edu-workbench-archive-'))
  const zipPath = join(dir, '计算机1班.zip')
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await importStudents(page)

    await page.evaluate(() => { window.location.hash = '#/students' })
    await expect(page.locator('.students-view')).toBeVisible()
    await page.getByRole('button', { name: '更多', exact: true }).click()
    await page.getByText('导出班级花名册包（含照片）').click()
    await expect(page.getByText('导出班级花名册包', { exact: true })).toBeVisible()

    await page.locator('.archive-form .el-select__wrapper').click()
    const option = page.locator('.el-select-dropdown__item:visible', { hasText: '计算机1班' }).first()
    await expect(option).toBeVisible()
    await option.click()

    await ctx.app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
    }, zipPath)
    await page.getByRole('button', { name: '开始导出' }).click()

    await expect.poll(() => existsSync(zipPath), { timeout: 30_000 }).toBe(true)
    expect(statSync(zipPath).size).toBeGreaterThan(0)
    await expect(page.getByText(/班级档案包已保存到/)).toBeVisible({ timeout: 15_000 })
  } finally {
    await ctx.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
