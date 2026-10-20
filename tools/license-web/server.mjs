/**
 * 密钥签发工作台 · HTTP 壳（薄）：路由分发 + CSRF 校验 + 静态 index.html。
 *
 * ── 安全边界（硬约束） ───────────────────────────────────────────
 * 1. 只监听 127.0.0.1（代码写死，不接受外部地址参数）——私钥在本机是第一约束；
 * 2. 所有 /api/* 请求必须带 `X-Requested-With: license-web` 头（缺头 403）：
 *    浏览器跨域"简单请求"（恶意网页 `<form>` 直接 POST）不带自定义头，
 *    而正常 fetch 同源带此头零成本——用 CORS 预检机制天然拦住恶意页面；
 * 3. 任何响应不返回私钥内容（apiKeys 只出指纹）。
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROUTES, defaultLedgerDir } from './api.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const INDEX_PATH = path.join(HERE, 'index.html')
const CSRF_HEADER = 'x-requested-with'
const CSRF_VALUE = 'license-web'
const HOST = '127.0.0.1'

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj, null, 2)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => { data += chunk; if (data.length > 1e6) reject(new Error('请求体过大')) })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

/** HTTP 状态码映射（api.mjs 抛出的错误都带 .code） */
function statusOf(code) {
  switch (code) {
    case 'BAD_ARGS': return 400
    case 'NOT_FOUND': return 404
    case 'REVOKED': return 409
    case 'NOT_PAIRED': return 403
    case 'LEDGER_CORRUPT': return 409
    default: return 500
  }
}

/**
 * 创建请求处理器（导出以便测试：createServer(createApp(tmpDir)) 起随机端口）。
 * @param {string} ledgerDir 台账目录（测试注入临时目录；运行时默认 defaultLedgerDir）
 */
export function createApp(ledgerDir) {
  const ctx = { ledgerDir }
  return async (req, res) => {
    try {
      const url = new URL(req.url, `http://${HOST}`)

      // 静态首页
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        if (!fs.existsSync(INDEX_PATH)) return sendJson(res, 500, { ok: false, error: { code: 'INTERNAL', message: 'index.html 缺失' } })
        const html = fs.readFileSync(INDEX_PATH, 'utf8')
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        return res.end(html)
      }

      // API 路由
      const key = `${req.method} ${url.pathname}`
      const handler = ROUTES[key]
      if (!handler) return sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `无此端点：${req.method} ${url.pathname}` } })

      // CSRF 校验：所有 /api/* 必须带自定义头（见文件头安全边界）
      if (req.headers[CSRF_HEADER] !== CSRF_VALUE) {
        return sendJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: '缺少 X-Requested-With 头（本地工具 CSRF 防护，正常前端会自动携带）' } })
      }

      // 参数：GET 用 query，POST 用 JSON body
      let params = {}
      if (req.method === 'GET') {
        for (const [k, v] of url.searchParams) params[k] = v
      } else if (req.method === 'POST') {
        const raw = await readBody(req)
        if (raw.trim()) params = JSON.parse(raw)
      }

      const result = await handler(ctx, params)

      // 导出特殊响应（CSV/JSON 文件）
      if (key === 'GET /api/export') {
        if (result.format === 'csv') {
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="licenses-${new Date().toISOString().slice(0, 10)}.csv"`,
            'Cache-Control': 'no-store'
          })
          return res.end(result.csv)
        }
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="licenses-${new Date().toISOString().slice(0, 10)}.json"`,
          'Cache-Control': 'no-store'
        })
        return res.end(JSON.stringify(result.list, null, 2))
      }

      sendJson(res, 200, result)
    } catch (e) {
      if (e instanceof SyntaxError && e.message.includes('JSON')) {
        return sendJson(res, 400, { ok: false, error: { code: 'BAD_ARGS', message: '请求体不是合法 JSON' } })
      }
      const status = statusOf(e && e.code)
      sendJson(res, status, { ok: false, error: { code: e.code || 'INTERNAL', message: e.message || String(e) } })
    }
  }
}

/** 仅直接运行时启动（npm run license:web） */
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const portArg = process.argv.find(a => a.startsWith('--port='))
  const port = portArg ? Number(portArg.split('=')[1]) : 8350
  const ledgerDir = process.env.EDU_LEDGER_DIR || defaultLedgerDir()
  const server = http.createServer(createApp(ledgerDir))
  server.listen(port, HOST, () => {
    console.log('')
    console.log('╔══════════════════════════════════════════════════════╗')
    console.log('║  密钥签发工作台（license-web）                        ║')
    console.log('║                                                      ║')
    console.log(`║  访问：http://${HOST}:${port}                          ║`)
    console.log(`║  台账：${ledgerDir}`)
    console.log('║                                                      ║')
    console.log('║  ⚠ 仅本机访问（127.0.0.1）；私钥不出本机             ║')
    console.log('║  ⚠ 请确认私钥已加密备份（密码管理器 + 离线 U 盘）     ║')
    console.log('╚══════════════════════════════════════════════════════╝')
    console.log('')
    console.log('  签发后建议：git add tools/license-console/ledger && git commit -m "签发批次" && git push')
  })
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`端口 ${port} 被占用——换端口：npm run license:web -- --port=8351`)
      process.exit(1)
    }
    throw e
  })
}
