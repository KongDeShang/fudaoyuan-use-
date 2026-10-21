import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const TEST_FILE = /\.test\.js$/
const READ_CALL = /readFileSync\s*\(([\s\S]*?)\)/g
const REFERENCES_SOURCE = /(RENDERER_SRC|VIEW_DIR|\bSRC\b|\bsrc\b)/

/**
 * 判断一段测试源码是否在“读 src 源码做断言”。
 *
 * 只看 readFileSync(...) 的实参，不把普通 import 路径算进来 —— 否则每个
 * 从 src 导入模块的行为测试都会被误判。tests/static/_policy.test.js 与
 * scripts/static-guard-audit.mjs 都 import 这里，避免两份正则分家。
 */
export function isSourceReading(source) {
  for (const m of source.matchAll(READ_CALL)) {
    if (REFERENCES_SOURCE.test(m[1])) return true
  }
  return false
}

export function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, base, out)
    else out.push(relative(base, p))
  }
  return out
}

export function scanTests(root) {
  const files = walk(join(root, 'tests'))
    .filter((rel) => TEST_FILE.test(rel) && !rel.startsWith('static' + sep))
    .map((rel) => rel.split(sep).join('/'))
  const hits = []
  for (const rel of files) {
    if (rel.startsWith('static/')) continue
    const source = readFileSync(join(root, 'tests', rel), 'utf8')
    if (isSourceReading(source)) hits.push('tests/' + rel)
  }
  return hits.sort()
}
