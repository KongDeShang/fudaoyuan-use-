import { describe, it, expect } from 'vitest'
import zlib from 'zlib'
import { buildDocx, buildDocumentXml, esc } from '../src/main/wordExport.js'
// 2.3.4 G8：ZIP/CRC32 收敛到 zip.js 唯一实现（wordExport 里那份已删）
import { crc32 } from '../src/main/zip.js'

/** 从 docx buffer 里解出指定条目的原始内容（非压缩数据） */
function unzipEntry(buf, wantName) {
  // 扫 Local File Header，方法 8 的条目 deflateRaw 解
  let off = 0
  while (off + 30 <= buf.length) {
    const sig = buf.readUInt32LE(off)
    if (sig !== 0x04034b50) break
    const method = buf.readUInt16LE(off + 8)
    const csize = buf.readUInt32LE(off + 18)
    const usize = buf.readUInt32LE(off + 22)
    const nameLen = buf.readUInt16LE(off + 26)
    const extraLen = buf.readUInt16LE(off + 28)
    const name = buf.slice(off + 30, off + 30 + nameLen).toString('utf8')
    const dataStart = off + 30 + nameLen + extraLen
    if (name === wantName) {
      const comp = buf.slice(dataStart, dataStart + csize)
      if (method === 8) return zlib.inflateRawSync(comp).toString('utf8')
      return buf.slice(dataStart, dataStart + usize).toString('utf8')
    }
    off = dataStart + csize
  }
  return null
}

describe('wordExport · OOXML 结构', () => {
  const doc = {
    title: '2026 年 3 月辅导员工作总结',
    blocks: [
      { heading: '一、考勤情况', items: ['考勤异常共 3 人次，其中请假 1、缺勤 1、迟到 1'] },
      { heading: '二、谈心谈话', items: ['暂无谈心谈话记录'] }
    ]
  }

  it('document.xml 含标题/分节/正文，中文正常', () => {
    const xml = buildDocumentXml(doc)
    expect(xml).toContain('<w:pStyle w:val="Title"/>')
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>')
    expect(xml).toContain('2026 年 3 月辅导员工作总结')
    expect(xml).toContain('一、考勤情况')
    expect(xml).toContain('考勤异常共 3 人次')
    expect(xml).toContain('暂无谈心谈话记录')
  })

  it('XML 转义：标题/正文里的 < > & 不会破坏结构', () => {
    const xml = buildDocumentXml({
      title: '总结 <月度> & 说明',
      blocks: [{ heading: 'A & B', items: ['比率 > 60% 且 < 90%'] }]
    })
    expect(xml).not.toContain('<月度>')
    expect(xml).toContain('总结 &lt;月度&gt; &amp; 说明')
    expect(xml).toContain('比率 &gt; 60% 且 &lt; 90%')
  })

  it('crc32 校验值正确', () => {
    // "123456789" 的标准 CRC32 是 0xCBF43926
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926)
  })

  it('buildDocx 产物是合法 ZIP：可解出三个条目且内容正确', () => {
    const buf = buildDocx(doc)
    // PK 头
    expect(buf.readUInt32LE(0)).toBe(0x04034b50)
    const ct = unzipEntry(buf, '[Content_Types].xml')
    const rels = unzipEntry(buf, '_rels/.rels')
    const xml = unzipEntry(buf, 'word/document.xml')
    expect(ct).toContain('wordprocessingml.document.main+xml')
    expect(rels).toContain('word/document.xml')
    expect(xml).toContain('辅导员工作总结')
    expect(xml).toContain('考勤异常共 3 人次')
  })

  it('空块也能生成合法 docx', () => {
    const buf = buildDocx({ title: '空总结', blocks: [] })
    const xml = unzipEntry(buf, 'word/document.xml')
    expect(xml).toContain('空总结')
    expect(xml).toContain('<w:sectPr/>')
  })

  it('esc 对空值安全', () => {
    expect(esc(null)).toBe('')
    expect(esc(undefined)).toBe('')
  })
})
