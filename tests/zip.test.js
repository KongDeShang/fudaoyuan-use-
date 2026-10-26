import { describe, it, expect } from 'vitest'
import zlib from 'node:zlib'
import { makeZip, makeZipToFile, readZip, crc32, dosDateTime } from '../src/main/zip.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * 最小 ZIP 写入器。
 *
 * 这里**不**去调系统的 unzip：单测要能在任何机器上跑，而"装了什么解压工具"
 * 不是这个仓库能保证的事。改成用自己写的 readZip 做往返 —— 它按中央目录解析、
 * 用 zlib 解压，与任何标准解压器走的是同一份格式定义。
 */

const text = (s) => Buffer.from(s, 'utf8')

describe('crc32', () => {
  it('与已知值对得上（"123456789" 是 CRC-32 的经典测试向量）', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926)
  })

  it('空输入是 0', () => {
    expect(crc32(Buffer.alloc(0))).toBe(0)
  })
})

describe('dosDateTime', () => {
  it('1980 年之前的日期被钳到 1980（不钳会写成一个负数，解压出来是 2107 年）', () => {
    expect(dosDateTime(new Date(1970, 0, 1)).year).toBe(1980)
  })

  it('秒按 2 秒精度存 —— DOS 格式就是这样，不是取整出错', () => {
    const a = dosDateTime(new Date(2026, 9, 5, 12, 0, 0))
    const b = dosDateTime(new Date(2026, 9, 5, 12, 0, 1))
    expect(a.time).toBe(b.time)
  })

  it('坏日期不抛，退回当前时间', () => {
    expect(() => dosDateTime(new Date('不是日期'))).not.toThrow()
  })
})

describe('往返：写出去的要能原样读回来', () => {
  it('多个文件、中文文件名、内容一字不差', () => {
    const files = [
      { name: 'README.txt', data: '这是一份说明' },
      { name: '诊断报告.txt', data: '第一行\n第二行\n' },
      { name: 'operation-logs.json', data: JSON.stringify([{ a: 1 }]) }
    ]
    const buf = makeZip(files, { now: new Date(2026, 9, 5, 12, 0, 0) })
    const back = readZip(buf)
    expect(back.map(e => e.name)).toEqual(files.map(f => f.name))
    for (let i = 0; i < files.length; i += 1) {
      expect(back[i].data.toString('utf8')).toBe(files[i].data)
    }
  })

  it('UTF-8 标记位写上了 —— 没有它中文名解压出来是乱码', () => {
    const buf = makeZip([{ name: '中文.txt', data: 'x' }])
    expect(buf.readUInt16LE(6) & 0x0800).toBe(0x0800)
  })

  it('压不动的短文本退回 store(0)，不会"越压越大"', () => {
    // 三个字节的随机串：deflate 的头尾开销比正文还长
    const buf = makeZip([{ name: 'tiny.bin', data: Buffer.from([0xff, 0x00, 0x7f]) }])
    const zip = readZip(buf)
    expect(zip[0].method).toBe(0)
    expect(zip[0].data).toEqual(Buffer.from([0xff, 0x00, 0x7f]))
  })

  it('能压的走 deflate(8)，**压缩后**确实更小', () => {
    const big = '重复的内容'.repeat(500)
    const buf = makeZip([{ name: 'big.txt', data: big }])
    const zip = readZip(buf)
    expect(zip[0].method).toBe(8)
    // 比的是压缩后的大小，不是解回来的大小 —— readZip 的 data 是解压结果，
    // 拿它去比"小不小"永远相等，是一条恒真的断言。
    expect(zip[0].compSize).toBeLessThan(Buffer.byteLength(big))
    expect(zip[0].data.toString('utf8')).toBe(big)
  })

  it('中央目录里的本地头偏移是对的（偏移错 = 解压到别人的内容，且不报错）', () => {
    const buf = makeZip([
      { name: 'a.txt', data: 'A'.repeat(50) },
      { name: 'b.txt', data: 'BBB' },
      { name: 'c.txt', data: 'C'.repeat(300) }
    ])
    const back = readZip(buf)
    expect(back[1].data.toString()).toBe('BBB')
    expect(back[2].data.length).toBe(300)
  })

  it('空包也是合法 zip（只有 EOCD）', () => {
    const buf = makeZip([])
    expect(readZip(buf)).toEqual([])
    expect(buf.readUInt32LE(buf.length - 22)).toBe(0x06054b50)
  })

  it('没有名字的条目被跳过，而不是写一个空文件名进去', () => {
    const buf = makeZip([{ data: '无名的' }, { name: 'ok.txt', data: 'ok' }])
    expect(readZip(buf).map(e => e.name)).toEqual(['ok.txt'])
  })

  it('写入是确定的：同一批内容 + 同一个时刻 → 逐字节相同', () => {
    const files = [{ name: 'x.json', data: '{"a":1}' }]
    const at = new Date(2026, 9, 5, 12, 0, 0)
    expect(makeZip(files, { now: at }).equals(makeZip(files, { now: at }))).toBe(true)
  })

  it('本地头的长度字段自洽：按它切出来的那段，zlib 能原样解开', () => {
    const payload = '可压缩的内容'.repeat(200)
    const buf = makeZip([{ name: 'a.txt', data: payload }])
    expect(buf.readUInt32LE(0)).toBe(0x04034b50)
    const compSize = buf.readUInt32LE(18)
    const uncompSize = buf.readUInt32LE(22)
    const nameLen = buf.readUInt16LE(26)
    const body = buf.slice(30 + nameLen, 30 + nameLen + compSize)
    expect(zlib.inflateRawSync(body).toString('utf8')).toBe(payload)
    expect(uncompSize).toBe(Buffer.byteLength(payload))
  })
})

describe('makeZipToFile：流式写盘，结果与 makeZip 一致', () => {
  it('写出的文件能原样读回，且与 makeZip 逐字节相同', async () => {
    const files = [
      { name: 'README.txt', data: '这是一份说明' },
      { name: '可压缩.txt', data: '重复的内容'.repeat(500) },
      { name: 'tiny.bin', data: Buffer.from([0xff, 0x00, 0x7f]) }
    ]
    const at = new Date(2026, 9, 5, 12, 0, 0)
    const expected = makeZip(files, { now: at, level: 6 })

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-stream-'))
    const filePath = path.join(dir, 'out.zip')
    try {
      const r = await makeZipToFile(files, filePath, { now: at, level: 6 })
      expect(r.count).toBe(3)
      const onDisk = fs.readFileSync(filePath)
      expect(onDisk.equals(expected)).toBe(true)
      expect(readZip(onDisk).map(e => e.name)).toEqual(files.map(f => f.name))
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('接受异步可迭代，逐条写出', async () => {
    async function* entries() {
      yield { name: 'a.txt', data: 'A' }
      yield { name: 'b.txt', data: 'B'.repeat(100) }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-stream-'))
    const filePath = path.join(dir, 'out.zip')
    try {
      const r = await makeZipToFile(entries(), filePath, { now: new Date(2026, 9, 5, 12, 0, 0) })
      expect(r.count).toBe(2)
      const back = readZip(fs.readFileSync(filePath))
      expect(back.map(e => e.name)).toEqual(['a.txt', 'b.txt'])
      expect(back[0].data.toString()).toBe('A')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
