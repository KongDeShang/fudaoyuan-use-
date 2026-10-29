/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 附件分块断点续传的纯逻辑（B3-1）。
 *
 * 只算「怎么切块、怎么拼、断了从哪接着拉」，不碰网络与文件字节。
 * 主进程（syncServer/syncAttachmentStore）与渲染层（同步中心分块下载）
 * 共用这一份，避免「切块规则」在两端各写一份后悄悄漂移。
 *
 * 说明：本文件是 CommonJS —— 项目 package.json 为 type=commonjs，
 * 主进程 require、构建脚本 require 都要用它；渲染层经 Vite 的 CJS 互操作 import。
 */

/**
 * 把 totalBytes 切成 [offset, length] 的连续区间，最后一块不满 chunkSize。
 * @param {number} totalBytes
 * @param {number} chunkSize
 * @returns {Array<{offset:number, length:number}>}
 */
function chunkOffsets(totalBytes, chunkSize = 1024 * 1024) {
  const total = Math.max(0, Number(totalBytes) || 0)
  const size = Math.max(1, Number(chunkSize) || 1)
  const out = []
  for (let offset = 0; offset < total; offset += size) {
    out.push({ offset, length: Math.min(size, total - offset) })
  }
  return out
}

/**
 * 断点游标：给定已收到的 offset 集合，返回下一个还缺的 offset（按升序补）。
 * 全齐返回 null。
 * @param {number} totalBytes
 * @param {Set<number>} received
 * @param {number} chunkSize
 * @returns {number|null}
 */
function nextMissingOffset(totalBytes, received, chunkSize = 1024 * 1024) {
  const have = received instanceof Set ? received : new Set(received)
  for (const { offset } of chunkOffsets(totalBytes, chunkSize)) {
    if (!have.has(offset)) return offset
  }
  return null
}

/**
 * 把若干 Uint8Array 拼成一个新 Uint8Array。不用 Buffer.concat ——
 * 渲染层（浏览器）没有 Buffer 全局，这份共享逻辑必须在两端都能跑。
 * @param {Uint8Array[]} parts
 * @returns {Uint8Array}
 */
function concatBytes(parts) {
  let total = 0
  for (const p of parts) total += p.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

/**
 * 校验并拼装已收到的分块。缺块 / 重复 / 越界都算失败，不产出半截文件。
 * @param {{totalBytes:number, chunkSize?:number, parts:Map<number, Uint8Array>}} input
 * @returns {{ok:boolean, complete:boolean, bytes?:number, buffer?:Uint8Array}}
 */
function assembleChunked({ totalBytes, chunkSize = 1024 * 1024, parts }) {
  const total = Math.max(0, Number(totalBytes) || 0)
  const size = Math.max(1, Number(chunkSize) || 1)
  const map = parts instanceof Map ? parts : new Map()
  const offsets = chunkOffsets(total, size)
  const bufs = []
  for (const { offset, length } of offsets) {
    const buf = map.get(offset)
    if (!buf) return { ok: false, complete: false }
    if (buf.length !== length) return { ok: false, complete: false }
    bufs.push(buf)
  }
  if (map.size !== offsets.length) return { ok: false, complete: false }
  return { ok: true, complete: true, bytes: total, buffer: concatBytes(bufs) }
}

// 双端共享：渲染层走 ESM 命名导出；主进程 Node 22+ 的 require(esm) 取同一份命名空间。
export { chunkOffsets, nextMissingOffset, assembleChunked }
