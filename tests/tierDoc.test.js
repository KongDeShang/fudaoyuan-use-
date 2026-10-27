import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  FEATURE_FLAGS, TIER_IDS, TIER_NAMES
} from '../src/renderer/src/features/featureFlags'
import { hasFeature, levelOf } from '../src/renderer/src/features/tierService'
import {
  LEVEL_LABELS, buildTierDocHtml, tierCellOn, tierCellText, openTierDoc
} from '../src/renderer/src/utils/tierDoc'

/**
 * 档位对比页（批次六）。
 *
 * 这一页是**用户掏钱前唯一会看的那张表**，所以它有两类错值得钉住：
 *   ① 表格跟代码里的档位定义分家 —— 「哪一档有什么」原先在四处各写一遍
 *      （featureFlags / main/license.js / Upgrade.vue / Settings.vue 各写一份），
 *      分家的表现是用户按表买错档；
 *   ② 某一格印出空字符串或 undefined —— 表格里一个空单元格，用户读作"没有"，
 *      而那可能是"这一档给的是浅一点的版本"。所以每个 level 都必须有说法。
 */

const HTML = buildTierDocHtml(new Date('2026-10-08T10:00:00'))
const CELL_RE = /<td class="(on|off|partial)" data-cell="([^|"]+)\|([^"]+)">([^<]*)<\/td>/g

/** 把页面上那「开关数 × 档位数」格抠出来：key|tier → { cls, text } */
function cellsOf (html) {
  const out = new Map()
  for (const m of html.matchAll(CELL_RE)) {
    out.set(`${m[2]}|${m[3]}`, { cls: m[1], text: m[4] })
  }
  return out
}

describe('档位对比页 —— 结构与定义同源', () => {
  it('每个开关恰好一行，且行序与开关表一致', () => {
    const rows = [...HTML.matchAll(/<tr data-flag="([^"]+)"/g)].map(m => m[1])
    expect(rows).toEqual(FEATURE_FLAGS.map(f => f.key))
    expect(new Set(rows).size).toBe(rows.length)
  })

  it('列就是档位定义里的档位（多一列/少一列都说明口径又分家了）', () => {
    const tiers = [...HTML.matchAll(/<th data-tier="([^"]+)"/g)].map(m => m[1])
    expect(tiers).toEqual(TIER_IDS)
  })

  it('每一档的列头用的是档位定义里的中文名（不许再出现 team / 协作版）', () => {
    for (const t of TIER_IDS) {
      expect(HTML, t).toContain(TIER_NAMES[t])
    }
    expect(TIER_NAMES.team).toBeUndefined()
    expect(HTML).not.toContain('协作版')
  })

  it('格子数 = 开关数 × 档位数（少了格子等于少印了一行能力）', () => {
    expect(cellsOf(HTML).size).toBe(FEATURE_FLAGS.length * TIER_IDS.length)
  })
})

describe('档位对比页 —— 每一格的字都对得上定义', () => {
  const cells = cellsOf(HTML)

  it('定义里没有的 → 「—」且不上色；定义的 → 有字且上色', () => {
    for (const f of FEATURE_FLAGS) {
      for (const t of TIER_IDS) {
        const c = cells.get(`${f.key}|${t}`)
        expect(c, `${f.key} × ${t}`).toBeTruthy()
        if (!hasFeature(t, f.key)) {
          expect(c.text, `${f.key} × ${t}`).toBe('—')
          expect(c.cls, `${f.key} × ${t}`).toBe('off')
        } else {
          expect(c.text, `${f.key} × ${t}`).not.toBe('')
          expect(c.text, `${f.key} × ${t}`).not.toBe('—')
          expect(c.cls, `${f.key} × ${t}`).not.toBe('off')
        }
      }
    }
  })

  it('完整提供的正是标了 on 的那几档', () => {
    for (const f of FEATURE_FLAGS) {
      for (const t of TIER_IDS) {
        const full = levelOf(t, f.key) === 'full'
        expect(cells.get(`${f.key}|${t}`).cls === 'on', `${f.key} × ${t}`).toBe(full)
      }
    }
  })

  it('逐档深浅的那几格写的是深浅，不是叉（叉会被读成"这一档没有"）', () => {
    for (const f of FEATURE_FLAGS) {
      for (const t of TIER_IDS) {
        const lv = levelOf(t, f.key)
        if (lv == null || lv === 'full') continue
        expect(cells.get(`${f.key}|${t}`).text, `${f.key} × ${t} = ${lv}`).toBe(LEVEL_LABELS[lv])
      }
    }
  })

  it('开关表里出现的每个深浅值都有说法（漏一个 = 表上一个空格）', () => {
    const used = new Set()
    for (const f of FEATURE_FLAGS) {
      for (const v of Object.values(f.tiers || {})) if (v != null) used.add(v)
    }
    expect(used.size).toBeGreaterThan(3)
    for (const lv of used) {
      expect(LEVEL_LABELS[lv], `深浅「${lv}」没有中文说法`).toBeTruthy()
    }
  })

  it('页面上不出现 undefined / null / NaN 这几个字', () => {
    expect(HTML).not.toMatch(/\bundefined\b|\bnull\b|\bNaN\b/)
    expect(HTML).not.toContain('>undefined<')
  })

  it('tierCellText / tierCellOn 与页面上的字一致（导出给别处用的那对函数别各算一遍）', () => {
    for (const f of FEATURE_FLAGS) {
      for (const t of TIER_IDS) {
        const c = cells.get(`${f.key}|${t}`)
        expect(c.text).toBe(tierCellText(t, f.key))
        expect(c.cls !== 'off').toBe(tierCellOn(t, f.key))
      }
    }
  })
})

describe('档位对比页 —— 能过 IPC 闸门、能离线看', () => {
  it('交给主进程的载荷是可结构化克隆的（IPC 序列化闸门）', () => {
    const payload = { html: HTML, name: '辅导员工作平台-档位对比' }
    const copy = structuredClone(payload)
    expect(copy.html).toBe(HTML)
    expect(copy.name).toBe(payload.name)
  })

  it('自包含：不引任何外部资源（离线打开不能有一块画不出来）', () => {
    expect(HTML).not.toMatch(/<script/i)
    expect(HTML).not.toMatch(/https?:\/\/[^"']*\.(js|css)/i)
    expect(HTML).not.toMatch(/<link\b/i)
    expect(HTML).toContain('<style>')
  })

  it('带打印样式（用户会把它打出来对着看）', () => {
    expect(HTML).toContain('@media print')
  })

  it('说清了"高版本包含低版本、数据不分档、激活码离线验签"这三句', () => {
    expect(HTML).toContain('高版本包含低版本')
    expect(HTML).toContain('数据不分档')
    expect(HTML).toContain('离线验签')
  })

  it('不印价格 —— 价格没拍板，印一个数字就是骗人', () => {
    expect(HTML).not.toMatch(/¥\s?\d/)
  })
})

/**
 * 打开这一页的**接线**（2026-10-08 补：`buildTierDocHtml` 早就有测试，
 * 但"点下去到底交给了谁"没人守）。
 *
 * 三条路各错一次、表现都不一样：打包后走了 Blob 分支 → 用户点完什么也不发生
 * （没有系统浏览器，因为那是页内弹窗，而打包后连 popup 都可能被拦）；
 * 有 IPC 却不给 name → reports 目录里多出一份名字不可辨认的 HTML；
 * 两条都失败还报 ok → 用户看到"点了没反应"，而日志里什么都没有。
 */
describe('档位对比页 —— 打开它走的是哪条路', () => {
  const realWindow = globalThis.window
  afterEach(() => {
    if (realWindow === undefined) delete globalThis.window
    else globalThis.window = realWindow
  })

  it('有 electronAPI 时：交给主进程（落盘 + 系统浏览器），不碰 window.open', async () => {
    const calls = []
    let popups = 0
    globalThis.window = {
      electronAPI: { report: { open: p => { calls.push(p); return { ok: true, path: 'reports/x.html' } } } },
      open: () => { popups++; return {} }
    }
    const r = await openTierDoc()
    expect(r.ok).toBe(true)
    expect(calls.length).toBe(1)
    expect(calls[0].name).toContain('档位对比')
    expect(calls[0].html).toContain('<style>')
    // IPC 序列化闸门：载荷必须可结构化克隆（带函数的对象会在主进程侧报 Script failed）
    expect(() => structuredClone(calls[0])).not.toThrow()
    expect(popups, '有 IPC 还去开页内弹窗，等于打包后点了没反应').toBe(0)
  })

  it('网页预览（没有 electronAPI）：退回 Blob + window.open', async () => {
    let openedUrl = ''
    globalThis.window = { open: (u) => { openedUrl = String(u); return {} } }
    const r = await openTierDoc()
    expect(r.ok).toBe(true)
    expect(r.via).toBe('blob')
    expect(openedUrl.startsWith('blob:')).toBe(true)
  })

  it('弹窗被浏览器拦住时**不当成功**（点了没反应是最差的结果）', async () => {
    globalThis.window = { open: () => null }
    const r = await openTierDoc()
    expect(r.ok).toBe(false)
    expect(r.error).toContain('弹出窗口')
  })
})

describe('档位口径：验签/生成用的档位清单与档位定义一致（防再次漂移）', () => {
  // 主进程是 CJS（package.json type=commonjs）、license-gen 是 .mjs 但同样
  // import 不了渲染层的 ESM 模块，所以这三处只能按源码文本比对 —— 一旦分家，
  // "生成端造得出、验签端不认"或"界面卖着、验签说非法"就会同时发生。
  const FILES = ['../src/main/license.js', '../scripts/license-gen.mjs']

  it('签发端的档位中文名与渲染层 TIER_NAMES 逐项一致（界面不许卖另一套名字）', async () => {
    const { TIER_LABELS } = await import('../tools/license-console/lib/signCore.mjs')
    expect(TIER_LABELS).toEqual(TIER_NAMES)
  })

  it('签发端产品清单与主进程 VALID_PRODUCTS 一致（辅导员/班委）', async () => {
    const { PRODUCTS } = await import('../tools/license-console/lib/signCore.mjs')
    // 与上面同一个文件、同一个读法：主进程是 CJS，签出去的 product 它认不认只能按源码文本比
    const src = readFileSync(new URL(FILES[0], import.meta.url), 'utf8')
    const m = /const VALID_PRODUCTS = \[([^\]]*)\]/.exec(src)
    expect(m, `${FILES[0]} 里找不到 VALID_PRODUCTS`).toBeTruthy()
    expect(PRODUCTS).toEqual([...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]))
  })

  for (const rel of FILES) {
    it(`${rel} 的 VALID_TIERS 就是 TIER_IDS`, () => {
      const src = readFileSync(new URL(rel, import.meta.url), 'utf8')
      const m = /const VALID_TIERS = \[([^\]]*)\]/.exec(src)
      expect(m, `${rel} 里找不到 VALID_TIERS`).toBeTruthy()
      const tiers = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1])
      expect(tiers).toEqual(TIER_IDS)
    })
  }

  it('渲染层里没有第二份手写的档位清单 / 第二套档位名', () => {
    const files = [
      '../src/renderer/src/views/Settings.vue',
      '../src/renderer/src/features/tierStore.js'
    ]
    for (const rel of files) {
      const src = readFileSync(new URL(rel, import.meta.url), 'utf8')
      // 档位名一律走 TIER_NAMES（tierName()）；就地写一份映射就是第五份口径
      expect(src, rel).not.toMatch(/['"]协作版['"]/)
      expect(src, rel).not.toMatch(/\bteam:\s*['"]/)
    }
  })
})
