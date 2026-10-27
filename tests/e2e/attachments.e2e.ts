import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'
import { join } from 'node:path'
import fs from 'node:fs'

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
)

test('班会记录能上传、重开和恢复材料', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/meeting' })
    await expect(page.locator('.meeting-view')).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: /新增班会/ }).first().click()
    const dialog = page.locator('.el-dialog').filter({ hasText: '新增班会' })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('主题').fill('材料测试班会')
    await dialog.getByLabel('班级').fill('24测试1班')
    await dialog.getByLabel('主持人').fill('张老师')
    await dialog.getByRole('button', { name: '保存' }).click()
    await expect(dialog).toBeHidden({ timeout: 10_000 })

    await page.getByText('24测试1班').first().click()
    await expect(page.getByText('材料测试班会')).toBeVisible()
    await page.getByRole('button', { name: /材料/ }).last().click()
    const drawer = page.locator('.el-drawer').filter({ hasText: '材料测试班会' })
    await expect(drawer).toBeVisible()
    await drawer.locator('input[type=file]').setInputFiles({
      name: '班会照片.png', mimeType: 'image/png', buffer: tinyPng
    })
    await expect(drawer.getByText('班会照片.png')).toBeVisible({ timeout: 15_000 })
    await expect(drawer.getByText('材料 1')).toBeVisible()

    // 关掉抽屉再打开：材料仍在（不是只在组件内存里）
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden({ timeout: 10_000 })
    await page.getByRole('button', { name: /材料/ }).last().click()
    const reopened = page.locator('.el-drawer').filter({ hasText: '材料测试班会' })
    await expect(reopened.getByText('班会照片.png')).toBeVisible()
    await page.keyboard.press('Escape')

    // 完整备份 ZIP：附件文件随备份走，再导入一次
    const zipPath = join(ctx.userData, '完整备份.zip')
    await ctx.app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
    }, zipPath)
    await page.evaluate(() => { window.location.hash = '#/settings?tab=data' })
    await page.getByRole('button', { name: /完整备份（含全部数据）/ }).click()
    await page.getByRole('button', { name: '不加密' }).click()
    await expect.poll(() => fs.existsSync(zipPath), { timeout: 20_000 }).toBe(true)

    await ctx.app.evaluate(({ dialog }, p) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
    }, zipPath)
    await page.getByRole('button', { name: /从完整备份恢复/ }).click()
    await page.getByRole('button', { name: '确定导入' }).click()
    await expect(page.getByText(/完整备份已恢复/)).toBeVisible({ timeout: 20_000 })

    // 恢复后材料文件仍能打开（不是只恢复了 JSON 元数据）
    await page.evaluate(() => { window.location.hash = '#/meeting' })
    await expect(page.locator('.meeting-view')).toBeVisible()
    await page.getByText('24测试1班').first().click()
    await page.getByRole('button', { name: /材料/ }).last().click()
    const restored = page.locator('.el-drawer').filter({ hasText: '材料测试班会' })
    await expect(restored.getByText('班会照片.png')).toBeVisible()
  } finally {
    await ctx.close()
  }
})
