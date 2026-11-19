import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { load as yamlLoad } from 'js-yaml'

/**
 * G-8 · 崩溃可观测性的 sourcemap 策略。
 *
 * 目标：崩溃时本地 minidump + 崩溃报告里的调用点，能靠 sourcemap 回源到具体
 * 源码位置；但 sourcemap 本身**不能随安装包发给用户**（既白涨体积，又暴露源码）。
 * 所以钉住三条不变量：
 *   · vite 用 hidden sourcemap（生成 .map 但不写 sourceMappingURL）；
 *   · electron-builder 把 dist 与 dist-cadre 的 .map 排除在安装包之外；
 *   · CI 单独存档 .map（release.yml 里有 sourcemaps artifact）。
 */

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8')

describe('sourcemap 策略（G-8）', () => {
  it('vite 用 hidden sourcemap：生成 .map 但产物里不带 sourceMappingURL', () => {
    const vite = read('vite.config.mjs')
    expect(vite).toMatch(/sourcemap\s*:\s*['"]hidden['"]/)
  })

  it('electron-builder 把 dist 与 dist-cadre 的 .map 排除在安装包之外', () => {
    const cfg = yamlLoad(read('electron-builder.yml'))
    const files = JSON.stringify(cfg.files || [])
    expect(files).toContain('!dist/**/*.map')
    expect(files).toContain('!dist-cadre/**/*.map')
    // 渲染产物本身仍要打包，只是去掉 sourcemap
    expect(files).toContain('dist/**/*')
    expect(files).toContain('dist-cadre/**/*')
  })

  it('release 工作流单独存档 sourcemap，供崩溃回源，不混进安装包', () => {
    const wf = read('.github/workflows/release.yml')
    expect(wf).toContain('name: sourcemaps')
    expect(wf).toMatch(/dist\/\*\*\/\*\.map/)
  })
})
