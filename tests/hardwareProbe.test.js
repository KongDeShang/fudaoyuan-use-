import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { collectHardware, queryFreeDiskGB, queryGpus } from '../src/main/hardware.js'

/**
 * 硬件探测不能拿整个应用去等（审查 C4）。
 *
 * 原来的写法是 `execFileSync`：采集一次最多串起三条子进程（磁盘 8s + GPU 的
 * powershell 8s + wmic 8s），而同步执行期间**主进程的事件循环是停的** ——
 * 没有 IPC、没有窗口重绘。也就是"检测我的电脑"最坏能让界面冻 24 秒，
 * 而 Windows 会在几秒后就把它显示成"程序未响应"。
 *
 * 这个文件钉的是换异步之后的**行为**：命令还是那几条、解析还是那套、降级还是
 * 那几条，但等待期间事件循环活着，且两条互不相干的查询是并发发出去的。
 * 探测本身（真的问一次 Windows）没法在单测里跑，所以命令执行器是注入的。
 */

/** 从命令行认出这是哪一条探测 —— 断言"发了几条、发了哪几条"要靠它 */
function labelOf(file, args) {
  const cmd = (args || []).join(' ')
  if (/Win32_LogicalDisk/.test(cmd)) return 'disk'
  if (/Win32_VideoController/.test(cmd)) return 'gpu'
  return file === 'wmic.exe' ? 'wmic' : file
}

const ok = (map) => (file, args) => {
  const tag = labelOf(file, args)
  if (!(tag in map)) return Promise.reject(new Error(`单测没有为「${tag}」准备输出`))
  const v = map[tag]
  return v instanceof Error ? Promise.reject(v) : Promise.resolve(v)
}

describe('C4 磁盘可用空间：解析与降级', () => {
  it('多块盘时取 C:（软件装在 C:）', async () => {
    const run = ok({ disk: 'C:12.5\nD:300\n' })
    expect(await queryFreeDiskGB({ run })).toBe(12.5)
  })

  it('C: 不在列表里就取第一块盘（至少给个数，而不是 0）', async () => {
    const run = ok({ disk: 'D:300\nE:50\n' })
    expect(await queryFreeDiskGB({ run })).toBe(300)
  })

  it('命令失败 → 0，不抛（探测失败不该让选档卡死）', async () => {
    const run = ok({ disk: new Error('powershell 起不来') })
    expect(await queryFreeDiskGB({ run })).toBe(0)
  })

  it('输出里没有盘符 / 是空串 → 0', async () => {
    expect(await queryFreeDiskGB({ run: ok({ disk: '' }) })).toBe(0)
    expect(await queryFreeDiskGB({ run: ok({ disk: 'Get-CimInstance : 拒绝访问' }) })).toBe(0)
    expect(await queryFreeDiskGB({ run: ok({ disk: 'C:0' }) })).toBe(0)
  })
})

describe('C4 GPU 列表：解析与降级', () => {
  it('powershell（CIM）拿到名字，表头那一行要滤掉', async () => {
    const run = ok({ gpu: 'Name\nIntel(R) UHD Graphics\n' })
    expect(await queryGpus({ run })).toEqual(['Intel(R) UHD Graphics'])
  })

  it('多块显卡按顺序全留下', async () => {
    const run = ok({ gpu: 'NVIDIA GeForce RTX 3060\nIntel UHD Graphics\n' })
    expect(await queryGpus({ run })).toEqual(['NVIDIA GeForce RTX 3060', 'Intel UHD Graphics'])
  })

  it('CIM 失败就换 wmic（老机器上 wmic 才是能用的那条）', async () => {
    const run = ok({ gpu: new Error('CIM 不可用'), wmic: 'Name\nNVIDIA Quadro P400\n' })
    expect(await queryGpus({ run })).toEqual(['NVIDIA Quadro P400'])
  })

  it('两条命令都失败 → []', async () => {
    const run = ok({ gpu: new Error('x'), wmic: new Error('y') })
    expect(await queryGpus({ run })).toEqual([])
  })

  it('两条都只回了表头 → []（不把 "Name" 当成一块显卡）', async () => {
    const run = ok({ gpu: 'Name\n', wmic: 'Name\n\n' })
    expect(await queryGpus({ run })).toEqual([])
  })
})

