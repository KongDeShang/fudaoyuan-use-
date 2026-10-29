/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const SHA256_RE = /^[0-9a-f]{64}$/i

/** @param {any} value */
function text(value) {
  return String(value == null ? '' : value).trim()
}

/** @param {any} value */
function finiteBytes(value) {
  const bytes = Number(value)
  return Number.isFinite(bytes) && bytes >= 0 ? Math.floor(bytes) : 0
}

/** @param {any} value */
function validStoredName(value) {
  const normalized = text(value).replace(/\\/g, '/')
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return ''
  if (normalized.split('/').some((part) => !part || part === '.' || part === '..')) return ''
  return normalized
}

/**
 * @param {any} input
 * @returns {Array<{ownerType:string, ownerId:string}>}
 */
function normalizeOwnerRefs(input) {
  /** @type {Array<{ownerType:string, ownerId:string}>} */
  const refs = []
  /** @type {Set<string>} */
  const seen = new Set()
  /** @param {any} ownerType @param {any} ownerId */
  const append = (ownerType, ownerId) => {
    const type = text(ownerType)
    const id = text(ownerId)
    if (!type || !id) return
    const key = `${type}/${id}`
    if (seen.has(key)) return
    seen.add(key)
    refs.push({ ownerType: type, ownerId: id })
  }
  const inputs = Array.isArray(input) ? input : [input]
  for (const item of inputs) {
    if (Array.isArray(item?.ownerRefs)) {
      for (const ref of item.ownerRefs) append(ref?.ownerType, ref?.ownerId)
    }
    append(item?.ownerType, item?.ownerId)
    append(item?.meta?.ownerType, item?.meta?.ownerId)
  }
  return refs
}

/**
 * @param {any} input
 * @returns {any|null}
 */
function normalizeManifestEntry(input) {
  if (!input || typeof input !== 'object') return null
  const sha256 = text(input.sha256).toLowerCase()
  if (!SHA256_RE.test(sha256)) return null

  const ownerRefs = normalizeOwnerRefs(input)
  if (!ownerRefs.length) return null

  const rawStoredName = text(input.storedName || input.storagePath)
  const storedName = rawStoredName ? validStoredName(rawStoredName) : ''
  if (rawStoredName && !storedName) return null

  const primary = ownerRefs[0]
  return {
    sha256,
    bytes: finiteBytes(input.bytes ?? input.size ?? input.meta?.bytes),
    name: text(input.name || input.fileName || input.meta?.name),
    ext: text(input.ext || input.meta?.ext).toLowerCase(),
    category: text(input.category || input.meta?.category),
    sensitive: input.sensitive === true || input.meta?.sensitive === true,
    ownerType: primary.ownerType,
    ownerId: primary.ownerId,
    ownerRefs,
    storedName,
    storage: storedName.startsWith('_blobs/') ? 'blob' : (storedName ? 'legacy' : 'remote')
  }
}

/**
 * @param {any} input
 * @returns {any[]}
 */
function manifestArray(input) {
  let current = input
  for (let depth = 0; depth < 4; depth += 1) {
    if (Array.isArray(current)) return current
    if (!current || typeof current !== 'object') return []
    current = current.entries ?? current.manifest
  }
  return []
}

/**
 * @param {any} input
 * @returns {any[]}
 */
function normalizeManifest(input) {
  /** @type {Map<string, any>} */
  const out = new Map()
  for (const raw of manifestArray(input)) {
    const entry = normalizeManifestEntry(raw)
    if (!entry) continue
    const existing = out.get(entry.sha256)
    if (!existing) {
      out.set(entry.sha256, entry)
      continue
    }
    const refs = normalizeOwnerRefs([existing, entry])
    out.set(entry.sha256, {
      ...existing,
      bytes: existing.bytes || entry.bytes,
      name: existing.name || entry.name,
      ext: existing.ext || entry.ext,
      category: existing.category || entry.category,
      sensitive: existing.sensitive || entry.sensitive,
      ownerType: refs[0].ownerType,
      ownerId: refs[0].ownerId,
      ownerRefs: refs,
      storedName: existing.storedName || entry.storedName,
      storage: existing.storedName ? existing.storage : entry.storage
    })
  }
  return [...out.values()]
}

/**
 * @param {any} input
 * @returns {any[]}
 */
function publicManifest(input) {
  return normalizeManifest(input).map(({ storedName, storage, ...entry }) => ({
    ...entry,
    size: entry.bytes,
    meta: {
      ownerType: entry.ownerType,
      ownerId: entry.ownerId,
      category: entry.category,
      sensitive: entry.sensitive,
      ext: entry.ext
    }
  }))
}

/**
 * @param {any} input
 * @param {{cursor?:number, limit?:number, maxBytes?:number}} [options]
 */
function pageManifest(input, options = {}) {
  const entries = publicManifest(input)
  const cursor = Math.max(0, Math.floor(Number(options.cursor) || 0))
  const limit = Math.max(1, Math.min(1000, Math.floor(Number(options.limit) || 200)))
  const maxBytes = Math.max(1024, Math.floor(Number(options.maxBytes) || 256 * 1024))
  const page = []
  let bytes = 0
  for (let index = cursor; index < entries.length; index += 1) {
    const entryBytes = new TextEncoder().encode(JSON.stringify(entries[index])).length
    if (page.length && bytes + entryBytes > maxBytes) break
    page.push(entries[index])
    bytes += entryBytes
    if (page.length >= limit) break
  }
  const nextCursor = cursor + page.length
  return {
    entries: page,
    nextCursor: nextCursor < entries.length ? nextCursor : null,
    manifestVersion: entries.length
  }
}

// 双端共享：渲染层走 ESM 命名导出；主进程 Node 22+ 的 require(esm) 取同一份命名空间。
export { SHA256_RE, normalizeOwnerRefs, normalizeManifestEntry, normalizeManifest, publicManifest, pageManifest }
