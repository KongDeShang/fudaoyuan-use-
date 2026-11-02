/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 最小 ZIP 写入器（批次四 · 4C）。
 *
 * ── 为什么自己写，不引 jszip ─────────────────────────────────────
 * 计划里写的是 JSZip。落地时改成了这个 120 行的实现，三条理由：
 *   · **这是主进程的运行时依赖**。打包进安装包、跟着用户走，而它要干的活只有
 *     "把几个内存里的字符串塞进一个压缩包"，ZIP 的 store/deflate 两种方式是
 *     三十年没变过的公开格式，不是需要库来兜底的复杂地带。
 *   · 这个项目反复踩过"依赖的行为与承诺不一致"（模型下载、CA、镜像），
 *     一个能逐字节验的确定性输出，比一个要读文档才知道会不会带时间戳的库好验。
 *   · 无依赖 = 单测里能直接解回来对着断言（见 tests/zip.test.js 的往返用例）。
 *
 * ── 只做需要的那部分 ─────────────────────────────────────────────
 * 支持：store(0) 与 deflate(8) 两种方式、UTF-8 文件名（通用位标记 11）、
 * 单卷、无加密、无 zip64（条目数与总大小都在 32 位范围内，诊断包远够）。
 * **不**支持：目录条目之外的 zip64、加密、多卷 —— 需要时再说，不预先写一堆
 * 没有调用方的分支。
 */
const zlib = require('zlib')
const fs = require('fs')

const SIG_LOCAL = 0x04034b50
const SIG_CENTRAL = 0x02014b50
const SIG_EOCD = 0x06054b50

/** UTF-8 文件名标记：没有这一位，解压出来是乱码（而中文文件名一定会用到） */
const FLAG_UTF8 = 0x0800

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c
  }
  return table
})()

/** @param {any} buf */
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/**
 * 日期 → DOS 时间/日期两个 16 位字段。
 *
 * 注意 DOS 时间**从 1980 年起算**，且秒只有 2 秒精度。传入 1980 之前的日期时
 * 钳到 1980 —— 不钳会得到一个负数被写进无符号字段，解压出来是 2107 年。
 */
/** @param {any} date */
function dosDateTime(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date()
  const year = Math.max(1980, d.getFullYear())
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
  const day = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return { time: time & 0xffff, date: day & 0xffff, year }
}

/**
 * 一个条目的压缩方式与 body。压不小就按 store 存：小的 JSON 文本常常"压完更大"
 * （deflate 头尾的开销盖过收益），存原样至少不会让包比内容还大。
 * @param {Buffer} raw
 * @param {number} level
 * @returns {{method:number, body:Buffer}}
 */
function compressEntry(raw, level) {
  // TS 7 + @types/node 24 下 `deflateRawSync` 给的是 `Buffer<ArrayBufferLike>`，
  // 而 raw 是 `NonSharedBuffer`（`Buffer<ArrayBuffer>`）—— 下面 `body = raw` 因此不匹配。
  // 运行时都是普通 Buffer，标注一下类型，不改行为（与 crypto 的 iv、LlmSession 同类）。
  const deflated = /** @type {any} */ (zlib.deflateRawSync(raw, { level }))
  if (deflated.length >= raw.length) return { method: 0, body: raw }
  return { method: 8, body: deflated }
}