describe('C4 collectHardware：并发 + 不挡事件循环', () => {
  it('磁盘与 GPU 并发发出去（串行会把两段等待加在一起）', async () => {
    const started = []
    let release
    const gate = new Promise((r) => { release = r })
    const run = (file, args) => {
      const tag = labelOf(file, args)
      started.push(tag)
      return gate.then(() => (tag === 'disk' ? 'C:12.5' : 'NVIDIA GeForce RTX 3060'))
    }

    const pending = collectHardware({ run, platform: 'win32' })
    await new Promise((r) => setTimeout(r, 20))
    // 第一条还没回话，第二条就已经发出去了 —— 串行实现下这里只有 'disk'
    expect(started).toContain('disk')
    expect(started).toContain('gpu')

    release()
    const hw = await pending
    expect(hw.freeDiskGB).toBe(12.5)
    expect(hw.gpus).toEqual(['NVIDIA GeForce RTX 3060'])
    expect(hw.gpuAccel).toBe(true)
  })

  it('采集期间事件循环照常转（同步实现下这里一个定时器都不会跳）', async () => {
    const run = async (file, args) => {
      await new Promise((r) => setTimeout(r, 30))
      return labelOf(file, args) === 'disk' ? 'C:9' : 'Intel(R) UHD Graphics'
    }

    // 计数只要求"至少跳过一次"：Windows 上定时器的实际粒度约 15.6ms，
    // 按 30ms / 1ms 去算该跳几次就变成在测操作系统，不是在测这段代码。
    // 而同步实现下这里必然是 0 —— await 的微任务排在定时器之前。
    let ticks = 0
    const timer = setInterval(() => { ticks += 1 }, 1)
    try {
      const hw = await collectHardware({ run, platform: 'win32' })
      expect(hw.freeDiskGB).toBe(9)
      // BASIC_GPU_RE 排的是虚拟/基础适配器（Remote Display、Basic Render），
      // 集显不在里面 —— 所以这一条算"有可用 GPU"
      expect(hw.gpuAccel).toBe(true)
      expect(ticks).toBeGreaterThan(0)
    } finally {
      clearInterval(timer)
    }
  })

  it('虚拟/基础适配器不算 GPU 加速（远程桌面下就是这个样子）', async () => {
    const run = ok({ disk: 'C:1', gpu: 'Microsoft Basic Render Driver\n' })
    const hw = await collectHardware({ run, platform: 'win32' })
    expect(hw.gpus).toEqual(['Microsoft Basic Render Driver'])
    expect(hw.gpuAccel).toBe(false)
  })

  it('非 Windows 上不跑子进程（也就没有那 8 秒的等待）', async () => {
    let called = 0
    const hw = await collectHardware({ run: () => { called += 1; return Promise.resolve('') }, platform: 'darwin' })
    expect(called).toBe(0)
    expect(hw.freeDiskGB).toBe(0)
    expect(hw.gpus).toEqual([])
    expect(hw.platform).toBe('darwin')
  })
})

describe('C4 源码护栏：主进程里不许再有同步子进程调用', () => {
  it('hardware.js 用的是 execFile，没有 execFileSync/execSync/spawnSync 的调用点', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../src/main/hardware.js'), 'utf-8')
    // 只认"调用点"（名字后面跟括号）：文件头的说明里提到了被换掉的那个名字
    expect(src).not.toMatch(/execFileSync\s*\(|execSync\s*\(|spawnSync\s*\(/)
    expect(src).toMatch(/require\('child_process'\)/)
  })
})
