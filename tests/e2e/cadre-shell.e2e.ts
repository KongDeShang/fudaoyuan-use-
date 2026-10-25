import { test, expect } from '@playwright/test'
import { launchCadreApp } from './fixtures/app'

test('首次创建单班工作区后进入共享学生页', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('创建单班工作区', { exact: false })).toBeVisible()

    await page.getByPlaceholder('例如：机械2401班').fill('机械2401班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.cadre-bound__name')).toHaveText('机械2401班')
    await expect(page.locator('.nav-groups')).toBeVisible()
    await page.getByRole('link', { name: '学生档案' }).click()
    await expect(page.locator('.students-view, .view')).toBeVisible({ timeout: 15_000 })
  } finally {
    await ctx.close()
  }
})


test('班委端设置里能找到软件更新', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('link', { name: '政策智库' })).toBeVisible()
    await expect(page.getByRole('link', { name: '信息采集' })).toBeVisible()
    await page.getByPlaceholder('例如：机械2401班').fill('机械2402班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.cadre-bound__name')).toHaveText('机械2402班')

    await page.locator('button[aria-label="设置"]').click()
    await expect(page.getByRole('button', { name: '添加班级' })).toHaveCount(0)
    await expect(page.getByRole('tab', { name: '关于' })).toBeVisible()
    await page.getByRole('tab', { name: '关于' }).click()
    await expect(page.getByRole('tab', { name: '关于' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('软件更新', { exact: true })).toBeVisible()
    await expect(page.getByRole('tabpanel', { name: '关于' }).getByRole('button', { name: /检查更新/ })).toBeVisible()
  } finally {
    await ctx.close()
  }
})


test('班委端可以维护成员并打开交接导出', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await page.getByPlaceholder('例如：机械2401班').fill('机械2403班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.cadre-bound__name')).toHaveText('机械2403班')

    await page.getByRole('link', { name: '成员设备' }).click()
    await page.getByPlaceholder('成员姓名').fill('张同学')
    await page.getByRole('button', { name: '添加成员' }).click()
    await expect(page.getByText('张同学').first()).toBeVisible()

    await page.getByRole('link', { name: '交接导出' }).click()
    await expect(page.getByRole('heading', { name: '班级交接导出' })).toBeVisible()
    await expect(page.getByRole('button', { name: '导出 .ewclass' })).toBeVisible()
  } finally {
    await ctx.close()
  }
})
