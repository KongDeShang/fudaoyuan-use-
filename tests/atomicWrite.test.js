import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { writeFileAtomic, writeJsonAtomic, tempPathFor } from '../src/main/atomicWrite.js'

/**
 * 备份的**原子写**（审查 C2）。
 *
 * 原来的写法是 `fs.writeFileSync(目标, 大 JSON)`：从写第二个字节起目标就被截成
 * 0 字节，再一个字一个字填。中途断电 / 被任务管理器杀掉 / 同步盘卡住，
 * 留下的都是**一个名字正确、内容半截的文件** —— 而「最新备份.json」正是恢复
 * 流程的第一候选，用户点恢复得到 `Unexpected end of JSON input`，
 * 于是合理地认为"这台机器的备份全坏了"。
 *
 * 下面每一段都在钉住"任何失败路径上都不会出现半截的目标文件"这一条，
 * 以及它的具体做法（同目录临时文件 → fsync → rename）。原子写本身无法用
 * "拔电源"来测，但**顺序**和**失败后的现场**是可以测的。
 */

let dir = ''

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-atomic-'))
})

afterEach(() => {
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* 临时目录 */ }
})

/** 目录里的东西（排序后），用来断言"没有留下多余文件" */
const entries = (d = dir) => fs.readdirSync(d).sort()

/** 包一层真实 fs，记录调用顺序 —— 顺序错了（先 rename 再 fsync）要能被发现 */
function tracingFs(order) {
  return new Proxy(fs, {
    get(target, prop) {
      const value = target[prop]
      if (typeof value !== 'function') return value
      return (...args) => {
        order.push(String(prop))
        return value.apply(target, args)
      }
    }
  })
}

describe('atomicWrite —— 正常写入', () => {
  it('写出来的内容与目标名都对，且不留临时文件', () => {
    const file = path.join(dir, '最新备份.json')
    writeFileAtomic(file, '{"a":1}')
    expect(fs.readFileSync(file, 'utf-8')).toBe('{"a":1}')
    expect(entries()).toEqual(['最新备份.json'])
  })

  it('覆盖已有文件：内容换新，且目录里始终只有那一个文件', () => {
    const file = path.join(dir, '最新备份.json')
    fs.writeFileSync(file, '旧的完整内容', 'utf-8')
    writeFileAtomic(file, '新的完整内容')
    expect(fs.readFileSync(file, 'utf-8')).toBe('新的完整内容')
    expect(entries()).toEqual(['最新备份.json'])
  })

  it('顺序必须是 write → fsync → close → rename（少了 fsync 就不是原子写）', () => {
    const order = []
    const file = path.join(dir, 'x.json')
    writeFileAtomic(file, '{}', { fs: tracingFs(order) })
    const write = order.indexOf('writeFileSync')
    const sync = order.indexOf('fsyncSync')
    const rename = order.indexOf('renameSync')
    expect(write).toBeGreaterThanOrEqual(0)
    expect(sync).toBeGreaterThan(write)     // 内容先落盘
    expect(rename).toBeGreaterThan(sync)    // 再顶掉目标的名字
  })

  it('临时文件与目标同目录 —— 跨卷 rename 会 EXDEV，原子性就没了', () => {
    const file = path.join(dir, 'sub', 'x.json')
    expect(path.dirname(tempPathFor(file))).toBe(path.dirname(file))
    // 同目录 + 点开头：轮转按「前缀 + .json」筛，半截临时文件不会被当成备份
    expect(path.basename(tempPathFor(file)).startsWith('.')).toBe(true)
  })

  it('两次写入的临时名不重复（同一毫秒也要分得开）', () => {
    const file = path.join(dir, 'x.json')
    expect(tempPathFor(file)).not.toBe(tempPathFor(file))
  })

  it('writeJsonAtomic 就是 JSON.stringify(payload, null, 2)', () => {
    const file = path.join(dir, 'x.json')
    writeJsonAtomic(file, { students: [1, 2], ok: true })
    expect(fs.readFileSync(file, 'utf-8')).toBe(JSON.stringify({ students: [1, 2], ok: true }, null, 2))
  })
})

