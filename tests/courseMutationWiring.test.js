import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..')
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('C3a · 成绩与课程写入统一经过 mutation', () => {
  it('CourseView 不再直接 push / splice / Object.assign 业务集合', () => {
    const src = read('src/renderer/src/components/scores/CourseView.vue')
    expect(src).toContain('createMutationService')
    expect(src).toContain('mutation.applyBatch')
    expect(src).not.toMatch(/store\.scores\.(push|splice)/)
    expect(src).not.toMatch(/store\.courses\.(push|splice)/)
    expect(src).not.toMatch(/store\.timetable\.(push|splice)/)
    expect(src).not.toMatch(/Object\.assign\((record|target|source|row)/)
  })

  it('成绩导入新建课程也不再直接 push', () => {
    const src = read('src/renderer/src/components/import/ImportDialog.vue')
    expect(src).toContain("mutation.applyBatch(")
    expect(src).toContain("collection: 'courses'")
    expect(src).not.toContain('store.courses.push')
  })
})
