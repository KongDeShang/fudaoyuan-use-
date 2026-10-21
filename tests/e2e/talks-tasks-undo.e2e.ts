import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')
const TASK = 'E2E AI 撤销后保留的待办'

async function importStudents(page) {
  await page.evaluate(() => { window.location.hash = '#/import-center' })
  await page.locator('.import-center-card').filter({ has: page.locator('.import-center-card__title', { hasText: /^学生名单$/ }) }).getByRole('button', { name: /导入/ }).click()
  await page.locator('input.imp-file').setInputFiles(csvPath)
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByRole('button', { name: /确认导入/ }).click()
  await expect(page.getByText(/导入完成/)).toBeVisible()
  await page.getByRole('button', { name: '完成' }).click()
}

test('E4 AI 写谈话 + 建待办 + 日志撤销 AI 写入', async () => {
  test.setTimeout(120_000)
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await importStudents(page)

    await page.evaluate(() => { window.location.hash = '#/ai' })
    await expect(page.locator('.ai-view')).toBeVisible()
    await page.getByPlaceholder(/问点什么/).fill('记一下：张伟今天谈了30分钟，状态不错')
    await page.locator('.chat-composer__send').click()
    const card = page.locator('.write-card', { hasText: '张伟' }).last()
    await expect(card).toBeVisible({ timeout: 30_000 })
    await card.getByRole('button', { name: '确认写入' }).click()
    await expect(card.locator('.write-card__badge')).toContainText('已写入')

    await page.evaluate(() => { window.location.hash = '#/tasks' })
    await expect(page.locator('.tasks-view')).toBeVisible()
    await page.getByRole('tab', { name: '备忘录' }).click()
    await page.getByRole('button', { name: '新建备忘录' }).first().click()
    const dialog = page.locator('.el-dialog:visible').filter({ hasText: '新建备忘录' }).first()
    await dialog.getByPlaceholder('请输入备忘录标题').fill(TASK)
    await dialog.getByRole('button', { name: '保存' }).click()
    await expect(page.locator('.tasks-view')).toContainText(TASK)

    await page.evaluate(() => { window.location.hash = '#/logs' })
    await expect(page.locator('.logs-view')).toBeVisible()
    await page.getByRole('button', { name: '撤销最近一步 AI 写入' }).click()
    await page.getByRole('button', { name: '撤销', exact: true }).click()
    await page.waitForTimeout(300)

    await page.evaluate(() => { window.location.hash = '#/talks' })
    await expect(page.locator('.talks-view')).toContainText('总记录0')
    await page.evaluate(() => { window.location.hash = '#/tasks' })
    await page.getByRole('tab', { name: '备忘录' }).click()
    await expect(page.locator('.tasks-view')).toContainText(TASK)
  } finally {
    await ctx.close()
  }
})
