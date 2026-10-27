import { test, expect } from '@playwright/test'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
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
  await expect(page.getByRole('button', { name: '完整备份（含全部数据）' })).toBeVisible()
}

test('完整备份在新实例恢复 5 名学生和偏好', async () => {
  const backupDir = mkdtempSync(join(process.cwd(), '.e2e-backup-'))
  const backupPath = join(backupDir, '完整备份.zip')
  const first = await launchApp()
  try {
    await importStudents(first.page)
    await first.page.evaluate(() => localStorage.setItem('edu-workbench:theme-pref', 'dark'))
    await openDataSettings(first.page)

    // 原生保存对话框替换成固定路径：Playwright 碰不到系统对话框，但可以改主进程里的 dialog。
    await first.app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
    }, backupPath)

    await first.page.getByRole('button', { name: '完整备份（含全部数据）' }).click()
    await first.page.getByRole('button', { name: '不加密' }).click()
    await expect.poll(() => existsSync(backupPath), { timeout: 20_000 }).toBe(true)
    expect(statSync(backupPath).size).toBeGreaterThan(0)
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

    await second.page.getByRole('button', { name: '从完整备份恢复' }).click()
    await expect(second.page.getByText('导入完整备份前请确认', { exact: true })).toBeVisible()
    await second.page.getByRole('button', { name: '确定导入' }).click()
    await expect(second.page.getByText(/完整备份已恢复，共 5 名学生/)).toBeVisible({ timeout: 30_000 })
    // localStorage 界面偏好也随包恢复（主题在下次启动/界面刷新时生效）
    expect(await second.page.evaluate(() => localStorage.getItem('edu-workbench:theme-pref'))).toBe('dark')

    // 偏好随 backup.json 一起回来：打开设置资料页能看到导入时的称呼/主题设置仍可用。
    await second.page.evaluate(() => { window.location.hash = '#/settings?tab=data' })
    await expect(second.page.getByRole('button', { name: '完整备份（含全部数据）' })).toBeVisible()
  } finally {
    await second.close()
    rmSync(backupDir, { recursive: true, force: true })
  }
})
