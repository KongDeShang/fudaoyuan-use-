/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 通用 JSONL 落盘器（诊断日志的地基）。
 *
 * 为什么是 JSONL 而不是一份大 JSON：
 *   · 崩溃/断电时最后一行可能写坏，JSONL 只坏最后一行，整份 JSON 会整份读不出来；
 *   · 追加是 O(1)，不需要"读全量 → 改 → 写全量"；
 *   · 人可以 `tail` 着看，也可以把末几行直接贴给开发者。
 *
 * 约定：
 *   · 所有写入串行（queue），一次启动内不会出现两行交错；
 *   · 超过 maxBytes 就整份改名成 `.previous.jsonl`（只留一代）；
 *   · 写失败**不抛**——诊断是尽力而为，不能反过来把业务流程打断；
 *     失败的次数留在 health() 里，导出时能看出"日志本身坏了"。
 */

const defaultFs = require('node:fs/promises')
const defaultPath = require('node:path')

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024

/**
 * @param {{directory: string, fileName: string, maxBytes?: number, fs?: any, path?: any, mode?: number}} options
 */
function createJsonlLog(options) {
  const opts = /** @type {Record<string, any>} */ (options || {})
  const io = opts.fs || defaultFs
  const pathImpl = opts.path || defaultPath
  const directory = pathImpl.resolve(String(opts.directory || process.cwd()))
  const fileName = String(opts.fileName || 'diagnostics.jsonl')
  const filePath = pathImpl.join(directory, fileName)
  const previousPath = pathImpl.join(directory, fileName.replace(/\.jsonl$/i, '') + '.previous.jsonl')
  const maxBytes = Math.max(64 * 1024, Number(opts.maxBytes) || DEFAULT_MAX_BYTES)
  const mode = Number(opts.mode) || 0o600

  let queue = Promise.resolve()
  let failures = 0
  let lastError = ''

  async function ensure() {
    await io.mkdir(directory, { recursive: true })
    return { directory, file: filePath }
  }

  /** @param {number} extraBytes */
  async function rotateIfNeeded(extraBytes) {
    let size = 0
    try {
      size = Number((await io.stat(filePath)).size || 0)
    } catch (_) {
      // 文件还不存在：按 0 处理，不需要再赋一次
    }
    if (size + extraBytes <= maxBytes) return
    await io.rm(previousPath, { force: true }).catch(() => {})
    await io.rename(filePath, previousPath).catch(() => {})
  }

  /**
   * 追加一行（自动 JSON 序列化）。
   * @param {any} value
   * @param {{prefix?: Record<string, any>}} [extra]
   */
  function append(value, extra) {
    const line = `${JSON.stringify({ ...(extra && extra.prefix ? extra.prefix : {}), ...value })}\n`
    queue = queue
      .then(async () => {
        await ensure()
        await rotateIfNeeded(Buffer.byteLength(line))
        await io.appendFile(filePath, line, { encoding: 'utf8', mode })
      })
      .catch((error) => {
        failures += 1
        lastError = String((error && (error.code || error.message)) || 'JSONL_APPEND_FAILED')
      })
    return queue
  }

  /** 直接追加已拼好的行（调用方保证是单行 JSON） */
  /** @param {string} line */
  function appendLine(line) {
    const value = String(line || '').replace(/\r?\n/g, '')
    if (!value) return Promise.resolve()
    return append(JSON.parse(value))
  }

  async function readLines() {
    try {
      const raw = await io.readFile(filePath, 'utf8')
      return raw.split(/\r?\n/).filter(Boolean)
    } catch (error) {
      if (error && error.code === 'ENOENT') return []
      failures += 1
      lastError = String(error && (error.code || error.message))
      return []
    }
  }

  /** 读回并解析（坏行跳过，不抛） */
  async function read() {
    const lines = await readLines()
    const out = []
    for (const line of lines) {
      try {
        out.push(JSON.parse(line))
      } catch (_) {
        // 最后一行可能因为断电写了一半 —— 跳过即可
      }
    }
    return out
  }

  async function clear() {
    await flush()
    try {
      await io.rm(filePath, { force: true })
    } catch (_) {
      // 删不掉就算了，下一次追加会继续写
    }
    return true
  }

  function flush() {
    return queue.then(() => ({ ok: !lastError, error: lastError }))
  }

  return {
    append,
    appendLine,
    read,
    readLines,
    clear,
    flush,
    ensure,
    location: () => ({ directory, file: filePath, previous: previousPath, maxBytes }),
    health: () => ({ failures, lastError })
  }
}

module.exports = { createJsonlLog, DEFAULT_MAX_BYTES }
