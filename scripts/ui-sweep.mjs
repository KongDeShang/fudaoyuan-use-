/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * 宽窄屏 × 明暗主题全页面巡检（2026-11-04）。
 * 用法：先 `npm run dev`，再 `node scripts/ui-sweep.mjs`。
 * 判据：横向滚动溢出、元素出血（排除可滚动容器内的元素与 scene-* 背景装饰）、
 * 控制台错误、页面加载失败。巡检口径与 AGENTS.md §10 的 1024/1366/1920、深浅色对齐。
 */
import { chromium } from 'playwright'

const ROUTES = [
  '/home', '/ai', '/tasks', '/students', '/class-profile',
  '/talks', '/attendance', '/dorm', '/leave', '/pcontact', '/stay', '/discipline',
  '/warnhelp', '/scores', '/timetable', '/finance', '/honor', '/comp',
  '/party', '/org', '/meeting', '/focus', '/psych', '/safety',
  '/graduate', '/alumni', '/docs', '/policy', '/feeds',
  '/reviews', '/logs', '/settings', '/import-center', '/help', '/models'
]
const WIDTHS = [1024, 1366, 1920]
const BASE = 'http://localhost:5173/#'

const browser = await chromium.launch()
const page = await browser.newPage()
const issues = []

for (const width of WIDTHS) {
  for (const dark of [false, true]) {
    await page.setViewportSize({ width, height: 900 })
    for (const route of ROUTES) {
      const errs = []
      page.removeAllListeners('pageerror')
      page.removeAllListeners('console')
      page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
      page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 120)) })
      try {
        await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 15000 })
        await page.waitForTimeout(900)
        await page.evaluate((d) => { document.documentElement.classList.toggle('dark', d); localStorage.setItem('edu-workbench:theme', d ? 'dark' : 'light') }, dark)
        await page.waitForTimeout(400)
        const m = await page.evaluate(() => {
          const de = document.documentElement
          const overflowing = []
          document.querySelectorAll('body *').forEach((el) => {
            // 背景装饰元素（scene-*，锁屏/登录氛围层）不参与出血判据
            const cls = typeof el.className === 'string' ? String(el.className) : ''
            if (cls.includes('scene-')) return
            // 可横向滚动的容器内（时间线/表格等），元素超宽是设计行为，不算出血
            const scrollable = el.closest('[style*="overflow-x: auto"], [style*="overflow-x:auto"]')
            if (scrollable) return
            let a = el.parentElement
            while (a && a !== document.body) {
              const o = getComputedStyle(a).overflowX
              if (o === 'auto' || o === 'scroll') { return }
              a = a.parentElement
            }
            const r = el.getBoundingClientRect()
            if (r.width > 0 && (r.right > de.clientWidth + 2 || r.left < -2)) {
              const c = (el.className && typeof el.className === 'string') ? String(el.className).slice(0, 40) : el.tagName
              overflowing.push(`${el.tagName.toLowerCase()}.${c} right=${Math.round(r.right)}`)
            }
          })
          return { sw: de.scrollWidth, cw: de.clientWidth, overflowing: overflowing.slice(0, 3) }
        })
        if (m.sw > m.cw + 2) {
          issues.push({ width, dark, route, kind: 'scroll-overflow', sw: m.sw, cw: m.cw, overflowing: m.overflowing })
        } else if (m.overflowing.length) {
          issues.push({ width, dark, route, kind: 'element-bleed', overflowing: m.overflowing })
        }
        if (errs.length) issues.push({ width, dark, route, kind: 'console', errors: errs.slice(0, 2) })
      } catch (e) {
        issues.push({ width, dark, route, kind: 'load-fail', error: String(e && e.message).slice(0, 80) })
      }
    }
    console.log(`done ${width}x900 ${dark ? 'dark' : 'light'}`)
  }
}

console.log('\n=== ISSUES ===')
console.log(JSON.stringify(issues, null, 1))
await browser.close()
