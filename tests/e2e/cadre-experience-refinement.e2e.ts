import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchCadreApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')

async function createWorkspace(page, className: string) {
  await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
  await page.getByPlaceholder('例如：机械2401班').fill(className)
  await page.getByRole('button', { name: '创建工作区' }).click()
  await expect(page.locator('.workspace-scope__class')).toHaveText(className)
}

async function importStudents(page) {
  await page.locator('.students-view').getByRole('button', { name: '导入', exact: true }).click()
  await expect(page.locator('.import-dialog')).toBeVisible()
  await page.locator('input.imp-file').setInputFiles(csvPath)
  await page.getByRole('button', { name: '下一步' }).click()
  const confirm = page.getByRole('button', { name: /确认导入/ })
  await expect(confirm).toBeVisible({ timeout: 15_000 })
  await confirm.click()
  await expect(page.getByText(/导入完成/)).toBeVisible()
  await page.getByRole('button', { name: '完成' }).click()
}

test('班委端学生名单按绑定班硬隔离，并进入独立档案页', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await createWorkspace(page, '计算机1班')
    await page.getByRole('link', { name: '学生档案' }).click()
    await expect(page.locator('.students-view')).toBeVisible({ timeout: 15_000 })

    await expect(page.locator('.user-brief:not(.user-brief--mini)')).not.toContainText('管理：')
    await expect(page.getByPlaceholder('搜索姓名/拼音/学号')).toBeVisible()
    await expect(page.locator('.students-class-rail')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /筛选学生/ })).toBeVisible()

    await importStudents(page)
    await expect(page.getByText('共 2 名学生')).toBeVisible()
    await expect(page.getByText('张伟')).toBeVisible()
    await expect(page.getByText('李娜')).toBeVisible()
    await expect(page.getByText('王强')).toHaveCount(0)
    await expect(page.locator('.student-list-table thead')).not.toContainText('班级')
    await expect(page.locator('.record-table__density')).toHaveCount(0)

    await page.getByText('张伟', { exact: true }).click()
    await expect(page).toHaveURL(/#\/students\/[^/?#]+/)
    await expect(page.locator('.profile-page')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.el-drawer.profile-drawer')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '返回学生列表' })).toBeVisible()

    const detailUrl = page.url()
    await page.reload()
    await expect(page.locator('.profile-page')).toBeVisible({ timeout: 30_000 })
    expect(page.url()).toBe(detailUrl)
  } finally {
    await ctx.close()
  }
})

test('班委端荣誉类型可添加并持久化', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await createWorkspace(page, '机械2407班')
    await page.getByRole('link', { name: '评优榜样' }).click()
    await expect(page.locator('.honor-view')).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: '管理类型' }).click()
    await page.getByPlaceholder('例如：活动获奖').fill('活动获奖')
    await page.getByRole('button', { name: '添加类型' }).click()
    await expect(page.getByRole('dialog')).toContainText('活动获奖')
    await page.getByRole('button', { name: '完成' }).click()

    await page.reload()
    await expect(page.locator('.honor-view')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: '管理类型' }).click()
    await expect(page.getByRole('dialog')).toContainText('活动获奖')
  } finally {
    await ctx.close()
  }
})

test('班委端心理摸排使用本班 KPI 与横向时间线', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await createWorkspace(page, '计算机1班')
    await page.getByRole('link', { name: '学生档案' }).click()
    await expect(page.locator('.students-view')).toBeVisible({ timeout: 15_000 })
    await importStudents(page)

    await page.evaluate(() => { window.location.hash = '#/psych' })
    await expect(page.locator('.psych-view')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: '新增摸排' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('.el-select input').first().fill('张伟')
    await page.getByRole('option', { name: /张伟/ }).click()
    await dialog.getByRole('button', { name: /保存/ }).click()
    await expect(page.getByRole('button', { name: /打开 张伟 档案/ })).toBeVisible()
    await expect(page.locator('.dp-bars')).toHaveCount(0)
    await expect(page.locator('.timeline-rail')).toBeVisible()
    await expect(page.locator('.psych-flat__periods')).toHaveCount(0)
  } finally {
    await ctx.close()
  }
})
