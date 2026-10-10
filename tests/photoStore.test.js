import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  getPhoto, photoBucketCount, exportPhotoBucket, importPhotoBucket, migratePhotoAssets
} from '../src/renderer/src/utils/photoStore.js'
import { buildBackupPayload, analyzeBackup, labelOf } from '../src/renderer/src/utils/backup.js'

/**
 * 照片资产：写失败不许静默丢、必须随备份走（评审 0.3）。
 *
 * 改动前有三处静默丢照片：saveAll 吞配额异常、migratePhotoAssets 先清主记录再写桶、
 * 桶完全不在备份里。这一组逐条钉住。
 */

const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='

function fakeStorage({ throwOnSet = false } = {}) {
  const data = new Map()
  return {
    _data: data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      if (throwOnSet) {
        const e = new Error('quota exceeded')
        e.name = 'QuotaExceededError'
        throw e
      }
      data.set(k, String(v))
    },
    removeItem: (k) => data.delete(k),
    clear: () => data.clear()
  }
}

beforeEach(() => { globalThis.localStorage = fakeStorage() })
afterEach(() => { delete globalThis.localStorage })

describe('migratePhotoAssets：写桶失败就不许清主记录', () => {
  it('配额满时照片仍留在主记录里，并如实报错（原先这里永久丢照片）', () => {
    globalThis.localStorage = fakeStorage({ throwOnSet: true })
    let dirty = 0
    const s = { id: 's1', photo: PHOTO }
    const r = migratePhotoAssets({ students: [s], markDirty: () => { dirty++ } })
    expect(r.ok).toBe(false)
    expect(r.moved).toBe(0)
    expect(r.error).toContain('空间不足')
    expect(s.photo).toBe(PHOTO)
    expect(dirty).toBe(0)
  })

  it('正常情况：照片进桶、主记录清空、标脏一次', () => {
    let dirty = 0
    const s = { id: 's1', photo: PHOTO }
    const r = migratePhotoAssets({ students: [s], markDirty: () => { dirty++ } })
    expect(r).toEqual({ ok: true, moved: 1, cleared: 1 })
    expect(s.photo).toBe('')
    expect(getPhoto('s1')).toBe(PHOTO)
    expect(dirty).toBe(1)
  })

  it('桶里已有该学生的照片：只清主记录，不必再写一次桶', () => {
    importPhotoBucket({ s1: 'data:old' })
    const s = { id: 's1', photo: PHOTO }
    const r = migratePhotoAssets({ students: [s], markDirty: () => {} })
    expect(r).toEqual({ ok: true, moved: 0, cleared: 1 })
    expect(s.photo).toBe('')
    // 桶里那份不动：旧值优先，避免「迁移覆盖掉已有照片」
    expect(getPhoto('s1')).toBe('data:old')
  })

  it('没有 photo 字段的记录不参与（幂等，重复启动不会反复标脏）', () => {
    let dirty = 0
    const r = migratePhotoAssets({ students: [{ id: 's1' }], markDirty: () => { dirty++ } })
    expect(r).toEqual({ ok: true, moved: 0, cleared: 0 })
    expect(dirty).toBe(0)
  })
})

describe('桶的导入导出', () => {
  it('导出的是纯数据副本（改它不影响桶）', () => {
    importPhotoBucket({ s1: PHOTO })
    const out = exportPhotoBucket()
    expect(out).toEqual({ s1: PHOTO })
    out.s2 = 'data:x'
    expect(photoBucketCount()).toBe(1)
  })

  it('导入整体替换，并报出张数', () => {
    importPhotoBucket({ old: 'data:old' })
    const r = importPhotoBucket({ s1: PHOTO, s2: 'data:2' })
    expect(r.ok).toBe(true)
    expect(r.count).toBe(2)
    expect(photoBucketCount()).toBe(2)
    expect(getPhoto('old')).toBe('')
  })

  it('空对象/非对象一律跳过 —— 旧备份不带照片，不能拿它清空本机桶', () => {
    importPhotoBucket({ s1: PHOTO })
    expect(importPhotoBucket({}).skipped).toBe(true)
    expect(importPhotoBucket(null).skipped).toBe(true)
    expect(importPhotoBucket([]).skipped).toBe(true)
    expect(photoBucketCount()).toBe(1)
  })

  it('导入时配额满 → ok:false 且带上原因（上层据此中止导入）', () => {
    globalThis.localStorage = fakeStorage({ throwOnSet: true })
    const r = importPhotoBucket({ s1: PHOTO })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('空间不足')
  })
})

describe('照片随备份走', () => {
  it('buildBackupPayload 带上照片，analyzeBackup 数得出张数', () => {
    importPhotoBucket({ s1: PHOTO, s2: 'data:2' })
    const payload = buildBackupPayload({ students: [{ id: 's1', name: '甲' }] })
    expect(payload.photos).toEqual({ s1: PHOTO, s2: 'data:2' })
    expect(analyzeBackup(payload).photoCount).toBe(2)
  })

  it('旧备份没有 photos 字段 → photoCount 为 0，不会当成缺集合报错', () => {
    const payload = buildBackupPayload({ students: [{ id: 's1' }] })
    delete payload.photos
    const info = analyzeBackup(payload)
    expect(info.photoCount).toBe(0)
    expect(info.missing).not.toContain('photos')
  })

  it('photos 有中文名，导入报告才说得清是哪一栏', () => {
    expect(labelOf('photos')).toBe('学生照片')
  })
})
