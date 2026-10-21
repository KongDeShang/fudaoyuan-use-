import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const studentsCsv = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')
const scoresCsv = join(__dirname, '..', 'fixtures', 'e2e', 'scores-5.csv')

async function importSheet(page, label, file) {
  await page.evaluate(() => { window.location.hash = '#/import-center' })
  await expect(page.locator('.import-center-view')).toBeVisible()
  const title = page.locator('.import-center-card__title', { hasText: new RegExp('^' + label + '$') })
  const card = page.locator('.import-center-card').filter({ has: title })
  await card.getByRole('button', { name: /导入/ }).click()
  await expect(page.locator('input.imp-file')).toBeAttached()
  await page.locator('input.imp-file').setInputFiles(file)
  const next = page.getByRole('button', { name: '下一步' })
  await expect(next).toBeVisible({ timeout: 15_000 })
  await next.click()
  const confirm = page.getByRole('button', { name: /确认导入/ })
  await expect(confirm).toBeVisible({ timeout: 15_000 })
  await confirm.click()
  const approve = page.getByRole('button', { name: '同意并继续' })
  if (await approve.isVisible().catch(() => false)) await approve.click()
  await expect(page.getByText(/导入完成/)).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: '完成' }).click()
}

test('E3 导入成绩后按班级看排名与不及格统计', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await importSheet(page, '学生名单', studentsCsv)
    await importSheet(page, '成绩', scoresCsv)

    await page.evaluate(() => { window.location.hash = '#/scores' })
    await expect(page.locator('.scores-view')).toBeVisible({ timeout: 20_000 })
    await page.locator('.score-class-nav__item', { hasText: '计算机1班' }).first().click()

    await expect(page.locator('.score-stats')).toContainText('人次不及格')
    await expect(page.locator('.score-stats')).toContainText('加权平均分')
    await expect(page.locator('.score-stats')).toContainText('及格率')
    const table = page.locator('.score-master__panel .el-table').first()
    await expect(table).toContainText('张伟')
    await expect(table).toContainText('李娜')
  } finally {
    await ctx.close()
  }
})
