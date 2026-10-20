import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const source = fs.readFileSync(path.resolve('src/renderer/src/views/Students.vue'), 'utf8')

describe('学生页班级档案包导出选项', () => {
  it('七类记录默认全部勾选，并与花名册敏感字段开关解耦', () => {
    expect(source).toContain('DEFAULT_ARCHIVE_RECORD_KEYS')
    expect(source).toContain('v-model="archiveRecordKeys"')
    expect(source).not.toContain('option.sensitive && !archiveIncludeSensitive')
    expect(source).toContain('recordKeys: archiveRecordKeys.value')
    expect(source).toContain('七类记录默认全部包含')
  })

  it('敏感开关只控制花名册敏感字段，不再清空个人记录', () => {
    expect(source).not.toMatch(/watch\(archiveIncludeSensitive/)
    expect(source).not.toContain('SENSITIVE_ARCHIVE_RECORD_KEYS')
    expect(source).toContain('包含身份证号、家庭住址、家长联系方式')
  })
})
