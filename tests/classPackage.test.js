import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  buildClassPackageEntries,
  validateClassPackageEntries,
  validateManifest,
  SCHEMA_VERSION
} from '../src/main/cadre/classPackage.js'

function manifest(overrides = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    packageId: 'pkg-class-a',
    classId: 'class-a',
    sourceDevice: 'device-a',
    exportedBy: '张三',
    exportedAt: '2026-10-25T00:00:00.000Z',
    timeRange: { from: '2026-09-01', to: '2026-10-25' },
    moduleList: ['students', 'talks'],
    recordCounts: { students: 2, talks: 1 },
    attachments: [],
    ...overrides
  }
}

function modules() {
  return {
    students: [{ id: 's1', name: '张三' }, { id: 's2', name: '李四' }],
    talks: [{ id: 't1', studentId: 's1', content: '谈话' }]
  }
}

describe('D3 · .ewclass 包定义与校验', () => {
  it('评议批次（reviewRounds）在白名单内，可随包交接', () => {
    const m = manifest({
      moduleList: ['reviewRounds'],
      recordCounts: { reviewRounds: 1 }
    })
    const r = validateManifest(m)
    expect(r.ok).toBe(true)
  })

  it('记录级勾选（recordIds）合法可过，未知模块 / 非字符串 id 拒绝', () => {
    const ok = validateManifest(manifest({
      moduleList: ['students', 'talks'],
      recordCounts: { students: 2, talks: 1 },
      recordIds: { students: ['s1', 's2'], talks: ['t1'] }
    }))
    expect(ok.ok).toBe(true)

    expect(validateManifest(manifest({
      recordIds: { scores: ['sc1'] }
    }))).toMatchObject({ ok: false, reason: expect.stringContaining('未声明模块') })

    expect(validateManifest(manifest({
      recordIds: { students: [123] }
    }))).toMatchObject({ ok: false, reason: expect.stringContaining('recordIds 不合法') })
  })

  it('交接方向：up/down 合法，其他值拒绝', () => {
    expect(validateManifest(manifest({ direction: 'down' })).ok).toBe(true)
    expect(validateManifest(manifest({ direction: 'up' })).ok).toBe(true)
    expect(validateManifest(manifest({ direction: 'sideways' })).ok).toBe(false)
  })

  it('合法包可往返：哈希清单覆盖 manifest 与每个数据模块', () => {
    const built = buildClassPackageEntries({ manifest: manifest(), modules: modules() })
    expect(built.ok).toBe(true)
    expect(built.entries.map(entry => entry.name)).toEqual([
      'manifest.json',
      'data/students.json',
      'data/talks.json',
      'SHA256SUMS'
    ])

    const checked = validateClassPackageEntries(built.entries)
    expect(checked.ok).toBe(true)
    expect(checked.manifest.packageId).toBe('pkg-class-a')
  })

  it('X-1：附件字节随包往返，哈希与大小可核对', () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 0xff, 0x00])
    const sha = createHash('sha256').update(bytes).digest('hex')
    const m = manifest({
      attachments: [{
        name: '证书.png', sha256: sha, size: bytes.length,
        ownerType: 'honor', ownerId: 'h1', category: 'cert', sensitive: false
      }]
    })
    const built = buildClassPackageEntries({
      manifest: m,
      modules: modules(),
      attachments: { [sha]: { name: '证书.png', data: bytes } }
    })
    expect(built.ok).toBe(true)
    expect(built.entries.map(entry => entry.name)).toContain(`attachments/${sha}`)

    const checked = validateClassPackageEntries(built.entries)
    expect(checked.ok).toBe(true)
    expect(checked.manifest.attachments[0]).toMatchObject({ sha256: sha, size: bytes.length })
  })

  it('X-1：附件声明了但没有字节/哈希不符/大小不符都拒绝', () => {
    const bytes = Buffer.from('hello attachment')
    const sha = createHash('sha256').update(bytes).digest('hex')
    const m = manifest({
      attachments: [{ name: 'a.png', sha256: sha, size: bytes.length, ownerType: 'honor', ownerId: 'h1' }]
    })
    expect(buildClassPackageEntries({ manifest: m, modules: modules(), attachments: {} })).toMatchObject({
      ok: false, reason: expect.stringContaining('没有对应字节')
    })
    const bad = Buffer.from('tampered!')
    expect(buildClassPackageEntries({
      manifest: m, modules: modules(), attachments: { [sha]: { name: 'a.png', data: bad } }
    })).toMatchObject({ ok: false, reason: expect.stringContaining('哈希与内容不符') })
    const wrongSize = m.attachments[0].size + 10
    expect(buildClassPackageEntries({
      manifest: manifest({ attachments: [{ ...m.attachments[0], size: wrongSize }] }),
      modules: modules(), attachments: { [sha]: { data: bytes } }
    })).toMatchObject({ ok: false, reason: expect.stringContaining('大小与声明不符') })
  })

  it('X-1：附件清单缺归属/缺哈希/重复哈希在 manifest 校验层拒绝', () => {
    expect(validateManifest(manifest({
      attachments: [{ name: 'a.png', sha256: 'a'.repeat(64), size: 3, ownerType: '', ownerId: 'h1' }]
    }))).toMatchObject({ ok: false, reason: expect.stringContaining('归属类型') })
    expect(validateManifest(manifest({
      attachments: [{ name: 'a.png', sha256: 'bad', size: 3, ownerType: 'honor', ownerId: 'h1' }]
    }))).toMatchObject({ ok: false, reason: expect.stringContaining('sha256') })
    const sha = 'a'.repeat(64)
    expect(validateManifest(manifest({
      attachments: [
        { name: 'a.png', sha256: sha, size: 3, ownerType: 'honor', ownerId: 'h1' },
        { name: 'b.png', sha256: sha, size: 3, ownerType: 'honor', ownerId: 'h2' }
      ]
    }))).toMatchObject({ ok: false, reason: expect.stringContaining('重复哈希') })
  })

  it('版本不兼容时明确拒绝', () => {
    const built = buildClassPackageEntries({
      manifest: manifest({ schemaVersion: 99 }),
      modules: modules()
    })
    expect(built).toMatchObject({ ok: false, reason: expect.stringContaining('不支持') })
    expect(validateManifest(manifest({ schemaVersion: 99 }))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('99')
    })
  })

  it('数据被篡改后哈希校验失败，不让进入业务层', () => {
    const built = buildClassPackageEntries({ manifest: manifest(), modules: modules() })
    const tampered = built.entries.map(entry =>
      entry.name === 'data/students.json'
        ? { ...entry, data: Buffer.from(entry.data.toString('utf8').replace('张三', '王五'), 'utf8') }
        : entry
    )
    expect(validateClassPackageEntries(tampered)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('哈希不符')
    })
  })

  it('路径穿越与绝对路径直接拒绝', () => {
    const good = buildClassPackageEntries({ manifest: manifest(), modules: modules() })
    const bad = good.entries.map(entry => ({
      ...entry,
      name: entry.name === 'manifest.json' ? '../manifest.json' : entry.name
    }))
    expect(validateClassPackageEntries(bad)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('非法路径')
    })

    const absolute = good.entries.map(entry => ({
      ...entry,
      name: entry.name === 'manifest.json' ? '/manifest.json' : entry.name
    }))
    expect(validateClassPackageEntries(absolute).ok).toBe(false)
  })

  it('不携带授权、密钥或模型文件', () => {
    const withLicense = validateClassPackageEntries([
      { name: 'data/license.json', data: Buffer.from('{}') },
      { name: 'data/model.bin', data: Buffer.from([1, 2, 3]) }
    ])
    expect(withLicense).toMatchObject({
      ok: false,
      reason: expect.stringContaining('禁止携带')
    })
    expect(validateManifest(manifest({ attachments: [{ name: 'model.gguf' }] })).ok).toBe(false)
  })

  it('manifest 声明与包内数据不一致时拒绝', () => {
    const built = buildClassPackageEntries({
      manifest: manifest({ moduleList: ['students', 'talks', 'scores'] }),
      modules: { ...modules(), scores: [{ id: 'sc1' }] }
    })
    const removed = built.entries.filter(entry => entry.name !== 'data/scores.json')
    expect(validateClassPackageEntries(removed)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('清单不一致')
    })
  })
})
