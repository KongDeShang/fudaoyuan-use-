import { describe, it, expect } from 'vitest'
import { BACKUP_COLLECTIONS, COLLECTION_LABELS, SCHEMA_MIGRATIONS } from '../src/renderer/src/utils/backup.js'
import { buildMaterialRecord } from '../src/renderer/src/utils/materialImport.js'

describe('上传材料原样导入接线', () => {
  it('材料快照列入完整备份，并只补自己的空集合', () => {
    expect(BACKUP_COLLECTIONS).toContain('materials')
    expect(COLLECTION_LABELS.materials).toBe('上传材料')
  })

  it('旧备份升级时只补空材料集合，不补任何模板或字段', () => {
    const old = { schemaVersion: 9, students: [{ id: 's1' }] }
    const migrated = SCHEMA_MIGRATIONS[9](old)
    expect(migrated.materials).toEqual([])
    expect(migrated.students).toEqual(old.students)
    expect(Object.keys(migrated).sort()).toEqual(['materials', 'schemaVersion', 'students'])
  })

  it('材料快照把原字段与值都放在 content 下，外层不复制或改写字段名', () => {
    const record = buildMaterialRecord({
      fileName: '名单.xlsx',
      fileType: 'xlsx',
      sheetName: '名单',
      view: {
        columns: ['学号', '形象成绩'],
        rows: [{ line: 2, values: ['2024001', 95] }],
        preambleRows: [],
        blankRows: 0,
        headerLine: 1
      }
    })
    expect(record.content.columns).toEqual(['学号', '形象成绩'])
    expect(record.content.rows[0].values).toEqual(['2024001', 95])
    expect(record).not.toHaveProperty('studentNo')
    expect(record).not.toHaveProperty('score')
    expect(record.content).not.toHaveProperty('id')
  })
})
