import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 配色的对比度守卫（WCAG 相对亮度）。
 *
 * 为什么必须有这条：`--text-mute` 这类"弱文字"在界面上"看起来只是淡了点"，
 * 实际只有 **2.85:1**（浅色）—— 靠眼睛永远发现不了，**必须靠算**。
 * 这一轮把三条修到 4.5 以上（浅 text-3/text-mute、深 text-mute），
 * 这条用例把它们钉住，以后谁调色都会当场知道。
 *
 * 两个容易踩的坑（都在这条用例里处理了）：
 *  ① 浅色配色在**第二个** `:root` 块里（第一个只有基础变量）；
 *  ② 半透明底要先**合成**再算：深色 `--card: rgba(255,255,255,.04)` 实际是 #14151d，
 *     拿 255,255,255 去算会得出"白底白字 1.16"的假结果。
 */
const here = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(here, '../../src/renderer/src/styles/tokens.css'), 'utf8')

function pickBlock(lead) {
  let base = null
  for (const m of css.matchAll(new RegExp('^' + lead + '\\s*\\{', 'gm'))) {
    const start = m.index
    const end = css.indexOf('}', start)
    const map = {}
    for (const d of css.slice(start, end).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) map[d[1]] = d[2].trim()
    if (!base) base = map
    // 有 --bg 的那个块才是配色块；前面的基础变量块要先合并进来。
    if (map['--bg']) return { ...base, ...map }
  }
  return null
}
function toRgb(v, map, base = null, depth = 0) {
  if (!v || depth > 4) return null
  v = String(v).trim()
  const vr = v.match(/^var\((--[a-z0-9-]+)(?:,\s*([\s\S]+))?\)$/)
  if (vr) return toRgb(map[vr[1]] ?? vr[2] ?? '', map, base, depth + 1)
  const h = v.match(/^#([0-9a-f]{3,8})$/i)
  if (h) {
    let s = h[1]
    if (s.length === 3) s = s.split('').map((c) => c + c).join('')
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16))
  }
  const r = v.match(/^rgba?\(([^)]+)\)$/i)
  if (r) {
    const p = r[1].split(/[,\s/]+/).filter(Boolean).map(Number)
    const a = p.length > 3 ? p[3] : 1
    return p.slice(0, 3).map((x, i) => Math.round(x * a + (base ? base[i] : 255) * (1 - a)))
  }
  return null
}
function luminance(c) {
  const f = c.map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) })
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const MODES = [['浅色', pickBlock(':root')], ['深色', pickBlock(':root\\.dark')]]

describe('配色对比度：文字必须过 4.5:1（WCAG AA）', () => {
  for (const [label, map] of MODES) {
    it(label + '：四个文字色在正文底与卡片底上都达标', () => {
      expect(map, label + ' 配色块没找到').toBeTruthy()
      const bg = toRgb(map['--bg'], map)
      const card = toRgb(map['--card'], map, bg)   // 半透明卡片：合成到底色上
      expect(bg, '--bg 解析不出来').toBeTruthy()
      for (const t of ['--text-1', '--text-2', '--text-3', '--text-mute']) {
        const c = toRgb(map[t], map, bg)
        expect(c, label + ' 的 ' + t + ' 解析不出来（' + map[t] + '）').toBeTruthy()
        const rb = contrast(c, bg)
        const rc = card ? contrast(c, card) : rb
        expect(rb, label + ' ' + t + ' 对正文底只有 ' + rb.toFixed(2)).toBeGreaterThanOrEqual(4.5)
        expect(rc, label + ' ' + t + ' 对卡片底只有 ' + rc.toFixed(2)).toBeGreaterThanOrEqual(4.5)
      }
    })

    it(label + '：AI 回答气泡底上的文字色也达标', () => {
      const bg = toRgb(map['--bg'], map)
      // 深色气泡是半透明叠底：必须先合成到 --bg 上再算（同 --card 的处理）
      const bubble = toRgb(map['--chat-ai-bubble-bg'], map, bg)
      expect(bubble, label + ' 的 --chat-ai-bubble-bg 解析不出来').toBeTruthy()
      for (const t of ['--text-1', '--text-2', '--text-3', '--text-mute']) {
        const c = toRgb(map[t], map, bg)
        const r = contrast(c, bubble)
        expect(r, `${label} ${t} 对 AI 气泡底只有 ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
      }
    })

    it(label + '：弹窗与抽屉浮层底上的文字色也达标', () => {
      const bg = toRgb(map['--bg'], map)
      const overlay = toRgb(map['--surface-overlay'], map, bg)
      expect(overlay, label + ' 的 --surface-overlay 解析不出来').toBeTruthy()
      for (const t of ['--text-1', '--text-2', '--text-3', '--text-mute']) {
        const c = toRgb(map[t], map, bg)
        const r = contrast(c, overlay)
        expect(r, `${label} ${t} 对浮层底只有 ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
      }
    })

    it(label + '：主按钮文字对主色填充底达标', () => {
      const accent = toRgb(map['--accent'], map)
      const contrastColor = toRgb(map['--accent-contrast'], map, accent)
      expect(accent, label + ' 的 --accent 解析不出来').toBeTruthy()
      expect(contrastColor, label + ' 的 --accent-contrast 解析不出来').toBeTruthy()
      const r = contrast(contrastColor, accent)
      expect(r, `${label} 主按钮文字只有 ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
    })

    it(label + '：语义标签墨色对自身柔化底达标', () => {
      const base = toRgb(map['--card-2'], map, toRgb(map['--bg'], map))
      for (const tone of ['danger', 'warn', 'ok', 'info']) {
        const inkToken = tone === 'ok' ? '--success-ink' : `--${tone}-ink`
        const ink = toRgb(map[inkToken], map, base)
        const soft = toRgb(map[`--${tone}-soft`], map, base)
        expect(ink, `${label} ${inkToken} 解析不出来`).toBeTruthy()
        expect(soft, `${label} --${tone}-soft 解析不出来`).toBeTruthy()
        const r = contrast(ink, soft)
        expect(r, `${label} ${tone} 标签只有 ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})
