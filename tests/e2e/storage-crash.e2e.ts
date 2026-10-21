import { test, expect } from '@playwright/test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchApp } from './fixtures/app'

function makeStudentsCsv(dir, count) {
  const p = join(dir, 'students-crash.csv')
  const rows = ['学号,姓名,性别,班级,专业,院系,手机号,学籍状态']
  for (let i = 1; i <= count; i++) {
    rows.push(`C${String(i).padStart(5, '0')},学生${i},男,计算机1班,计算机科学与技术,信息学院,138${String(i).padStart(8, '0')},在读`)
  }
  writeFileSync(p, rows.join('\n') + '\n')
  return p
}

async function importStudents(page, file) {
  await page.evaluate(() => { window.location.hash = '#/import-center' })
  await expect(page.locator('.import-center-view')).toBeVisible()
  const title = page.locator('.import-center-card__title', { hasText: /^学生名单$/ })
  await page.locator('.import-center-card').filter({ has: title }).getByRole('button', { name: /导入/ }).click()
  await page.locator('input.imp-file').setInputFiles(file)
  const next = page.getByRole('button', { name: '下一步' })
  await next.click()
  await page.getByRole('button', { name: /确认导入/ }).click()
}

/** 从 IndexedDB 读 parts/students；只读，不经过 store。 */
async function readStudentsCount(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('edu-workbench-store', 1)
    req.onerror = () => resolve(-1)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('data', 'readonly')
      const store = tx.objectStore('data')
      const metaReq = store.get('_meta')
      metaReq.onerror = () => resolve(-1)
      metaReq.onsuccess = () => {
        const meta = metaReq.result
        if (!meta || !Array.isArray(meta.parts) || !meta.parts.includes('students')) {
          resolve(0)
          return
        }
        const rowsReq = store.get('col:students')
        rowsReq.onerror = () => resolve(-1)
        rowsReq.onsuccess = () => resolve(Array.isArray(rowsReq.result) ? rowsReq.result.length : 0)
      }
    }
  }))
}

test('O1 导入写入过程中杀 renderer，重启后学生集合要么 0 要么完整 2000', async () => {
  test.setTimeout(120_000)
  const tmp = mkdtempSync(join(tmpdir(), 'edu-e2e-crash-'))
  const csv = makeStudentsCsv(tmp, 2000)
  const first = await launchApp({ keepUserData: true })
  try {
    await expect(first.page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    await importStudents(first.page, csv)
    // 300ms 足够让导入进入 IndexedDB 写入，但通常还写不完 2000 条。
    await first.page.waitForTimeout(300)
    await first.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer()
    }).catch(() => {})
  } finally {
    await first.close().catch(() => {})
  }

  const second = await launchApp({ userData: first.userData })
  try {
    await expect(second.page.locator('.home-view')).toBeVisible({ timeout: 30_000 })
    const count = await readStudentsCount(second.page)
    expect([0, 2000], '不允许出现半批学生').toContain(count)
  } finally {
    await second.close().catch(() => {})
    rmSync(tmp, { recursive: true, force: true })
    rmSync(first.userData, { recursive: true, force: true })
  }
})
