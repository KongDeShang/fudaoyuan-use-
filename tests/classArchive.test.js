import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { makeZip, readZip } from '../src/main/zip.js'
import {
  buildClassArchive,
  collectArchivePhotos,
  parsePhotoDataUrl,
  STANDARD_COLUMNS,
  SENSITIVE_COLUMNS
} from '../src/renderer/src/utils/classArchive.js'
import {
  ARCHIVE_RECORD_OPTIONS,
  DEFAULT_ARCHIVE_RECORD_KEYS
} from '../src/renderer/src/utils/classArchiveSheets.js'

const PHOTO = `data:image/png;base64,${Buffer.from('PNG-DATA').toString('base64')}`
const BAD_PHOTO = 'data:image/png;base64,%%%%'

function zipPayload(result) {
  return makeZip(result.entries.map(e => ({
    name: e.name,
    data: typeof e.data === 'string' ? Buffer.from(e.data, 'utf8') : Buffer.from(e.data)
  })))
}

function storeFixture(overrides = {}) {
  return {
    settings: {
      semesterLabel: '2025-2026学年第一学期',
      userName: '孔老师',
      classInfo: { '计算机1班': { headTeacher: '张老师' } },
      ...(overrides.settings || {})
    },
    students: [
      {
        id: 's1', studentNo: '001234567890', name: '张三', gender: '男', class: '计算机1班',
        major: '计算机科学与技术', grade: '2025', politicalStatus: '共青团员', nation: '汉族',
        birthday: '2006-01-01', phone: '13800138000', email: 'a@example.com',
        dormBuilding: '1号楼', dormRoom: '201', status: '在读', notes: '班长',
        idCard: '130102200601010011', homeAddr: '河北省石家庄市'
      },
      {
        id: 's2', studentNo: '001234567891', name: '李四', gender: '女', class: '计算机1班',
        status: '在读'
      },
      {
        id: 's3', studentNo: '001234567892', name: '王五', gender: '男', class: '计算机1班',
        status: '在读'
      }
    ],
    focus: [{ studentId: 's2', studentName: '李四' }],
    psych: [],
    ...overrides
  }
}