/** 本地文件头（30 字节，不含文件名）。 */
/** @param {{nameBuf:Buffer, method:number, crc:number, body:Buffer, raw:Buffer, dt:any}} o */
function buildLocalHeader({ nameBuf, method, crc, body, raw, dt }) {
  const local = Buffer.alloc(30)
  local.writeUInt32LE(SIG_LOCAL, 0)
  local.writeUInt16LE(20, 4)            // 需要的版本
  local.writeUInt16LE(FLAG_UTF8, 6)
  local.writeUInt16LE(method, 8)
  local.writeUInt16LE(dt.time, 10)
  local.writeUInt16LE(dt.date, 12)
  local.writeUInt32LE(crc, 14)
  local.writeUInt32LE(body.length, 18)
  local.writeUInt32LE(raw.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  local.writeUInt16LE(0, 28)            // 扩展字段长度
  return local
}

/** 中央目录条目（46 字节，不含文件名）。 */
/** @param {{nameBuf:Buffer, method:number, crc:number, body:Buffer, raw:Buffer, dt:any, offset:number}} o */
function buildCentralHeader({ nameBuf, method, crc, body, raw, dt, offset }) {
  const central = Buffer.alloc(46)
  central.writeUInt32LE(SIG_CENTRAL, 0)
  central.writeUInt16LE(20, 4)          // 制作版本
  central.writeUInt16LE(20, 6)          // 需要的版本
  central.writeUInt16LE(FLAG_UTF8, 8)
  central.writeUInt16LE(method, 10)
  central.writeUInt16LE(dt.time, 12)
  central.writeUInt16LE(dt.date, 14)
  central.writeUInt32LE(crc, 16)
  central.writeUInt32LE(body.length, 20)
  central.writeUInt32LE(raw.length, 24)
  central.writeUInt16LE(nameBuf.length, 28)
  central.writeUInt16LE(0, 30)          // 扩展字段
  central.writeUInt16LE(0, 32)          // 注释
  central.writeUInt16LE(0, 34)          // 起始磁盘号
  central.writeUInt16LE(0, 36)          // 内部属性
  central.writeUInt32LE(0, 38)          // 外部属性
  central.writeUInt32LE(offset, 42)     // 本地头偏移
  return central
}

/**
 * EOCD（22 字节）。
 * @param {number} count
 * @param {number} centralSize
 * @param {number} centralOffset
 */
function buildEocd(count, centralSize, centralOffset) {
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(SIG_EOCD, 0)
  eocd.writeUInt16LE(0, 4)                // 本磁盘号
  eocd.writeUInt16LE(0, 6)                // 中央目录起始磁盘号
  eocd.writeUInt16LE(count, 8)
  eocd.writeUInt16LE(count, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(centralOffset, 16)
  eocd.writeUInt16LE(0, 20)               // 注释长度
  return eocd
}

/**
 * 打一个 zip 包。
 *
 * @param {Array<{name: string, data: string|Buffer}>} entries
 * @param {{ now?: Date, level?: number }} [opts]
 * @returns {Buffer}
 */
function makeZip(entries, opts = {}) {
  const list = Array.isArray(entries) ? entries : []
  const now = opts.now instanceof Date ? opts.now : new Date()
  const dt = dosDateTime(now)
  const level = typeof opts.level === 'number' && Number.isInteger(opts.level) ? opts.level : 9

  const locals = []
  const centrals = []
  let offset = 0

  for (const entry of list) {
    const name = String((entry && entry.name) || '')
    if (!name) continue
    const nameBuf = Buffer.from(name, 'utf8')
    const raw = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(String(entry.data == null ? '' : entry.data), 'utf8')
    const crc = crc32(raw)
    const { method, body } = compressEntry(raw, level)
    const local = buildLocalHeader({ nameBuf, method, crc, body, raw, dt })
    locals.push(local, nameBuf, body)
    const central = buildCentralHeader({ nameBuf, method, crc, body, raw, dt, offset })
    centrals.push(central, nameBuf)
    offset += local.length + nameBuf.length + body.length
  }

  const centralBuf = Buffer.concat(centrals)
  const eocd = buildEocd(centrals.length / 2, centralBuf.length, offset)
  return Buffer.concat([...locals, centralBuf, eocd])
}

/**
 * 流式打 ZIP 到文件（P4-4）。
 *
 * `entries` 可以是数组或**异步可迭代**：逐个条目写盘，内存只占当前一个条目的
 * raw + 压缩 body，而不是整包。body 仍按条目缓冲以便决定 store/deflate，因此峰值
 * 由**最大的单个条目**决定 —— 完整备份里一张照片/一份材料，而不是几百 MB 整包。
 *
 * @param {AsyncIterable<{name:string, data:string|Buffer}> | Array<{name:string, data:string|Buffer}>} entries
 * @param {string} filePath
 * @param {{ now?: Date, level?: number }} [opts]
 * @returns {Promise<{count:number, totalBytes:number, bytes:number}>}
 */
async function makeZipToFile(entries, filePath, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date()
  const dt = dosDateTime(now)
  const level = typeof opts.level === 'number' && Number.isInteger(opts.level) ? opts.level : 6
  const fh = await fs.promises.open(filePath, 'w')
  const centrals = []
  let offset = 0
  let count = 0
  let totalBytes = 0

  // FileHandle.write 可能只写一部分（POSIX），逐段写到写完为止。
  /** @param {Buffer} buf */
  const write = async (buf) => {
    let written = 0
    while (written < buf.length) {
      const { bytesWritten } = await fh.write(buf, written, buf.length - written)
      written += bytesWritten
    }
  }

  try {
    for await (const entry of entries) {
      const name = String((entry && entry.name) || '')
      if (!name) continue
      const nameBuf = Buffer.from(name, 'utf8')
      const raw = Buffer.isBuffer(entry.data)
        ? entry.data
        : Buffer.from(String(entry.data == null ? '' : entry.data), 'utf8')
      const crc = crc32(raw)
      const { method, body } = compressEntry(raw, level)
      const local = buildLocalHeader({ nameBuf, method, crc, body, raw, dt })
      await write(local)
      await write(nameBuf)
      await write(body)
      centrals.push(buildCentralHeader({ nameBuf, method, crc, body, raw, dt, offset }), nameBuf)
      offset += local.length + nameBuf.length + body.length
      totalBytes += raw.length
      count += 1
    }
    const centralBuf = Buffer.concat(centrals)
    await write(centralBuf)
    const eocd = buildEocd(count, centralBuf.length, offset)
    await write(eocd)
    await fh.close()
    return { count, totalBytes, bytes: offset + centralBuf.length + eocd.length }
  } catch (error) {
    try { await fh.close() } catch (_) {}
    throw error
  }
}

/**
 * 读回来（给单测与"导出的包到底装了什么"用）。
 *
 * 只按中央目录走一遍，返回 { name, data, method } —— 不追求做一个完整解压器，
 * 但**足够把写出去的东西原样读回来**，这正是"往返验证"需要的全部。
 */
/** @param {any} buf */
function readZip(buf) {
  /** @type {any[]} */
  const out = []
  // P0-9：解压总输出设上限（压缩炸弹护栏）。单个备份 ZIP 上限 500MB（见
  // backupArchive），这里用 2GB 作为解压器的最后一道闸——超过直接抛错。
  const MAX_TOTAL_OUTPUT = 2 * 1024 * 1024 * 1024
  let totalOutput = 0
  // 从尾部找 EOCD（注释最长 65535，但我们从来不加注释，所以最后 22 字节就是它）
  let eocdAt = -1
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === SIG_EOCD) { eocdAt = i; break }
  }
  if (eocdAt < 0) return out
  const count = buf.readUInt16LE(eocdAt + 10)
  let p = buf.readUInt32LE(eocdAt + 16)
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(p) !== SIG_CENTRAL) break
    const method = buf.readUInt16LE(p + 10)
    const compSize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const localAt = buf.readUInt32LE(p + 42)
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8')
    const localNameLen = buf.readUInt16LE(localAt + 26)
    const localExtraLen = buf.readUInt16LE(localAt + 28)
    const dataAt = localAt + 30 + localNameLen + localExtraLen
    const body = buf.slice(dataAt, dataAt + compSize)
    const data = method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body)
    totalOutput += data.length
    if (totalOutput > MAX_TOTAL_OUTPUT) {
      const err = new Error('解压总量超过 2GB 上限（疑似压缩炸弹）')
      throw err
    }
    out.push({
      name,
      method,
      compSize,
      data
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

module.exports = { makeZip, makeZipToFile, readZip, crc32, dosDateTime }
