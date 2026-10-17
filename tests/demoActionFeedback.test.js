import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

function fnBody(src, name) {
  const start = src.indexOf(`async function ${name}`)
  if (start < 0) return ''
  const after = src.slice(start + `async function ${name}`.length)
  const next = after.search(/\n(?:async )?function /)
  const end = next < 0 ? after.length : next
  return after.slice(0, end)
}

/**
 * Phase 3 · 3.4：演示数据生成/清除三处入口的反馈统一。
 *
 * 首页与命令面板此前是 `catch (_) {}`：用户取消确认框和**真实失败**被同一条
 * catch 一起吞掉，动态 import 失败时界面零痕迹。这里钉住三件事：
 * busy 防重复、finally 复位、失败有可读提示。
 */

describe('演示数据操作的反馈', () => {
  it('首页生成/清除有 busy、finally 复位与失败提示', () => {
    const home = read('src/renderer/src/views/Home.vue')
    const gen = fnBody(home, 'generateDemo')
    const clear = fnBody(home, 'clearDemo')
    expect(gen).toContain('demoBusy')
    expect(gen).toContain('finally')
    expect(gen).toContain('ElMessage.error')
    expect(clear).toContain('demoBusy')
    expect(clear).toContain('finally')
    expect(clear).toContain('ElMessage.error')
  })

  it('命令面板生成/清除同样有 busy、finally 复位与失败提示', () => {
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const gen = fnBody(palette, 'genDemo')
    const clear = fnBody(palette, 'clearDemo')
    expect(gen).toContain('demoBusy')
    expect(gen).toContain('finally')
    expect(gen).toContain('ElMessage.error')
    expect(clear).toContain('demoBusy')
    expect(clear).toContain('finally')
    expect(clear).toContain('ElMessage.error')
  })

  it('首次引导仍保留已有的 busy + 失败提示', () => {
    const onboarding = read('src/renderer/src/components/startup/Onboarding.vue')
    expect(onboarding).toContain('demoBusy')
    expect(onboarding).toContain('finally')
    expect(onboarding).toContain('ElMessage.error')
  })
})