describe('班级花名册档案包', () => {
  it('花名册、照片、统计和说明能组成一个可解压 ZIP', async () => {
    const store = storeFixture()
    const photos = { s1: PHOTO, s2: BAD_PHOTO, s3: '' }
    const result = await buildClassArchive({
      store,
      className: '计算机1班',
      appVersion: '2.10.0',
      now: new Date(2026, 9, 20, 10, 30),
      getPhoto: s => photos[s.id] || ''
    })
    expect(result.ok).toBe(true)
    expect(result.fileName).toBe('班级花名册-计算机1班-2026-10-20.zip')

    const files = readZip(zipPayload(result))
    const roster = files.find(f => f.name === '花名册.xlsx')
    const manifest = files.find(f => f.name === '说明.txt')
    const photo = files.find(f => f.name.startsWith('照片/'))
    expect(roster).toBeTruthy()
    expect(manifest.data.toString('utf8')).toContain('计算机1班')
    expect(manifest.data.toString('utf8')).toContain('无照片（未导出）：王五')
    expect(manifest.data.toString('utf8')).toContain('坏照片（未导出）：李四')
    expect(photo.name).toBe('照片/001234567890-张三.png')
    expect(result.entries.map(e => e.name)).toContain('记录/成绩记录.xlsx')
    expect(result.entries.map(e => e.name)).toContain('记录/心理关怀.xlsx')

    const wb = XLSX.read(roster.data, { type: 'buffer' })
    expect(wb.SheetNames).toContain('花名册')
    expect(wb.SheetNames).toContain('班级统计')
    const ws = wb.Sheets['花名册']
    expect(ws.A2.t).toBe('s')
    expect(ws.A2.v).toBe('001234567890')
    expect(ws.A2.v).not.toContain('E+')
    const headers = XLSX.utils.sheet_to_json(ws, { header: 1 })[0]
    expect(headers).toContain('重点关注')
    expect(headers).toContain('照片')
    expect(headers).not.toContain('身份证号')
  })

  it('敏感字段只有明确勾选才进入花名册', async () => {
    const result = await buildClassArchive({
      store: storeFixture(),
      className: '计算机1班',
      includeSensitive: true,
      appVersion: '2.10.0',
      getPhoto: () => ''
    })
    const roster = readZip(zipPayload(result)).find(f => f.name === '花名册.xlsx')
    const wb = XLSX.read(roster.data, { type: 'buffer' })
    const headers = XLSX.utils.sheet_to_json(wb.Sheets['花名册'], { header: 1 })[0]
    expect(headers).toContain('身份证号')
    expect(headers).toContain('家庭住址')
    expect(SENSITIVE_COLUMNS.length).toBeGreaterThan(0)
    expect(STANDARD_COLUMNS.length).toBeGreaterThan(10)
  })

  it('花名册按学号自然序升序（缺失学号垫底）', async () => {
    const store = storeFixture({
      students: [
        { id: 's2', studentNo: '2024002', name: '李四', class: '计算机1班', status: '在读' },
        { id: 's10', studentNo: '2024010', name: '赵六', class: '计算机1班', status: '在读' },
        { id: 's1', studentNo: '2024001', name: '张三', class: '计算机1班', status: '在读' },
        { id: 's0', studentNo: '', name: '周八', class: '计算机1班', status: '在读' }
      ]
    })
    const result = await buildClassArchive({
      store,
      className: '计算机1班',
      appVersion: '2.10.0',
      getPhoto: () => ''
    })
    const roster = readZip(zipPayload(result)).find(f => f.name === '花名册.xlsx')
    const wb = XLSX.read(roster.data, { type: 'buffer' })
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['花名册'], { header: 1 })
    expect(rows.slice(1).map(r => r[0])).toEqual(['2024001', '2024002', '2024010', ''])
  })

  it('记录集合按勾选进入档案包，说明文件如实列清单', async () => {
    const store = storeFixture({
      scores: [{ id: 's', studentId: 's1', studentName: '张三', subject: '高数', score: 90 }],
      psych: [{ id: 'p', studentId: 's1', studentName: '张三', date: '2026-10-01', riskLevel: '低危' }]
    })
    const result = await buildClassArchive({
      store,
      className: '计算机1班',
      includeSensitive: true,
      recordKeys: [...DEFAULT_ARCHIVE_RECORD_KEYS, ...ARCHIVE_RECORD_OPTIONS.map(o => o.key)],
      getPhoto: () => ''
    })
    const files = readZip(zipPayload(result))
    const names = files.map(f => f.name)
    expect(names).toContain('记录/成绩记录.xlsx')
    expect(names).toContain('记录/心理关怀.xlsx')
    const manifest = files.find(f => f.name === '说明.txt').data.toString('utf8')
    expect(manifest).toContain('成绩记录')
    expect(manifest).toContain('心理关怀')
    expect(result.summary.records.scores).toMatchObject({ rows: 1 })
  })

  it('演示模式打码且不导出照片', async () => {
    const store = storeFixture({ settings: { demoMode: true } })
    const result = await buildClassArchive({
      store,
      className: '计算机1班',
      appVersion: '2.10.0',
      getPhoto: () => PHOTO
    })
    expect(result.entries.some(e => e.name.startsWith('照片/'))).toBe(false)
    const manifest = readZip(zipPayload(result)).find(f => f.name === '说明.txt')
    expect(manifest.data.toString('utf8')).toContain('演示模式')
    const roster = readZip(zipPayload(result)).find(f => f.name === '花名册.xlsx')
    const wb = XLSX.read(roster.data, { type: 'buffer' })
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['花名册'], { header: 1 })
    expect(rows[1][1]).not.toBe('张三')
  })

  it('空班级拒绝生成；同名照片文件名自动加后缀', async () => {
    const empty = await buildClassArchive({ store: storeFixture(), className: '不存在班' })
    expect(empty).toEqual({ ok: false, error: '该班暂无学生' })

    const store = storeFixture({
      students: [
        { id: 'a', name: '同名', class: '计算机1班', status: '在读' },
        { id: 'b', name: '同名', class: '计算机1班', status: '在读' }
      ]
    })
    const result = await buildClassArchive({
      store,
      className: '计算机1班',
      getPhoto: () => PHOTO
    })
    const names = result.entries.filter(e => e.name.startsWith('照片/')).map(e => e.name)
    expect(names).toEqual(['照片/student-a-同名.png', '照片/student-b-同名.png'])
  })

  it('照片解码失败时跳过，不中断整个包', () => {
    const out = collectArchivePhotos([
      { id: 'a', name: '张三', studentNo: '1', class: '计算机1班' },
      { id: 'b', name: '李四', studentNo: '2', class: '计算机1班' }
    ], {
      getPhoto: s => (s.id === 'a' ? PHOTO : 'data:text/plain;base64,QQ==')
    })
    expect(out.entries).toHaveLength(1)
    expect(out.statusById.get('a')).toBe('有')
    expect(out.statusById.get('b')).toBe('坏照片')
  })

  it('data URL 解析支持 jpeg/png/webp/svg，拒绝非图片', () => {
    expect(parsePhotoDataUrl(PHOTO)).toMatchObject({ ok: true, ext: 'png' })
    expect(parsePhotoDataUrl('data:image/jpeg;base64,QQ==').ext).toBe('jpg')
    expect(parsePhotoDataUrl('data:image/svg+xml;base64,PHN2Zy8+').ext).toBe('svg')
    expect(parsePhotoDataUrl('data:text/plain;base64,QQ==').ok).toBe(false)
    expect(parsePhotoDataUrl('').ok).toBe(false)
  })
})
