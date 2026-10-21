import { test, expect } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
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

async function openDataSettings(page) {
  await page.evaluate(() => { window.location.hash = '#/settings?tab=data' })
  await expect(page.locator('.settings-view')).toBeVisible()
  await expect(page.getByRole('button', { name: '备份到文件' })).toBeVisible()
}

test('导出备份后在新实例恢复 5 名学生', async () => {
  const backupDir = mkdtempSync(join(tmpdir(), 'edu-workbench-backup-'))
  const backupPath = join(backupDir, 'backup.json')
  const first = await launchApp()
  try {
    await importStudents(first.page)
    await openDataSettings(first.page)

    // 原生保存对话框替换成固定路径：Playwright 碰不到系统对话框，但可以改主进程里的 dialog。
    await first.app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
    }, backupPath)

    await first.page.getByRole('button', { name: '备份到文件' }).click()
    await expect.poll(() => existsSync(backupPath), { timeout: 15_000 }).toBe(true)

    const data = JSON.parse(readFileSync(backupPath, 'utf8'))
    expect(Array.isArray(data.students)).toBe(true)
    expect(data.students).toHaveLength(5)
  } finally {
    await first.close()
  }

  const second = await launchApp()
  try {
    await expect(second.page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await second.app.evaluate(({ dialog }, p) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
    }, backupPath)
    await openDataSettings(second.page)

    await second.page.getByRole('button', { name: '从文件恢复' }).click()
    await expect(second.page.getByText('导入前请确认', { exact: true })).toBeVisible()
    await second.page.getByRole('button', { name: '确定导入' }).click()
    await expect(second.page.getByText(/导入成功，共恢复 5 名学生/)).toBeVisible({ timeout: 30_000 })
  } finally {
    await second.close()
    rmSync(backupDir, { recursive: true, force: true })
  }
})
