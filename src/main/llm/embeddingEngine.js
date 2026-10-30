/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * bge-small-zh 语义检索引擎（B2-1 · P3-2-4）。
 *
 * 职责：在主进程按需加载随包的 bge GGUF，把一组文本算成 L2 归一化的向量，
 * 用完立即卸载模型与上下文 —— 不与千问 4B/8B 长期同时驻留（各自独立上下文，
 * 本引擎每次调用结束就 dispose，千问在 llmEngine 的 ModelSession 里按需加载）。
 *
 * 铁律与 llmEngine 一致：
 *   - skipDownload：禁止联网下载二进制；
 *   - 只跑在主进程（node-llama-cpp 在渲染进程会崩溃）；
 *   - bge 用 CLS 池化（GGUF 元数据 bert.pooling_type=cls 已由 spike 钉住），
 *     余弦前先 L2 归一化。
 */

const path = require('path')
const fs = require('fs')
const { app } = require('electron')

/** 每次调用的文本条数上限（检索语料是几十条，不是无限列表）。 */
const MAX_BATCH = 64
/** 单条文本截断长度，防止异常长文本拖慢 CPU。 */
const MAX_TEXT_CHARS = 2000

/** @type {any} */
let _llama = null
/** @type {any} */
let _model = null
/** @type {any} */
let _context = null
let _busy = false

/** 随包 embedding 目录：dev 用项目根 resources，打包后用安装目录 resources。 */
function bundledEmbeddingsDir() {
  const base = app.isPackaged
    ? process.resourcesPath
    : path.join(__dirname, '../../resources')
  return path.join(base, 'embeddings')
}

/** 在指定目录里找第一个 .gguf；找不到返回 null。抽成纯函数便于测试。 */
/** @param {any} dir @param {any} [deps] */
function findModelFileIn(dir, deps = {}) {
  const read = deps.readdirSync || fs.readdirSync
  const exists = deps.existsSync || fs.existsSync
  try {
    if (!exists(dir)) return null
    const name = read(dir).find((/** @type {string} */ f) => f.endsWith('.gguf'))
    return name ? path.join(dir, name) : null
  } catch (_) {
    return null
  }
}

/** L2 归一化：bge 要求余弦前先归一化，否则长度项污染相似度。 */
/** @param {any} vec */
function l2Normalize(vec) {
  let sum = 0
  for (const v of vec) sum += v * v
  const norm = Math.sqrt(sum)
  if (!norm) return vec.slice()
  return vec.map((/** @type {number} */ v) => v / norm)
}

/** 入参清洗：只收字符串数组，逐条去空白、限长、去空。 */
/** @param {any} input */
function sanitizeTexts(input) {
  if (!Array.isArray(input)) return []
  const out = []
  for (const item of input.slice(0, MAX_BATCH)) {
    const s = String(item == null ? '' : item).trim()
    if (s) out.push(s.slice(0, MAX_TEXT_CHARS))
  }
  return out
}

async function ensureContext() {
  const file = findModelFileIn(bundledEmbeddingsDir())
  if (!file) throw new Error('未找到 embedding 模型（resources/embeddings/*.gguf）')
  if (!_llama) {
    // node-llama-cpp 是 ESM-only 包，commonjs 主进程必须用动态 import。
    const { getLlama, LlamaLogLevel } = await import('node-llama-cpp')
    _llama = await getLlama({ skipDownload: true, logLevel: LlamaLogLevel.error })
  }
  if (!_model) _model = await _llama.loadModel({ modelPath: file })
  if (!_context) _context = await _model.createEmbeddingContext({ contextSize: 512 })
  return _context
}

/** 卸载模型与上下文（保留 getLlama 运行时；模型权重是"重"的那部分）。 */
async function disposeContext() {
  const ctx = _context
  const model = _model
  _context = null
  _model = null
  if (ctx) { try { await ctx.dispose() } catch (_) { /* 已失效 */ } }
  if (model) { try { await model.dispose() } catch (_) { /* 已失效 */ } }
}

/**
 * 计算一组文本的 L2 归一化向量。
 * @param {string[]} texts
 * @returns {Promise<{ok:boolean, vectors?:number[][], dim?:number, error?:string, busy?:boolean}>}
 */
async function embedTexts(texts) {
  if (_busy) return { ok: false, busy: true, error: '语义检索正忙，请稍候' }
  const clean = sanitizeTexts(texts)
  if (!clean.length) return { ok: false, error: '没有可向量化的文本' }
  _busy = true
  try {
    const context = await ensureContext()
    const vectors = []
    for (const text of clean) {
      const e = await context.getEmbeddingFor(text)
      vectors.push(l2Normalize(Array.from(e.vector)))
    }
    return { ok: true, vectors, dim: vectors[0] ? vectors[0].length : 0 }
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) }
  } finally {
    await disposeContext()
    _busy = false
  }
}

/** 状态：模型文件是否就位、维度、是否忙。 */
function getStatus() {
  const file = findModelFileIn(bundledEmbeddingsDir())
  return {
    available: !!file,
    file,
    busy: _busy,
    // 维度假值：只有真加载过才知道；这里只报告"就位与否"，不给错误承诺。
    dim: 512
  }
}

/**
 * 注册 IPC。assertTrusted 由调用方传入（来源校验只有一处定义）。
 * @param {{ipcMain:{handle:(channel:string, fn:Function)=>void}, assertTrusted:Function}} o
 */
function registerEmbeddingIpc({ ipcMain, assertTrusted }) {
  if (typeof assertTrusted !== 'function') {
    throw new Error('registerEmbeddingIpc 必须传入 assertTrusted（来源校验不可省）')
  }
  ipcMain.handle('embedding:status', (/** @type {any} */ event) => { assertTrusted(event); return getStatus() })
  ipcMain.handle('embedding:embed', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const texts = Array.isArray(payload && payload.texts) ? payload.texts : []
    return embedTexts(texts)
  })
}

module.exports = {
  registerEmbeddingIpc,
  embedTexts,
  getStatus,
  disposeEmbeddingContext: disposeContext,
  bundledEmbeddingsDir,
  findModelFileIn,
  l2Normalize,
  sanitizeTexts
}
