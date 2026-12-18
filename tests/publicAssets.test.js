// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * public/ 大文件引用守卫。
 *
 * public/ 里的文件不会经过 Vite 的依赖图分析：只要丢进去，构建时就会原样复制到
 * dist/。这件事在锁屏大图上已经发生过一次——源文件已经不用了，两个 PNG 仍随每个
 * 安装包发出。这里把判据钉死：超过阈值的 public 文件必须能在真实入口/源码里按文件
 * 名找到引用；注释里提到不算引用，避免“文档里解释过”把一个废弃素材保活。
 */
const here = fileURLToPath(new URL('.', import.meta.url))
const root = join(here, '..')
const publicDir = join(root, 'src', 'renderer', 'public')
const rendererSrc = join(root, 'src', 'renderer', 'src')
const indexHtml = join(root, 'src', 'renderer', 'index.html')
const lockPreview = join(publicDir, 'lock-preview.html')
const MIN_SIZE = 200 * 1024
const TEXT_EXT = /\.(js|mjs|vue|ts|css|scss|html|json)$/i

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const file = join(dir, name)
    const st = statSync(file)
    if (st.isDirectory()) walk(file, out)
    else out.push(file)
  }
  return out
}

function stripComments(text, file) {
  let out = text
  if (/\.html?$/i.test(file)) out = out.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
  if (/\.(js|mjs|vue|ts|css|scss)$/i.test(file)) {
    out = out
      .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
      .replace(/^[ \t]*\/\/.*$/gm, m => m.replace(/[^\n]/g, ' '))
      .replace(/^[ \t]*\*.*$/gm, m => m.replace(/[^\n]/g, ' '))
  }
  return out
}

function referenceCorpus() {
  return [indexHtml, lockPreview, ...walk(rendererSrc)]
    .filter(file => TEXT_EXT.test(file))
    .map((file) => {
      const rel = relative(root, file).split(/[\\/]/).join('/')
      return { file: rel, text: stripComments(readFileSync(file, 'utf8'), file) }
    })
}

describe('public 大文件必须被真实入口引用', () => {
  it('超过 200KB 的 public 素材至少有一个非注释引用', () => {
    const corpus = referenceCorpus()
    const missing = []

    for (const file of walk(publicDir)) {
      const st = statSync(file)
      if (st.size <= MIN_SIZE) continue
      const name = file.slice(publicDir.length + 1).split(/[\\/]/).join('/')
      const base = name.split('/').pop()
      const refs = corpus
        .filter(item => item.text.includes(base))
        .map(item => item.file)

      if (!refs.length) {
        missing.push(`${name}（${(st.size / 1024).toFixed(1)} KB）没有业务引用；仍要保留请移到 docs-archive/，不要放 public/`)
      }
    }

    expect(missing, missing.join('\n')).toEqual([])
    // 整棵渲染层源码扫描在满载全量并发时可能超过 5s（单独跑约 0.4s）；放宽超时避免误报。
  }, 30_000)
})
