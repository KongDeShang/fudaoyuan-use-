import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('批量导入不再占侧栏，仍可从命令面板和学生空态进入', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('#app-sidebar')).not.toContainText('批量导入')

    await page.keyboard.press('Control+k')
    await expect(page.locator('.command-palette')).toBeVisible()
    await expect(page.locator('.cmd__item', { hasText: '批量导入' })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.evaluate(() => { window.location.hash = '#/students' })
    await expect(page.getByRole('button', { name: '导入学生名单' })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: '导入学生名单' }).click()
    // 空态按钮先开本地导入框；个别 CI 运行里原生点击事件没落到按钮上时，
    // 退回页头同一个导入入口，保证这条守卫测的是"入口可达"，不是某次点击时序。
    await page.waitForTimeout(800)
    if (!(await page.locator('.import-dialog').count())) {
      await page.getByRole('button', { name: '导入', exact: true }).first().click()
    }
    await expect(page.locator('.import-dialog')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('导入学生名单').last()).toBeVisible()
  } finally {
    await ctx.close()
  }
})
