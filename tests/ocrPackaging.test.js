// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * OCR 打包边界守卫。
 *
 * tesseract.js 的 API 很小，但它的 worker/core/语言包很大。运行时只允许渲染层在用户
 * 真正识别图片或扫描件时动态加载 API；worker、core、语言包走 resources/ocr 离线资源。
 * 包依赖里再保留一份 production node_modules，会让 asar 和 extraResources 各装一套，
 * 所以这里同时钉住 package.json / package-lock / 主预加载进程 / 离线资源。
 */
const root = join(__dirname, '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const file = join(dir, name)
    if (statSync(file).isDirectory()) walk(file, out)
    else out.push(file)
  }
  return out
}

function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, m => m.replace(/[^\n]/g, ' '))
}

describe('OCR 依赖与离线资源打包边界', () => {
  it('tesseract.js 只作为构建期依赖，不进 production dependencies', () => {
    expect(pkg.dependencies || {}).not.toHaveProperty('tesseract.js')
    expect(pkg.devDependencies || {}).toHaveProperty('tesseract.js')
    expect(pkg.devDependencies['@tesseract.js-data/chi_sim']).toBeTruthy()
    expect(pkg.devDependencies['@tesseract.js-data/eng']).toBeTruthy()

    const rootLock = lock.packages?.[''] || {}
    expect(rootLock.dependencies || {}).not.toHaveProperty('tesseract.js')
    expect(rootLock.devDependencies || {}).toHaveProperty('tesseract.js')
    expect(lock.packages?.['node_modules/tesseract.js']?.dev).toBe(true)
  })

  it('只有渲染层文档解析器动态 import tesseract.js，主进程/preload 不加载它', () => {
    const docParser = read(join('src', 'renderer', 'src', 'utils', 'docParser.js'))
    expect(docParser).toMatch(/await\s+import\(['"]tesseract\.js['"]\)/)

    const offenders = []
    for (const dir of ['src/main', 'src/preload']) {
      for (const file of walk(join(root, dir)).filter(f => /\.(js|mjs|cjs)$/i.test(f))) {
        const rel = file.slice(root.length + 1).split(/[\\/]/).join('/')
        const code = stripComments(read(rel))
        if (/require\s*\(\s*['"]tesseract\.js['"]\s*\)|import\s*\(\s*['"]tesseract\.js['"]\s*\)|from\s+['"]tesseract\.js['"]/.test(code)) {
          offenders.push(rel)
        }
      }
    }
    expect(offenders, offenders.join(', ')).toEqual([])
  })

  it('resources/ocr 保留 worker、中英语言包和至少一套 WASM core', () => {
    const required = [
      'worker.min.js',
      'chi_sim.traineddata.gz',
      'eng.traineddata.gz',
      'core/package.json'
    ]
    for (const rel of required) {
      const file = join(root, 'resources', 'ocr', rel)
      expect(existsSync(file), `缺少离线 OCR 资源：${rel}`).toBe(true)
      expect(statSync(file).size, `${rel} 是空文件`).toBeGreaterThan(0)
    }

    const coreFiles = walk(join(root, 'resources', 'ocr', 'core'))
    const wasm = coreFiles.filter(f => f.endsWith('.wasm'))
    const wasmJs = coreFiles.filter(f => f.endsWith('.wasm.js'))
    expect(wasm.length, '缺少 tesseract WASM 二进制').toBeGreaterThan(0)
    expect(wasmJs.length, '缺少 tesseract WASM 加载器').toBeGreaterThan(0)
  })
})
