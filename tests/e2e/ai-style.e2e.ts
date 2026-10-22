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
  await page.locator('input.imp-file').setInputFiles(file)
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByRole('button', { name: /确认导入/ }).click()
  const approve = page.getByRole('button', { name: '同意并继续' })
  if (await approve.isVisible().catch(() => false)) await approve.click()
  await expect(page.getByText(/导入完成/)).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: '完成' }).click()
}

test('AI 回答使用圆润整块气泡，没有侧边蓝线和内部标签，统计范围写成自然句', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await importSheet(page, '学生名单', studentsCsv)
    await importSheet(page, '成绩', scoresCsv)

    await page.evaluate(() => { window.location.hash = '#/ai' })
    await expect(page.locator('.ai-view')).toBeVisible()
    await page.getByPlaceholder(/问点什么/).fill('计算机1班成绩怎么样')
    await page.locator('.chat-composer__send').click()

    const answer = page.locator('.chat-msg--assistant').last()
    await expect(answer).toBeVisible({ timeout: 30_000 })
    await expect(answer).toContainText(/按当前筛选出的 \d+ 条有分数的成绩计算/, { timeout: 30_000 })
    const text = await answer.innerText()
    expect(text).not.toMatch(/下一步建议|数字口径|统计口径|筛选条件|换一种说法|话语润色|已录入|查到了|我看了一下/)
    expect(text).toContain('下面按班级 计算机1班来算。')

    const bubble = answer.locator('.chat-msg__bubble').first()
    const style = await bubble.evaluate((el) => {
      const s = getComputedStyle(el)
      return {
        bg: s.backgroundColor,
        border: parseFloat(s.borderTopWidth),
        radius: parseFloat(s.borderTopLeftRadius),
        shadow: s.boxShadow
      }
    })
    expect(style.bg).not.toBe('rgba(0, 0, 0, 0)')
    expect(style.border).toBeGreaterThan(0)
    expect(style.border).toBeLessThanOrEqual(2)
    expect(style.radius).toBeGreaterThanOrEqual(14)
    expect(style.shadow).not.toBe('none')

    const lineBefore = await answer.locator('.ans-line').first().evaluate((el) => getComputedStyle(el, '::before').content)
    expect(lineBefore).toBe('none')

    const leadStyle = await answer.locator('.ans-lead').first().evaluate((el) => {
      const s = getComputedStyle(el)
      return { weight: s.fontWeight, size: s.fontSize }
    })
    expect(leadStyle.weight).toBe('400')
    expect(leadStyle.size).toBe('14px')
    await page.screenshot({ path: 'tmp-ai-answer.png' })
  } finally {
    await ctx.close()
  }
})
