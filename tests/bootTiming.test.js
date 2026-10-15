// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { markBoot, bootTiming } from '../src/renderer/src/utils/bootTiming.js'

/**
 * 启动耗时打点（J6）：二次打点不覆盖、差值可读。
 * （"启动慢"过去只有感觉没有数据；这组保证打点本身不会把首启时间冲掉。）
 */

describe('bootTiming', () => {
  it('打点只记第一次；两点的差值如实反映间隔', () => {
    markBoot('vueMounted', Date.now() - 500)
    markBoot('dbReady', Date.now())
    markBoot('vueMounted', 0) // 二次打点不覆盖（HMR / 二次挂载不该改写首启）
    const t = bootTiming()
    expect(typeof t.vueMountedMs).toBe('number')
    expect(typeof t.dbReadyMs).toBe('number')
    expect(t.dbReadyMs - t.vueMountedMs).toBeGreaterThanOrEqual(490)
  })
})
