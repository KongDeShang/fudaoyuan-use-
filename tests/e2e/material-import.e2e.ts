import { test, expect } from '@playwright/test'
import { launchApp } from './fixtures/app'

test('上传材料按原字段原值保存，并有预览与撤销', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.location.hash = '#/import-center' })
    await expect(page.locator('.import-center-view')).toBeVisible()

    await page.getByRole('button', { name: '选择材料文件' }).click()
    await expect(page.locator('.material-import-dialog')).toBeVisible()
    await page.locator('input.mi-file').setInputFiles({
      name: '形象成绩.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('学号,姓名,形象成绩,加分项-自定义\n2026001,张三,95,原样保留\n2026002,李四,88,不补默认字段\n')
    })

    await expect(page.getByText(/读出 1 张非空工作表/)).toBeVisible()
    await expect(page.locator('.mi-sheet')).toContainText('形象成绩')
    await expect(page.locator('.mi-sheet')).toContainText('加分项-自定义')

    await page.getByRole('button', { name: '确认导入 1 份材料' }).click()
    await expect(page.getByText(/已原样保存 1 份材料快照/)).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: '撤销这次导入' }).click()
    await page.getByRole('button', { name: '撤销导入', exact: true }).click()
    await expect(page.getByText('已撤销这次材料导入')).toBeVisible()
  } finally {
    await ctx.close()
  }
})
