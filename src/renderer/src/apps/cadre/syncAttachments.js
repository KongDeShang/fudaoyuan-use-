/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 附件按 SHA256 去重同步（S-1 纯逻辑）。只做清单与差集，不碰网络与文件字节：
 * 同一 sha256 只传一次，远端有而本地缺的才进「待拉取」清单 —— 断点续传的语义
 * 也由它保证：重连后重新求差集，已传完的（本地已有）不再重传。
 */

import { nextMissingOffset, assembleChunked } from '@shared/attachmentChunk'

const SHA256_RE = /^[0-9a-f]{64}$/i

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v)
}

/**
 * 有效附件的清单：跳过已删除、sha256 非法，且**同 sha256 只保留一条**（同内容去重）。
 * @param {Array<any>} attachments
 * @returns {Array<{sha256:string, ownerType:string, ownerId:string, storedName:string, name:string, bytes:number, category:string, sensitive:boolean}>}
 */
export function manifestOf(attachments) {
  const seen = new Set()
  const out = []
  for (const a of Array.isArray(attachments) ? attachments : []) {
    if (!a || a.deletedAt) continue
    const sha256 = text(a.sha256).toLowerCase()
    if (!SHA256_RE.test(sha256) || seen.has(sha256)) continue
    seen.add(sha256)
    out.push({
      sha256,
      ownerType: text(a.ownerType),
      ownerId: text(a.ownerId),
      storedName: text(a.storedName),
      name: text(a.name),
      bytes: Number(a.bytes) || 0,
      category: text(a.category),
      sensitive: a.sensitive === true
    })
  }
  return out
}

/**
 * 远端有、本地缺的 sha256 清单（去重后逐 sha256 比较）。
 * @param {Array<any>} localAttachments
 * @param {Array<any>} remoteAttachments
 * @returns {string[]}
 */
export function missingSha256s(localAttachments, remoteAttachments) {
  const local = new Set(manifestOf(localAttachments).map(m => m.sha256))
  return manifestOf(remoteAttachments)
    .filter(m => !local.has(m.sha256))
    .map(m => m.sha256)
}

/**
 * 按 sha256 从清单里取条目（返回副本，调用方改不到内部引用）。
 * @param {Array<any>} manifest
 * @param {string} sha256
 */
export function findBySha256(manifest, sha256) {
  const s = text(sha256).toLowerCase()
  const hit = (Array.isArray(manifest) ? manifest : []).find(m => m && m.sha256 === s)
  return hit ? { ...hit } : null
}

/** 单块默认 1MB，与主进程 syncAttachmentStore.MAX_CHUNK_BYTES 一致。 */
const DEFAULT_CHUNK = 1024 * 1024

/**
 * 把一段 base64 解成字节（浏览器侧用 atob）。抽成回调便于单测注入。
 * @param {string} b64
 * @returns {Uint8Array}
 */
function defaultB64ToBytes(b64) {
  const bin = atob(String(b64 || ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return bytes
}

/**
 * 把字节算成小写 sha256（浏览器侧用 crypto.subtle）。抽成回调便于单测注入。
 * @param {Uint8Array} bytes
 * @returns {Promise<string>}
 */
async function defaultSha256Of(bytes) {
  const buf = await crypto.subtle.digest('SHA-256', /** @type {any} */ (bytes))
  const arr = Array.from(new Uint8Array(buf))
  return arr.map(b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * 分块拉取一个附件（含断点续传与 sha256 校验，B3-1）。
 *
 * 回调返回**归一化**形状，网络信封由调用方解掉：
 *   · stat(sha) → {ok:boolean, bytes?:number}
 *   · getChunk(sha, offset, length) → {ok:boolean, offset?:number, data?:string}（data 为 base64）
 *
 * 断点语义：某一块拉取失败 → 记下当前已收到的 offset，重试时从 nextMissingOffset
 * 接着补，不把整份重拉。拼齐后整包算 sha256，与清单里的 sha256 不一致即拒绝。
 *
 * @param {{sha256:string, stat:(sha:string)=>Promise<any>,
 *   getChunk:(sha:string, offset:number, length:number)=>Promise<any>,
 *   chunkSize?:number, maxRetries?:number,
 *   b64ToBytes?:(b64:string)=>Uint8Array, sha256Of?:(bytes:Uint8Array)=>Promise<string>}} opts
 * @returns {Promise<{ok:boolean, bytes?:Uint8Array, reason?:string}>}
 */
export async function fetchChunkedAttachment({
  sha256,
  stat,
  getChunk,
  chunkSize = DEFAULT_CHUNK,
  maxRetries = 3,
  b64ToBytes = defaultB64ToBytes,
  sha256Of = defaultSha256Of
}) {
  const target = String(sha256 || '').toLowerCase()
  if (!target) return { ok: false, reason: '缺少附件 sha256' }

  const s = await stat(target)
  const total = Number((s && s.bytes) || 0)
  if (!s || s.ok !== true || total <= 0) return { ok: false, reason: '附件不存在或大小未知' }

  const size = Math.max(1, Number(chunkSize) || DEFAULT_CHUNK)
  /** @type {Map<number, Uint8Array>} */
  const parts = new Map()

  for (let attempt = 0; attempt < Math.max(1, Number(maxRetries) || 1); attempt += 1) {
    let madeProgress = false
    let cursor = nextMissingOffset(total, new Set(parts.keys()), size)
    while (cursor !== null) {
      const want = Math.min(size, total - cursor)
      const c = await getChunk(target, cursor, want)
      if (!c || c.ok !== true || typeof c.data !== 'string') break
      const bytes = b64ToBytes(c.data)
      if (bytes.length !== want) return { ok: false, reason: '分块长度与偏移不符' }
      parts.set(Number(c.offset) || cursor, bytes)
      madeProgress = true
      cursor = nextMissingOffset(total, new Set(parts.keys()), size)
    }
    if (!madeProgress) continue

    const assembled = assembleChunked({ totalBytes: total, chunkSize: size, parts })
    if (assembled.ok && assembled.complete && assembled.buffer) {
      const digest = await sha256Of(assembled.buffer)
      if (digest && digest.toLowerCase() !== target) {
        return { ok: false, reason: '附件校验失败（sha256 不一致）' }
      }
      return { ok: true, bytes: assembled.buffer }
    }
  }
  return { ok: false, reason: '附件分块拉取未完成' }
}
