import { test, expect } from '@playwright/test'
import { launchCadreApp } from './fixtures/app'

test('首次创建单班工作区后进入共享学生页', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('创建单班工作区', { exact: false })).toBeVisible()
    await expect(page.getByText('本班数据', { exact: true })).toHaveCount(0)
    await expect(page.getByText('先用演示数据看看', { exact: true })).toHaveCount(0)
    await expect(page.getByText('班长主节点', { exact: false })).toHaveCount(0)
    await expect(page.getByText('本机局域网地址', { exact: false })).toHaveCount(0)
    await expect(page.getByText('加入已有班级', { exact: false })).toHaveCount(0)

    await page.getByPlaceholder('例如：机械2401班').fill('机械2401班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2401班')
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
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2402班')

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


test('R8 班委端不出现多班控件：顶栏/首页/学生页/设置', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await page.getByPlaceholder('例如：机械2401班').fill('机械2406班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2406班')

    // 顶栏只显示当前班，没有「全部班级」
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2406班')

    // 首页：没有跨班「我的班级」面板，KPI 是单班四项
    await page.evaluate(() => { window.location.hash = '#/home' })
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('我的班级', { exact: true })).toHaveCount(0)
    await expect(page.getByText('人数', { exact: true })).toBeVisible()
    await expect(page.getByText('本周考勤', { exact: true })).toBeVisible()
    await expect(page.getByText('待谈话', { exact: true })).toBeVisible()
    await expect(page.getByText('导入本班学生名单', { exact: true })).toBeVisible()

    // 学生页：没有班级导航 rail 与「班级数」统计
    await page.evaluate(() => { window.location.hash = '#/students' })
    await expect(page.locator('.students-view')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.students-class-rail')).toHaveCount(0)

    // 设置：关于栏开放授权与激活码，恢复出厂（C-8）与软件更新保留
    await page.locator('button[aria-label="设置"]').click()
    await page.getByRole('tab', { name: '关于' }).click()
    await expect(page.getByText('授权与升级', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '输入激活码' })).toBeVisible()
    await expect(page.getByRole('button', { name: '恢复出厂设置' })).toBeVisible()
    await expect(page.getByText('软件更新', { exact: true })).toBeVisible()
  } finally {
    await ctx.close()
  }
})

test('R8 班委端课表导入范围锁定当前班，不提供班级选择', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await page.getByPlaceholder('例如：机械2401班').fill('机械2407班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2407班')

    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible({ timeout: 15_000 })
    await page.locator('.import-center-card', { hasText: '课表' }).getByRole('button', { name: '导入' }).click()
    await expect(page.locator('.import-dialog')).toBeVisible({ timeout: 20_000 })

    // 班级范围固定为当前班（不渲染班级下拉），学期下拉仍在
    await expect(page.locator('.imp-scope__locked')).toHaveText('机械2407班')
    await expect(page.locator('.imp-scope__row').first().locator('.el-select')).toHaveCount(0)
    await expect(page.locator('.imp-scope__row').nth(1).locator('.el-select')).toHaveCount(1)
  } finally {
    await ctx.close()
  }
})

test('班委端可以在班内协作页维护成员并打开交接导出', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await page.getByPlaceholder('例如：机械2401班').fill('机械2403班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2403班')

    // C-6：成员维护在「班内协作」页；交接导出为页内图标入口。
    await page.getByRole('link', { name: '班内协作' }).click()
    await expect(page.locator('.collab')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: '添加班委成员' }).click()
    await page.getByPlaceholder('成员姓名').fill('张同学')
    await page.getByRole('button', { name: '保存成员' }).click()
    await expect(page.getByText('张同学').first()).toBeVisible()

    await page.locator('button[aria-label="交接导出"]').click()
    await expect(page.getByRole('heading', { name: '班级交接导出' })).toBeVisible()
    await expect(page.getByRole('button', { name: '导出 .ewclass' })).toBeVisible()
  } finally {
    await ctx.close()
  }
})

test('班委端资料库显示随包只读固定资产且不可删除', async () => {
  const ctx = await launchCadreApp()
  const page = ctx.page
  try {
    await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })
    await page.getByPlaceholder('例如：机械2401班').fill('机械2410班')
    await page.getByRole('button', { name: '创建工作区' }).click()
    await expect(page.locator('.workspace-scope__class')).toHaveText('机械2410班')

    await page.getByRole('link', { name: '资料库' }).click()
    await expect(page.locator('.docs-view')).toBeVisible({ timeout: 15_000 })
    const guide = page.locator('.doc-item--bundled').filter({ hasText: '高性价比人生指南' })
    await expect(guide).toBeVisible()
    await expect(guide).toContainText('只读')
    await expect(guide).not.toContainText('随程序安装')
    await expect(guide.getByRole('button', { name: '打开' })).toBeVisible()
    await expect(guide.getByRole('button', { name: '删除' })).toHaveCount(0)
  } finally {
    await ctx.close()
  }
})


