import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..')
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('D1 · 导入前恢复点接线', () => {
  it('通用导入在第一次真实写入前创建恢复点，失败即返回', () => {
    const src = read('src/renderer/src/components/import/ImportDialog.vue')
    const runStart = src.indexOf('async function runImport()')
    const run = src.slice(runStart, src.indexOf('/** 导入成功后把这次对上的表头记下来'))
    const recoveryAt = run.indexOf('if (!await ensureImportRecovery()) return')
    const writeAt = run.indexOf('const stat = mergeRows(')

    expect(src).toContain("import { createImportRecoveryPoint } from '../../utils/importRecovery'")
    expect(src).toContain('async function ensureImportRecovery()')
    expect(src).toContain('导入已中止，现有数据没有改变')
    expect(recoveryAt).toBeGreaterThan(-1)
    expect(writeAt).toBeGreaterThan(recoveryAt)
  })

  it('备份进行中锁住确认按钮，避免双击产生两批写入', () => {
    const src = read('src/renderer/src/components/import/ImportDialog.vue')
    expect(src).toMatch(/:loading="importing"[\s\S]*?:disabled="!canImport"/)
    expect(src).toContain('if (importing.value) return')
    expect(src).toContain(':close-on-press-escape="!importing"')
    expect(src).toContain(':show-close="!importing"')
    expect(src).toContain('<el-button :disabled="importing" @click="back">上一步</el-button>')
  })

  it('浏览器预览二次确认，结果页再次说明没有恢复点', () => {
    const src = read('src/renderer/src/components/import/ImportDialog.vue')
    expect(src).toContain('仅在预览中继续')
    expect(src).toContain('浏览器预览模式没有自动恢复点')
    expect(src).toContain('正式使用请在桌面版完成导入')
  })

  it('政策附件入库同样先创建恢复点，再写附件和记录', () => {
    const src = read('src/renderer/src/components/policy/PolicyImportDialog.vue')
    const saveStart = src.indexOf('async function onSave()')
    const save = src.slice(saveStart)
    const recoveryAt = save.indexOf('await requestImportRecovery()')
    const attachmentAt = save.indexOf('await addPolicyFile(')
    const recordAt = save.indexOf('mutation.createRecord(')

    expect(src).toContain("import { createImportRecoveryPoint } from '../../utils/importRecovery'")
    expect(recoveryAt).toBeGreaterThan(-1)
    expect(attachmentAt).toBeGreaterThan(recoveryAt)
    expect(recordAt).toBeGreaterThan(attachmentAt)
    expect(src).toContain('政策入库已中止，现有数据没有改变')
    expect(src).toContain(':close-on-press-escape="!saving"')
    expect(src).toContain(':show-close="!saving"')
    expect(src).toContain('if (saving.value) return')
  })
})
