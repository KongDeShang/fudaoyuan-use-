import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * C-9：协作页文案口语化守卫——不出现专业名词与身份标签，
 * 全界面（协作页/顶栏芯片/首页交接卡）统一用词。
 */

const read = (p) => readFileSync(fileURLToPath(new URL('../../src/renderer/src/' + p, import.meta.url)), 'utf8')

describe('C-9 协作文案口语化守卫', () => {
  it('协作页没有中枢/节点/游标/会话/冲突等词，也不出现演示班/真实班', () => {
    const collab = read('apps/cadre/CadreCollab.vue')
    // 只扫模板（界面文案）；脚本里的函数名/注释不算界面用词。
    const template = collab.slice(0, collab.indexOf('<script'))
    for (const word of ['中枢', '节点', '游标', '会话', '冲突', '演示班', '真实班']) {
      expect(template, `协作页界面出现了专业词：${word}`).not.toContain(word)
    }
    expect(template).toContain('班长电脑')
    expect(template).toContain('已连接的设备')
    expect(template).toContain('待处理')
    expect(template).toContain('有出入的记录')
    expect(template).toContain('6 位加入码')
    expect(template).toContain('本机地址（同一 WiFi 下）')
    expect(template).toContain('仅在可信局域网')
  })

  it('顶栏芯片与首页交接卡也用新词', () => {
    const chip = read('components/layout/CadreSyncChip.vue')
    expect(chip).toContain('班内协作')
    expect(chip).toContain('待班长确认')
    const home = read('views/Home.vue')
    expect(home).toContain('班内协作')
    expect(home).toContain('处待处理')
  })

  it('全应用不再有「演示班 / 真实班」字样（C-3 收口）', () => {
    const { execSync } = require('node:child_process')
    const src = fileURLToPath(new URL('../../src/renderer/src', import.meta.url))
    let hits = []
    try {
      const out = execSync(`findstr /s /n /c:"演示班" /c:"真实班" "${src}\\*.vue" "${src}\\*.js"`, { encoding: 'utf8' })
      hits = out.split(/\r?\n/).filter(Boolean)
    } catch (_) { /* findstr 无匹配时退出码非 0 */ }
    expect(hits).toEqual([])
  })
})
