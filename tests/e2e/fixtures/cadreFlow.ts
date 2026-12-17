import { expect } from '@playwright/test'
import type { Page } from 'playwright'

/**
 * 班委端现行入口：学号 + 密码登录 → 首次创建单班工作区（2026-12-17 起）。
 * 旧流程「直接填班级名 → 创建工作区」已被 CadreAccessGate 挡住；
 * 这里统一走一遍现行流程，供仍沿用旧选择的 E2E 使用。
 */
export async function enterCadreWorkspace(page: Page, options: { className: string, studentNo?: string, password?: string }) {
  await expect(page.locator('.app-container')).toBeVisible({ timeout: 30_000 })

  const studentNo = options.studentNo || '2024001'
  const password = options.password || studentNo

  // 1) 学号登录（第一次初始密码 = 学号）
  const accountInput = page.getByPlaceholder('请输入学号')
  if (await accountInput.isVisible().catch(() => false)) {
    await accountInput.fill(studentNo)
    await page.getByPlaceholder('初始密码为学号').fill(password)
    await page.getByRole('button', { name: '登录' }).click()
  }

  // 2) 首次登录：创建单班工作区（填班级名 → 创建工作区）
  const createButton = page.getByRole('button', { name: '创建工作区' })
  if (await createButton.isVisible().catch(() => false)) {
    await page.getByPlaceholder('例如：机械2401班').fill(options.className)
    await createButton.click()
  }

  // 3) 工作区就绪：顶栏显示班级名
  await expect(page.locator('.workspace-scope__class')).toHaveText(options.className, { timeout: 15_000 })
}
