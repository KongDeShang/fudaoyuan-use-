/**
 * 首屏 bundle 护栏。
 *
 * Vite 构建成功只说明“能打包”，不说明“首屏仍然轻”。一次 manualChunks 分组就可能把
 * PDF/OCR/XLSX 这类按需依赖提升成 index.html 的 modulepreload，用户还没打开政策资料
 * 或导入表格，已经先付出下载、解析和 gzip 成本。这个脚本在 build 后沿入口静态 import
 * 图计算首屏 JS/CSS，并明确禁止重型解析器进入首屏。动态 import() 的 chunk 不参与。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const htmlPath = join(dist, 'index.html')

const JS_BUDGET = 700 * 1024
const CSS_BUDGET = 100 * 1024
const FORBIDDEN_INITIAL = [
  ['vendor-pdfjs', 'PDF.js 必须在解析/预览 PDF 时动态加载'],
  ['pdf.worker', 'PDF worker 必须跟随 PDF.js 动态加载'],
  ['vendor-xlsx', 'XLSX 解析器必须在导入表格时动态加载'],
  ['vendor-mammoth', 'DOCX 解析器必须在解析文档时动态加载'],
  ['tesseract', 'OCR 必须在图片/扫描件识别时动态加载'],
  ['chatSession', 'AI 会话引擎必须在打开 AI 抽屉或发起提问时动态加载'],
  ['AiChatPanel', 'AI 聊天面板必须在打开 AI 抽屉时动态加载'],
  ['AiSessionMenu', 'AI 会话菜单必须在打开 AI 抽屉时动态加载'],
  ['CommandPalette', '命令面板必须在按 Ctrl+K 时动态加载'],
  ['ShortcutHelp', '快捷键帮助必须在呼出时动态加载'],
  ['StudentProfileDrawer', '学生档案抽屉必须在打开学生档案时动态加载'],
  ['demo-', '演示数据生成器必须在点击生成/清除示例数据时动态加载']
]

function fail(message) {
  console.error(`✗ ${message}`)
  process.exitCode = 1
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}=["']([^"']+)["']`, 'i'))
  return m ? m[1] : ''
}

function normalizeHref(href, from = '') {
  if (!href || /^(data:|https?:|blob:)/i.test(href)) return ''
  const clean = href.split(/[#?]/, 1)[0]
  const base = from || 'index.html'
  const url = new URL(clean, new URL(`file:///${base}`))
  return decodeURIComponent(url.pathname).replace(/^\//, '').split('/').join(sep)
}

function gzipSize(file) {
  return gzipSync(readFileSync(file), { level: 9 }).length
}

function formatSize(size) {
  return `${(size / 1024).toFixed(1)} KB`
}

function listFiles(dir) {
  const out = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const file = join(dir, name)
    if (statSync(file).isDirectory()) out.push(...listFiles(file))
    else out.push(file)
  }
  return out
}

if (!existsSync(htmlPath)) {
  fail(`找不到 ${htmlPath}，请先执行 npm run build`)
  process.exit()
}

const html = readFileSync(htmlPath, 'utf8')
const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0])
const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map(m => m[0])

const entries = scripts
  .filter(tag => /\btype=["']module["']/i.test(tag))
  .map(tag => attr(tag, 'src'))
  .map(href => normalizeHref(href))
  .filter(Boolean)

// modulepreload 本身就算首屏资源；即使以后入口静态图分析漏掉它，也不能让浏览器偷偷预加载。
const preloads = links
  .filter(tag => /\brel=["'][^"']*modulepreload[^"']*["']/i.test(tag))
  .map(tag => attr(tag, 'href'))
  .map(href => normalizeHref(href))
  .filter(p => p.endsWith('.js') || p.endsWith('.mjs'))

const htmlCss = links
  .filter(tag => /\brel=["']stylesheet["']/i.test(tag))
  .map(tag => attr(tag, 'href'))
  .map(href => normalizeHref(href))
  .filter(p => p.endsWith('.css'))

const initialJs = new Set(preloads)
const initialCss = new Set(htmlCss)
const missingFiles = []

function addJs(rel, seen = new Set()) {
  if (!rel || initialJs.has(rel) || seen.has(rel)) return
  seen.add(rel)
  const file = join(dist, rel)
  if (!existsSync(file)) {
    missingFiles.push(rel)
    return
  }
  initialJs.add(rel)

  const code = readFileSync(file, 'utf8')
  const imports = []
  for (const re of [
    /\bimport\s*(?:[^'"();]*?\bfrom\s*)?["'](\.{1,2}\/[^"']+\.(?:js|mjs))["']/g,
    /\bexport\s+[^;]*?\bfrom\s*["'](\.{1,2}\/[^"']+\.(?:js|mjs))["']/g
  ]) {
    for (const m of code.matchAll(re)) imports.push(m[1])
  }
  for (const m of code.matchAll(/\bimport\s*["'](\.{1,2}\/[^"']+\.css)["']/g)) {
    const css = normalizeHref(m[1], rel)
    if (css) initialCss.add(css)
  }
  for (const imp of imports) addJs(normalizeHref(imp, rel), seen)
}

for (const entry of entries) addJs(entry)
for (const preload of preloads) addJs(preload)

const allJs = listFiles(dist).filter(file => /\.(js|mjs)$/i.test(file))
const allCss = listFiles(dist).filter(file => file.endsWith('.css'))

function measure(files, kind) {
  let total = 0
  const rows = []
  for (const rel of files) {
    const file = join(dist, rel)
    if (!existsSync(file)) {
      missingFiles.push(rel)
      continue
    }
    const size = gzipSize(file)
    total += size
    rows.push({ rel, kind, size })
  }
  return { total, rows }
}

const js = measure([...initialJs].sort(), 'JS')
const css = measure([...initialCss].sort(), 'CSS')
const forbidden = [...initialJs].filter(rel => FORBIDDEN_INITIAL.some(([needle]) => rel.includes(needle)))

console.log(`首屏入口：${entries.join(', ') || '(无)'}`)
console.log(`首屏 JS：${js.rows.length} 个，gzip ${formatSize(js.total)} / 预算 ${formatSize(JS_BUDGET)}`)
console.log(`首屏 CSS：${css.rows.length} 个，gzip ${formatSize(css.total)} / 预算 ${formatSize(CSS_BUDGET)}`)
console.log('\n最大的 10 个首屏 JS chunk：')
for (const row of js.rows.sort((a, b) => b.size - a.size).slice(0, 10)) {
  console.log(`  ${formatSize(row.size).padStart(10)}  ${row.rel}`)
}
console.log('\n最大的 10 个构建 JS chunk：')
for (const file of allJs.sort((a, b) => statSync(b).size - statSync(a).size).slice(0, 10)) {
  const rel = relative(dist, file).split(sep).join('/')
  console.log(`  ${formatSize(gzipSize(file)).padStart(10)}  ${rel}`)
}
console.log('\n最大的 5 个 CSS 文件：')
for (const file of allCss.sort((a, b) => statSync(b).size - statSync(a).size).slice(0, 5)) {
  const rel = relative(dist, file).split(sep).join('/')
  console.log(`  ${formatSize(gzipSize(file)).padStart(10)}  ${rel}`)
}

if (!entries.length) fail('index.html 中没有 type="module" 的入口脚本，判据失效，不能放行。')
if (missingFiles.length) fail(`首屏引用了不存在的文件：${[...new Set(missingFiles)].join(', ')}`)
if (js.total > JS_BUDGET) fail(`首屏 JS gzip ${formatSize(js.total)} 超过预算 ${formatSize(JS_BUDGET)}；请继续拆分懒加载，而不是调高预算。`)
if (css.total > CSS_BUDGET) fail(`首屏 CSS gzip ${formatSize(css.total)} 超过预算 ${formatSize(CSS_BUDGET)}；请按需加载组件或收敛样式。`)
if (forbidden.length) {
  for (const rel of forbidden) {
    const rule = FORBIDDEN_INITIAL.find(([needle]) => rel.includes(needle))
    fail(`${rel} 进入首屏：${rule[1]}`)
  }
}

if (process.exitCode) {
  console.error('\n首屏 bundle 校验未通过。')
} else {
  console.log('\n首屏 bundle 校验通过。')
}
