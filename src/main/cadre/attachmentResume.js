/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 附件分块断点续传的纯逻辑（B3-1）。
 *
 * 只算「怎么切块、怎么拼、断了从哪接着拉」，不碰网络与文件字节：
 * 网络层负责按这里给的 offset 请求分块、把收到的块记进 Map，重连后调
 * nextMissingOffset 拿游标继续。拼装由 assembleChunked 收口。
 */

/**
 * 把 totalBytes 切成 [offset, length] 的连续区间，最后一块不满 chunkSize。
 * @param {number} totalBytes
 * @param {number} chunkSize
 * @returns {Array<{offset:number, length:number}>}
 */
export function chunkOffsets(totalBytes, chunkSize = 1024 * 1024) {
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
export function nextMissingOffset(totalBytes, received, chunkSize = 1024 * 1024) {
  const have = received instanceof Set ? received : new Set(received)
  for (const { offset } of chunkOffsets(totalBytes, chunkSize)) {
    if (!have.has(offset)) return offset
  }
  return null
}

/**
 * 校验并拼装已收到的分块。缺块 / 重复 / 越界都算失败，不产出半截文件。
 * @param {{totalBytes:number, chunkSize?:number, parts:Map<number, Uint8Array>}} input
 * @returns {{ok:boolean, complete:boolean, bytes?:number, buffer?:Uint8Array}}
 */
export function assembleChunked({ totalBytes, chunkSize = 1024 * 1024, parts }) {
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
  return { ok: true, complete: true, bytes: total, buffer: Buffer.concat(bufs) }
}
