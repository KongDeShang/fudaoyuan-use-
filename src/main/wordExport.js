/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 工作总结 Word 导出（1.3）
 *
 * 手写最小 .docx（OOXML + ZIP）生成器，零第三方依赖：
 *   · 项目是离线单机应用，electron-builder 打包不带 docx 库，引一个
 *     html-to-docx / docx 会让安装包变大且需要处理打包透传；
 *   · 工作总结是**结构化正文**（标题 + 分节 + 条目），OOXML 手写完全够，
 *     还能保持文件极小、中文正常、Word/WPS 都能开；
 *   · ZIP 容器用 Node 内置 zlib.deflateRaw + 手写 Local/Central/EOCD，
 *     这是标准 ZIP 布局（deflate 方法 8），不依赖任何第三方 zip 库。
 *
 * 安全约束：只接收 {title, blocks:[{heading, items[]}]} 结构，
 * 所有文本经 XML 转义后进 document.xml —— 渲染层不可执行、不可注入宏。
 */

const zlib = require('zlib')

/**
 * XML 转义：用户数据（标题/正文）可能含 < > & " '。
 *
 * XML 1.0 还禁止一批**控制字符**（0x00-0x08、0x0B、0x0C、0x0E-0x1F，含 \v \f）
 * 直接出现在文档里，哪怕是转义过的实体也不行 —— 从 PDF/OCR 抽出来粘进正文的
 * 文本常带它们，Word 打开会直接报「文件已损坏」。这里先剔除（保留 \t \n \r，
 * 它们在 XML 里合法且是正常排版字符），再走实体转义。
 */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * 结构化正文 → word/document.xml 字符串。
 * 布局：Title 大标题 → Heading1 分节标题 → 正文段落（列表项加项目符号前缀文本，
 * 不用 numbering.xml —— 最小可打开是第一优先级，样式其次）。
 */
function buildDocumentXml({ title, blocks }) {
  const ps = []
  ps.push('<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>'
    + esc(title) + '</w:t></w:r></w:p>')
  for (const b of blocks || []) {
    ps.push('<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>'
      + esc(b.heading) + '</w:t></w:r></w:p>')
    for (const item of b.items || []) {
      ps.push('<w:p><w:pPr><w:ind w:left="360"/></w:pPr><w:r><w:t>'
        + esc(item) + '</w:t></w:r></w:p>')
    }
  }
  ps.push('<w:sectPr/>')
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:body>' + ps.join('') + '</w:body></w:document>'
}

const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
  + '<Default Extension="xml" ContentType="application/xml"/>'
  + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
  + '</Types>'

const RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
  + '</Relationships>'

/* ────────────────────────────── ZIP（deflate 方法 8） ────────────────────────────── */

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (c ^ 0xffffffff) >>> 0
}

function dosTime(d = new Date()) {
  const t = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
  const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return { t, dt }
}

/**
 * 把 {name, data(Buffer)} 条目打包成 ZIP（deflateRaw 压缩，UTF-8 文件名）。
 * 返回 Buffer。结构：若干 Local File Header + 数据 → Central Directory → EOCD。
 */
function buildZip(entries, now = new Date()) {
  const { t, dt } = dosTime(now)
  const locals = []
  const centrals = []
  let offset = 0

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const comp = zlib.deflateRawSync(data)
    const crc = crc32(data)
    const csize = comp.length
    const usize = data.length

    // Local File Header
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)   // signature
    lh.writeUInt16LE(20, 4)           // version needed
    lh.writeUInt16LE(0x0800, 6)       // flags: UTF-8 names
    lh.writeUInt16LE(8, 8)            // method: deflate
    lh.writeUInt16LE(t, 10)
    lh.writeUInt16LE(dt, 12)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(csize, 18)
    lh.writeUInt32LE(usize, 22)
    lh.writeUInt16LE(nameBuf.length, 26)
    lh.writeUInt16LE(0, 28)           // extra len
    locals.push(lh, nameBuf, comp)
    const localSize = 30 + nameBuf.length + comp.length

    // Central Directory
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)   // signature
    ch.writeUInt16LE(20, 4)           // version made by
    ch.writeUInt16LE(20, 6)           // version needed
    ch.writeUInt16LE(0x0800, 8)       // flags
    ch.writeUInt16LE(8, 10)           // method
    ch.writeUInt16LE(t, 12)
    ch.writeUInt16LE(dt, 14)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(csize, 20)
    ch.writeUInt32LE(usize, 24)
    ch.writeUInt16LE(nameBuf.length, 28)
    ch.writeUInt16LE(0, 30)           // extra
    ch.writeUInt16LE(0, 32)           // comment
    ch.writeUInt16LE(0, 34)           // disk start
    ch.writeUInt16LE(0, 36)           // internal attrs
    ch.writeUInt32LE(0, 38)           // external attrs
    ch.writeUInt32LE(offset, 42)      // local header offset
    centrals.push(ch, nameBuf)
    offset += localSize
  }

  const centralSize = centrals.reduce((a, c) => a + c.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)  // signature
  eocd.writeUInt16LE(0, 4)           // disk
  eocd.writeUInt16LE(0, 6)           // cd disk
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...locals, ...centrals, eocd])
}

/**
 * 生成 .docx Buffer。
 * @param {{title:string, blocks:Array<{heading:string, items:string[]}>}} doc
 * @returns {Buffer}
 */
function buildDocx(doc) {
  const documentXml = Buffer.from(buildDocumentXml(doc), 'utf8')
  const contentTypes = Buffer.from(CONTENT_TYPES, 'utf8')
  const rels = Buffer.from(RELS, 'utf8')
  return buildZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml }
  ])
}

module.exports = { buildDocx, buildDocumentXml, buildZip, crc32, esc }
