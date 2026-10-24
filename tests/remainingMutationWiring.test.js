import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..')
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('C3d · 剩余用户写入统一经过 mutation', () => {
  it('批量修改、档案抽屉与学生合并不再直接改集合', () => {
    const batch = read('src/renderer/src/utils/batchUpdate.js')
    const drawer = read('src/renderer/src/components/student/StudentProfileDrawer.vue')
    const merge = read('src/renderer/src/utils/studentMerge.js')

    expect(batch).toContain('mutation.applyBatch')
    expect(batch).not.toMatch(/Object\.assign\(p\.record, patch\)/)

    expect(drawer).toContain('mutation.updateRecord')
    expect(drawer).toContain('mutation.deleteRecord')
    expect(drawer).not.toMatch(/store\[key\]\.(push|splice)/)

    expect(merge).toContain('mutation.applyBatch')
    expect(merge).not.toMatch(/store\.students\s*=\s*\(store\.students/)
    expect(merge).not.toMatch(/Object\.assign\(primary, plan\.primaryAfter\)/)
  })

  it('AI 确认写入只调用 store.mutations，不在 ai-core 内直接 push', () => {
    const src = read('src/renderer/src/ai-core/writeOps.js')
    expect(src).toContain('const mutation = store.mutations')
    expect(src).toContain('mutation.applyBatch')
    expect(src).not.toMatch(/store\[tool\.collection\]\.push/)
    expect(src).not.toContain("from '../stores/mutation'")
  })

  it('任务勾选和谈话回访状态不再直接赋值', () => {
    const tasks = read('src/renderer/src/views/Tasks.vue')
    const dashboard = read('src/renderer/src/utils/useDashboard.js')
    const talks = read('src/renderer/src/views/Talks.vue')

    expect(tasks).toMatch(/function toggleTask\(task\)[\s\S]*mutation\.updateRecord/)
    expect(dashboard).toMatch(/function toggleTask\(task\)[\s\S]*mutation\.updateRecord/)
    expect(talks).toMatch(/function markFollowUpDone\(talk\)[\s\S]*mutation\.updateRecord/)
    expect(talks).not.toContain('talk.followUpDone = true')
  })
})
