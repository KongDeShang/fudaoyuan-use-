import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')

test('学生筛选收口：统一入口、条件胶囊与清空闭环', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()
    await page.locator('.import-center-card', { hasText: '学生名单' })
      .getByRole('button', { name: /导入/ }).click()
    await page.locator('input.imp-file').setInputFiles(csvPath)
    await page.getByRole('button', { name: '下一步' }).click()
    await page.getByRole('button', { name: /确认导入/ }).click()
    await expect(page.getByText(/新增 5 条/)).toBeVisible()
    await page.getByRole('button', { name: '完成' }).click()

    await page.evaluate(() => { window.location.hash = '#/students' })
    await expect(page.locator('.students-view')).toBeVisible()
    await page.getByRole('button', { name: /^筛选(?:\s+\d+)?$/ }).click()

    const statusField = page.locator('.student-filter-field', { hasText: '学籍状态' })
    await statusField.locator('.el-select').click()
    await page.locator('.el-select-dropdown:visible').getByRole('option', { name: '在读' }).click()

    await page.getByRole('button', { name: '完成' }).click()

    await expect(page.locator('.student-filter-count')).toHaveText('1')
    await expect(page.locator('.filter-bar__chip')).toHaveCount(1)
    await expect(page.locator('.filter-bar__chip', { hasText: '状态：在读' })).toBeVisible()

    await page.getByRole('button', { name: '清除筛选：状态：在读' }).click()
    await expect(page.locator('.student-filter-count')).toHaveCount(0)

    await page.getByRole('button', { name: /^筛选(?:\s+\d+)?$/ }).click()
    await statusField.locator('.el-select').click()
    await page.locator('.el-select-dropdown:visible').getByRole('option', { name: '在读' }).click()
    await page.getByRole('button', { name: '完成' }).click()
    await expect(page.locator('.student-filter-count')).toHaveText('1')

    await page.getByRole('button', { name: /^筛选(?:\s+\d+)?$/ }).click()
    await page.getByRole('button', { name: '清除全部' }).click()
    await page.getByRole('button', { name: '完成' }).click()
    await expect(page.locator('.student-filter-count')).toHaveCount(0)
    await expect(page.locator('.filter-bar__chip')).toHaveCount(0)
  } finally {
    await ctx.close()
  }
})
