import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..')
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('C3c · 谈话与政策写入统一经过 mutation', () => {
  it('Talk 页不再直接改写 talks', () => {
    const src = read('src/renderer/src/views/Talks.vue')
    expect(src).toContain('mutation.updateRecord')
    expect(src).toContain('mutation.createRecord')
    expect(src).toContain('mutation.deleteRecord')
    expect(src).not.toMatch(/store\.talks\.(push|splice)/)
    expect(src).not.toMatch(/Object\.assign\(store\.talks\[/)
  })

  it('政策导入与资讯归档不再直接 push policy', () => {
    const dialog = read('src/renderer/src/components/policy/PolicyImportDialog.vue')
    const archive = read('src/renderer/src/utils/feeds/archive.js')
    expect(dialog).toContain('mutation.createRecord')
    expect(dialog).not.toContain('store.policy.push')
    expect(archive).toContain('mutation.applyBatch')
    expect(archive).not.toContain('store.policy.push')
  })

  it('通用批量录入不再直接 push 目标集合', () => {
    const src = read('src/renderer/src/utils/batchEntry.js')
    expect(src).toContain('mutation.applyBatch')
    expect(src).not.toMatch(/target\.push\(/)
  })
})
