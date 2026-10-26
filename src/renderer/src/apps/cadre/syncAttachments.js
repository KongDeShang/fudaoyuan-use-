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
