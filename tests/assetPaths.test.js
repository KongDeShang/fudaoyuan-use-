// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 运行期素材路径守卫（P0-7）。
 *
 * 打包版经 file:// 加载：`/avatar-male.png` 这类**绝对路径**会按盘根解析
 * （file:///D:/avatar-male.png → 404），而 dev 下一切正常 —— 这类 bug
 * 只在装了包的机器上现形（用户实测：对话两侧头像全空；锁屏视频/图标同因）。
 *
 * 所以这里在源码层拦住：渲染层里不许出现以 '/' 开头的素材字面量
 * （png / jpg / svg / gif / webp / mp4 / ico），一律走
 * `import.meta.env.BASE_URL + 文件名`（相对文档 URL 解析）。
 *
 * index.html 不在此列：它由 Vite 处理，'/' 引用会被重写成 './'。
 * 注释先抹成空白再扫（注释里举例说明这个坑是允许的）。
 */

const here = fileURLToPath(new URL('.', import.meta.url))
const SRC = join(here, '..', 'src', 'renderer', 'src')

const blank = (m) => m.replace(/[^\n]/g, ' ')
const stripComments = (t) => t
  .replace(/\/\*[\s\S]*?\*\//g, blank)
  .replace(/<!--[\s\S]*?-->/g, blank)
  .replace(/^[ \t]*\/\/.*$/gm, blank)
  .replace(/^[ \t]*\*.*$/gm, blank)

/** 引号后紧跟 '/' 的素材路径："/avatar.png"、'/lock.mp4'、`/x.svg` */
const ABSOLUTE_ASSET = /(['"`])\/[^'"`\s]*\.(png|jpe?g|svg|gif|webp|mp4|ico)\1/

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(js|mjs|vue)$/.test(name)) out.push(p)
  }
  return out
}

describe('渲染层不许出现运行期绝对素材路径（P0-7）', () => {
  it('src/renderer/src 下没有 "/xxx.png|mp4|…" 形式的字面量', () => {
    const offenders = []
    for (const file of walk(SRC)) {
      const rel = file.slice(SRC.length + 1).split(/[\\/]/).join('/')
      const text = stripComments(readFileSync(file, 'utf8'))
      text.split(/\r?\n/).forEach((line, i) => {
        if (ABSOLUTE_ASSET.test(line)) {
          offenders.push(`${rel}:${i + 1}  ${line.trim().slice(0, 120)}`)
        }
      })
    }
    expect(
      offenders,
      `发现运行期绝对素材路径（打包版 file:// 下会 404），改用 import.meta.env.BASE_URL：\n${offenders.join('\n')}`
    ).toEqual([])
  })
})
