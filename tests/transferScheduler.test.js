import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createTransferPool } = require('../src/main/cadre/transferScheduler.js')

describe('主进程传输调度池', () => {
  it('多个文件共用全局并发上限，不因每文件并发叠加而压垮局域网', async () => {
    const pool = createTransferPool({ maxConcurrent: 2 })
    let active = 0
    let peak = 0
    const jobs = Array.from({ length: 8 }, (_, index) => pool.run(async () => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active -= 1
      return index
    }))
    expect(await Promise.all(jobs)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(peak).toBe(2)
    expect(pool.snapshot()).toMatchObject({ active: 0, queued: 0, maxConcurrent: 2 })
  })

  it('单个任务失败不阻断后续任务', async () => {
    const pool = createTransferPool({ maxConcurrent: 1 })
    await expect(pool.run(async () => { throw new Error('boom') })).rejects.toThrow('boom')
    await expect(pool.run(async () => 'next')).resolves.toBe('next')
  })
})
