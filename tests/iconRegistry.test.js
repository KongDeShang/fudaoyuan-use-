import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import * as ElementPlusIcons from '@element-plus/icons-vue'
import { scanUsedIcons } from '../scripts/scan-icons.mjs'
import { ICONS } from '../src/renderer/src/utils/iconRegistry.generated.js'

/**
 * 图标按需注册的守卫（v2.5.3 批次 D）。
 *
 * main.js 曾经全量注册 293 个图标；现在只注册 `iconRegistry.generated.js` 里
 * 那一批。漏注册的后果是 `<component :is="item.icon">` 在界面上静默空一块，
 * 所以这里用**同一把扫描尺**（scan-icons.mjs）算一遍"用到的图标"，
 * 必须全部落在注册清单里。
 */

const srcDir = fileURLToPath(new URL('../src/renderer/src/', import.meta.url))
const ALL = new Set(Object.keys(ElementPlusIcons))
const REGISTERED = new Set(Object.keys(ICONS))

describe('图标按需注册', () => {
  it('扫描到的所有图标都注册了（漏一个就是界面上静默空一块）', () => {
    const missing = scanUsedIcons(srcDir).filter(n => !REGISTERED.has(n))
    expect(missing).toEqual([])
  })

  it('注册清单里每个名字都是真实存在的图标名', () => {
    const bogus = [...REGISTERED].filter(n => !ALL.has(n))
    expect(bogus).toEqual([])
  })

  it('确实收敛了：注册数远小于全量 293，且不为空', () => {
    expect(REGISTERED.size).toBeGreaterThan(30)
    expect(REGISTERED.size).toBeLessThan(200)
  })
})