describe('atomicWrite —— 失败路径', () => {
  it('写失败时**旧文件原样还在**（这是整套做法的意义所在）', () => {
    const file = path.join(dir, '最新备份.json')
    fs.writeFileSync(file, '{"students":[{"id":"s1"}]}', 'utf-8')
    // 数据类型非法 → 临时文件已经建出来、还没写进内容就抛
    expect(() => writeFileAtomic(file, 12345)).toThrow()
    expect(fs.readFileSync(file, 'utf-8')).toBe('{"students":[{"id":"s1"}]}')
  })

  it('失败之后目录里不留半截临时文件（否则它看起来像我们的备份）', () => {
    const file = path.join(dir, '最新备份.json')
    expect(() => writeFileAtomic(file, 12345)).toThrow()
    expect(entries()).toEqual([])
  })

  it('rename 失败（目标被别的进程占着）也一样：旧文件不动、不留垃圾', () => {
    const file = path.join(dir, '最新备份.json')
    fs.writeFileSync(file, '旧的', 'utf-8')
    const failing = new Proxy(fs, {
      get(target, prop) {
        if (prop === 'renameSync') return () => { throw new Error('EPERM: 文件被占用') }
        return target[prop]
      }
    })
    expect(() => writeFileAtomic(file, '新的', { fs: failing })).toThrow(/EPERM/)
    expect(fs.readFileSync(file, 'utf-8')).toBe('旧的')
    expect(entries()).toEqual(['最新备份.json'])
  })

  it('目录不存在时如实抛错，而不是静默什么都不写', () => {
    const file = path.join(dir, '不存在的子目录', 'x.json')
    expect(() => writeFileAtomic(file, '{}')).toThrow()
  })
})

describe('atomicWrite —— 三个落盘口都必须走它（源码级护栏）', () => {
  /**
   * 这一条防的是"以后又被改回 writeFileSync"：行为用例证明得了今天，
   * 证明不了下一个人。路径从仓库根算，不含任何机器相关的东西。
   */
  const root = path.resolve(__dirname, '..')
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf-8')

  it('backupIpc 的备份写入走 writeJsonAtomic，没有裸 writeFileSync(目标, JSON)', () => {
    const src = read('src/main/backupIpc.js')
    expect(src).toContain('writeJsonAtomic')
    expect(src).not.toMatch(/writeFileSync\(\s*file,\s*JSON\.stringify/)
    expect(src).not.toMatch(/writeFileSync\(\s*result\.filePath/)
    expect(src).not.toMatch(/fs\.promises\.writeFile\(result\.filePath/)
  })

  it('preUpdateBackup 的写入走 writeJsonAtomic，并把注入的 fs 传下去', () => {
    const src = read('src/main/preUpdateBackup.js')
    expect(src).toContain('writeJsonAtomic(file, payload')
    expect(src).toMatch(/writeJsonAtomic\(file, payload, \{ fs \}\)/)
  })

  it('写「最新备份.json」与轮转文件的是同一支实现（不是各写一份）', () => {
    const src = read('src/main/backupIpc.js')
    // 2.3.4 F2：writeJson 门面被删除，autoExport 里两次写入共用**同一份**
    // JSON.stringify 结果、都走 writeFileAtomicAsync（异步原子写）——
    // "同一支实现"的守卫改钉在这条形状上。
    expect(src).toContain('writeFileAtomicAsync(path.join(dir, LATEST_BACKUP_NAME), serialized)')
    expect(src).toContain('await writeFileAtomicAsync(file, serialized)')
    // 不许有人改回"各自 stringify 一遍"
    expect(src).not.toMatch(/writeJsonAtomic\(path\.join\(dir, LATEST_BACKUP_NAME\)/)
  })
})
