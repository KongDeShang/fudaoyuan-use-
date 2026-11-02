import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const tasksCsv = join(__dirname, '..', 'fixtures', 'e2e', 'tasks-2.csv')

test('E5 新增待办类型可批量导入并在工作任务里看到', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()
    await page.getByRole('button', { name: /查看全部 \d+ 类/ }).click()

    const title = page.locator('.import-center-card__title', { hasText: /^待办$/ })
    const card = page.locator('.import-center-card').filter({ has: title })
    await card.getByRole('button', { name: /导入/ }).click()
    await page.locator('input.imp-file').setInputFiles(tasksCsv)
    await page.getByRole('button', { name: '下一步' }).click()
    await page.getByRole('button', { name: /确认导入/ }).click()
    await expect(page.getByText(/导入完成/)).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: '完成' }).click()

    await page.evaluate(() => { window.location.hash = '#/tasks' })
    await expect(page.locator('.tasks-view')).toBeVisible()
    await page.getByRole('tab', { name: '备忘录' }).click()
    await expect(page.locator('.tasks-view')).toContainText('E2E 导入待办')
    await expect(page.locator('.tasks-view')).toContainText('E2E 第二条待办')
  } finally {
    await ctx.close()
  }
})

test('导入对话框支持把文件直接拖进来', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()
    await page.locator('.import-center-card').first().getByRole('button', { name: /导入/ }).click()
    await expect(page.locator('.imp-drop')).toBeVisible()
    await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.items.add(new File(['学号,姓名,班级\n2026001,张三,机2401-1\n'], 'students.csv', { type: 'text/csv' }))
      document.querySelector('.import-host').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    })
    await expect(page.getByText(/读了 1 行数据/)).toBeVisible({ timeout: 15_000 })
  } finally {
    await ctx.close()
  }
})
