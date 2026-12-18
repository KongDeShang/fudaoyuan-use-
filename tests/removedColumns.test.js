import { describe, it, expect } from 'vitest'
import {
  BACKUP_COLLECTIONS, COLLECTION_LABELS, DATA_COLLECTIONS,
  SCHEMA_VERSION, SCHEMA_MIGRATIONS, migrateBackup, analyzeBackup
} from '../src/renderer/src/utils/backup.js'

/**
 * 撤掉的「工作素材」「学习助手」两个栏目（2026-10-06，用户要求）。
 *
 * 删一个栏目最容易只删界面：域注册撤了、视图删了，但集合还留在 store、
 * 备份清单、示例数据划分表里 —— 于是"数据统计"永远显示两个点不进去的栏目、
 * 导入旧备份还会弹"这两栏将被清空"，而用户根本找不到那两栏。
 *
 * 侧边栏那一侧（菜单里没有了、往届毕业生挪到了「就业与资料」）钉在
 * tests/sidebarGroups.test.js；这里钉的是**数据侧**：清单、迁移、导入报告。
 */

const REMOVED = ['material', 'learning']

describe('备份清单里不再有这两个集合', () => {
  it('BACKUP_COLLECTIONS / COLLECTION_LABELS / DATA_COLLECTIONS 都清干净了', () => {
    for (const key of REMOVED) {
      expect(BACKUP_COLLECTIONS, `${key} 还在导出清单里`).not.toContain(key)
      expect(COLLECTION_LABELS[key], `${key} 还留着中文名（数据统计会显示一个空栏目）`).toBeUndefined()
      expect(DATA_COLLECTIONS, `${key} 还被当成用户真数据`).not.toContain(key)
    }
  })

  it('中文名表里没有指向它们的孤儿标签', () => {
    expect(Object.values(COLLECTION_LABELS)).not.toContain('材料归档')
    expect(Object.values(COLLECTION_LABELS)).not.toContain('学习资料')
  })
})

describe('v2 → v3 迁移把两个集合从老库里删掉', () => {
  it('SCHEMA_VERSION 与迁移表没有脱节（升了版本就必须补函数）', () => {
    expect(SCHEMA_VERSION).toBe(10)
    expect(typeof SCHEMA_MIGRATIONS[2]).toBe('function')
    expect(typeof SCHEMA_MIGRATIONS[3]).toBe('function')
    expect(typeof SCHEMA_MIGRATIONS[4]).toBe('function')
    expect(typeof SCHEMA_MIGRATIONS[5]).toBe('function')
    expect(typeof SCHEMA_MIGRATIONS[6]).toBe('function')
    expect(typeof SCHEMA_MIGRATIONS[7]).toBe('function')
    expect(typeof SCHEMA_MIGRATIONS[8]).toBe('function')
    expect(typeof SCHEMA_MIGRATIONS[9]).toBe('function')
  })

  it('跑一遍就没了，再跑一遍结果一样（幂等是迁移的硬契约）', () => {
    const v2 = {
      schemaVersion: 2,
      students: [{ id: 's1' }],
      material: [{ id: 'm1' }],
      learning: [{ id: 'l1' }]
    }
    const once = migrateBackup(v2)
    // v2 的文件只差最后一步；迁移是"从它自己的版本往上爬"，不是每次从头跑一遍
    expect(once.steps).toEqual(['v2→v3', 'v3→v4', 'v4→v5', 'v5→v6', 'v6→v7', 'v7→v8', 'v8→v9', 'v9→v10'])
    expect(once.data.schemaVersion).toBe(SCHEMA_VERSION)
    for (const key of REMOVED) expect(once.data[key], `${key} 没被删掉`).toBeUndefined()
    expect(once.data.students).toEqual([{ id: 's1' }])   // 别人的数据一个字节不动

    const twice = migrateBackup(once.data)
    expect(twice.steps).toEqual([])
    expect(twice.data).toEqual(once.data)
  })

  it('迁移只删键，不给别的键改名或补空数组（不替用户填数据）', () => {
    const out = SCHEMA_MIGRATIONS[2]({ students: [], material: [], learning: [] })
    expect(Object.keys(out).sort()).toEqual(['students'])
    expect(out.material).toBeUndefined()
  })
})

describe('导入旧备份时这两栏不会出现在报告里', () => {
  it('v2 备份带 material/learning，报告既不统计也不点名', () => {
    const info = analyzeBackup({
      schemaVersion: 2,
      students: [{ id: 's1' }],
      material: [{ id: 'm1' }],
      learning: [{ id: 'l1' }]
    })
    for (const key of REMOVED) {
      expect(info.stats[key], `报告里还在数 ${key}`).toBeUndefined()
      expect(info.missing, `报告里还在说 ${key} 会被清空`).not.toContain(key)
    }
    expect(info.stats.students).toBe(1)
    expect(info.missing).not.toContain('students')
  })
})
