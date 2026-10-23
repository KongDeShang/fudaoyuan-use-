import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

const csvPath = join(__dirname, '..', 'fixtures', 'e2e', 'students-5.csv')

async function importStudents(page) {
  await page.evaluate(() => { window.location.hash = '#/import-center' })
  await expect(page.locator('.import-center-view')).toBeVisible()
  await page.locator('.import-center-card', { hasText: '学生名单' })
    .getByRole('button', { name: /导入/ }).click()
  await page.locator('input.imp-file').setInputFiles(csvPath)
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByRole('button', { name: /确认导入/ }).click()
  await expect(page.getByText(/新增 5 条/)).toBeVisible()
  await page.getByRole('button', { name: '完成' }).click()
}

async function createTalk(page) {
  await page.evaluate(() => { window.location.hash = '#/ai' })
  await expect(page.locator('.ai-view')).toBeVisible()
  await page.getByPlaceholder(/问点什么/).fill('记一下：张伟今天谈了30分钟，状态不错')
  await page.locator('.chat-composer__send').click()
  const card = page.locator('.write-card', { hasText: '张伟' }).last()
  await expect(card).toBeVisible({ timeout: 30_000 })
  await card.getByRole('button', { name: '确认写入' }).click()
  await expect(card.locator('.write-card__badge')).toContainText('已写入')
}

async function talkStudentName(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open('edu-workbench-store', 1)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const get = (store, key) => new Promise((resolve) => {
      const q = store.get(key)
      q.onsuccess = () => resolve(q.result)
      q.onerror = () => resolve(undefined)
    })
    const tx = db.transaction('data', 'readonly')
    const store = tx.objectStore('data')
    const meta = await get(store, '_meta')
    if (meta && meta.version === 2) {
      const talks = await get(store, 'col:talks')
      return talks && talks[0] ? talks[0].studentName : ''
    }
    const blob = await get(store, 'blob')
    return blob && blob.talks && blob.talks[0] ? blob.talks[0].studentName : ''
  })
}

test('学生改名：关联谈话的 studentName 级联更新，studentId 不变', async () => {
  const ctx = await launchApp()
  const page = ctx.page
  try {
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await importStudents(page)
    await createTalk(page)

    await page.evaluate(() => { window.location.hash = '#/students' })
    await expect(page.locator('.students-view')).toBeVisible()
    await page.locator('.students-class-item', { hasText: '计算机1班' }).click()
    const row = page.locator('.student-list-row', { hasText: '张伟' }).first()
    await expect(row).toBeVisible()
    await row.getByRole('button', { name: '更多学生操作' }).click()
    await page.getByRole('menuitem', { name: '编辑学生' }).click()
    await expect(page.getByRole('heading', { name: '编辑学生' })).toBeVisible()

    const name = page.getByPlaceholder('请输入姓名')
    await expect(name).toHaveValue('张伟')
    await name.fill('张伟伟')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText(/已同步 1 条关联记录中的姓名/)).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.student-list-row', { hasText: '张伟伟' })).toBeVisible()

    await expect.poll(() => talkStudentName(page), { timeout: 15_000 }).toBe('张伟伟')
  } finally {
    await ctx.close()
  }
})
