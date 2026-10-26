import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  getPhoto, photoBucketCount, exportPhotoBucket, importPhotoBucket, migratePhotoAssets,
  storePhoto, stripStudentsForPersistence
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

  it('桶里已有同一张：只清主记录，不重复写桶', () => {
    importPhotoBucket({ s1: PHOTO })
    const s = { id: 's1', photo: PHOTO }
    const r = migratePhotoAssets({ students: [s], markDirty: () => {} })
    expect(r).toEqual({ ok: true, moved: 0, cleared: 1 })
    expect(s.photo).toBe('')
    expect(getPhoto('s1')).toBe(PHOTO)
  })

  it('编辑后换了新照片：新图覆盖旧桶，不能被重启迁移丢掉', () => {
    importPhotoBucket({ s1: 'data:old' })
    const s = { id: 's1', photo: PHOTO }
    const r = migratePhotoAssets({ students: [s], markDirty: () => {} })
    expect(r).toEqual({ ok: true, moved: 1, cleared: 1 })
    expect(s.photo).toBe('')
    expect(getPhoto('s1')).toBe(PHOTO)
  })

  it('没有 photo 字段的记录不参与（幂等，重复启动不会反复标脏）', () => {
    let dirty = 0
    const r = migratePhotoAssets({ students: [{ id: 's1' }], markDirty: () => { dirty++ } })
    expect(r).toEqual({ ok: true, moved: 0, cleared: 0 })
    expect(dirty).toBe(0)
  })
})

describe('storePhoto / stripStudentsForPersistence：照片落盘防回写（P4-1）', () => {
  it('storePhoto 幂等：同一张不重复写桶，返回 stored:false', () => {
    const storage = fakeStorage()
    let writes = 0
    const realSet = storage.setItem
    storage.setItem = (k, v) => { writes++; realSet(k, v) }
    globalThis.localStorage = storage

    expect(storePhoto('s1', PHOTO)).toEqual({ ok: true, stored: true })
    expect(storePhoto('s1', PHOTO)).toEqual({ ok: true, stored: false })
    expect(writes).toBe(1)
    expect(getPhoto('s1')).toBe(PHOTO)
  })

  it('storePhoto 写不进桶时返回 ok:false，且不吞异常', () => {
    globalThis.localStorage = fakeStorage({ throwOnSet: true })
    const r = storePhoto('s1', PHOTO)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('空间不足')
    expect(getPhoto('s1')).toBe('')
  })

  it('strip 把内联照片搬进桶、清空 photo 字段，且不改原数组', () => {
    const students = [
      { id: 's1', photo: PHOTO, name: '甲' },
      { id: 's2', name: '乙' }   // 没有照片的记录原样保留
    ]
    const out = stripStudentsForPersistence(students)
    expect(out[0].photo).toBe('')
    expect(out[1].name).toBe('乙')
    expect(getPhoto('s1')).toBe(PHOTO)
    expect(students[0].photo).toBe(PHOTO)   // 不就地改 reactive 数组
  })

  it('strip 任一张写不进桶时整体原样返回，不丢照片', () => {
    importPhotoBucket({ s1: 'data:old' })
    const students = [{ id: 's1', photo: PHOTO }]
    globalThis.localStorage.setItem = () => {
      const e = new Error('quota exceeded')
      e.name = 'QuotaExceededError'
      throw e
    }
    const out = stripStudentsForPersistence(students)
    expect(out).toBe(students)
    expect(students[0].photo).toBe(PHOTO)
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

describe('桶的内存缓存（评审 2.2）：学生列表逐卡读照片不能再全量解析', () => {
  it('反复 getPhoto 只读一次 localStorage', () => {
    const storage = fakeStorage()
    let reads = 0
    const realGet = storage.getItem
    storage.getItem = (k) => { reads++; return realGet(k) }
    globalThis.localStorage = storage
    importPhotoBucket({ s1: PHOTO, s2: 'data:2' })
    reads = 0   // 清掉导入那一次的读
    for (let i = 0; i < 100; i++) getPhoto('s1')
    expect(reads).toBe(0)   // 已经在缓存里了
  })

  it('写入之后缓存跟着更新（write-through，不会读到旧值）', () => {
    const r1 = importPhotoBucket({ s1: 'data:old' })
    expect(r1.ok).toBe(true)
    expect(getPhoto('s1')).toBe('data:old')
    importPhotoBucket({ s1: 'data:new' })
    expect(getPhoto('s1')).toBe('data:new')
  })

  it('写失败时缓存保持最后一次落盘的样子（不能假装写进去了）', () => {
    importPhotoBucket({ s1: 'data:kept' })
    // 注意要在**同一个** storage 对象上让写入失败：换一个对象等于换了一份磁盘，
    // 那时缓存本来就该作废（下一条用例测的正是这件事）。
    globalThis.localStorage.setItem = () => {
      const e = new Error('quota exceeded')
      e.name = 'QuotaExceededError'
      throw e
    }
    const r = importPhotoBucket({ s2: 'data:lost' })
    expect(r.ok).toBe(false)
    expect(getPhoto('s1')).toBe('data:kept')
    expect(getPhoto('s2')).toBe('')
  })

it('node 环境（**根本没有 localStorage**）不抛 —— buildBackupPayload 会走到这里', () => {
    // 这条钉的是一个真发生过的回归：缓存那句判断写在 try 之外，直接引用未声明的
    // localStorage 会抛 ReferenceError，于是整个「导出备份」在 node 下全红。
    delete globalThis.localStorage
    expect(exportPhotoBucket()).toEqual({})
    expect(photoBucketCount()).toBe(0)
    expect(getPhoto('s1')).toBe('')
  })

  it('换了 storage 对象缓存自动作废（否则测试之间会串味，页面重载也会读到旧桶）', () => {
    importPhotoBucket({ s1: PHOTO })
    expect(photoBucketCount()).toBe(1)
    globalThis.localStorage = fakeStorage()   // 全新的空桶
    expect(photoBucketCount()).toBe(0)
  })

})
