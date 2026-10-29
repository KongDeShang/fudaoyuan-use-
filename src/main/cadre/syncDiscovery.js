/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班内设备的 UDP 发现（ADR-011）：只做「在局域网里找到同类设备」。
 *
 * 发现报文不携带任何业务数据、token 或记录：只广播身份（deviceId/classId/名字/
 * 是否班长/HTTP 端口），真正的数据走 syncServer 的 HTTP，且握手时再校验 classId。
 * 收到报文先按 classId 过滤，不同班的广播直接丢弃。
 */

const MAGIC = 'EWSYNC1'
const DEFAULT_PORT = 41234
const MAX_PAYLOAD_BYTES = 2048

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v)
}

/**
 * @param {{
 *   deviceId:string, classId:string, name?:string, isMonitor?:boolean,
 *   port?:number, nonce?:string
 * }} identity
 */
function encodeDiscovery(identity) {
  const payload = {
    deviceId: text(identity && identity.deviceId),
    classId: text(identity && identity.classId),
    name: text(identity && identity.name).slice(0, 64),
    isMonitor: (identity && identity.isMonitor) === true,
    port: Number(identity && identity.port) || DEFAULT_PORT,
    nonce: text(identity && identity.nonce)
  }
  const json = JSON.stringify(payload)
  const body = Buffer.from(json, 'utf8')
  if (body.length > MAX_PAYLOAD_BYTES) return { ok: false, reason: '发现报文过大' }
  const header = Buffer.from(MAGIC, 'utf8')
  return { ok: true, buffer: Buffer.concat([header, body]) }
}

/**
 * @param {Buffer|Uint8Array} buffer
 * @param {{classId?: string}} [opts]
 */
function decodeDiscovery(buffer, opts = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  const magic = MAGIC
  if (buf.length < magic.length || buf.slice(0, magic.length).toString('utf8') !== magic) {
    return { ok: false, reason: '不是同步发现报文' }
  }
  const body = buf.slice(magic.length)
  if (body.length > MAX_PAYLOAD_BYTES) return { ok: false, reason: '发现报文过大' }
  let parsed
  try {
    parsed = JSON.parse(body.toString('utf8'))
  } catch (_) {
    return { ok: false, reason: '发现报文不是有效 JSON' }
  }
  const deviceId = text(parsed && parsed.deviceId)
  const classId = text(parsed && parsed.classId)
  if (!deviceId || !classId) return { ok: false, reason: '发现报文缺少设备或班级标识' }
  if (opts.classId && opts.classId !== classId) return { ok: false, reason: '不同班级，忽略' }
  return {
    ok: true,
    peer: {
      deviceId,
      classId,
      name: text(parsed.name).slice(0, 64),
      isMonitor: parsed.isMonitor === true,
      port: Number(parsed.port) || DEFAULT_PORT,
      nonce: text(parsed.nonce)
    }
  }
}

/**
 * HTTP 发现回退：扫描同一 /24 网段的 1–254，排除自己。
 * @param {string} address
 */
function subnetHosts(address) {
  const match = String(address || '').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!match) return []
  const octets = match.slice(1).map(Number)
  if (octets.some((part) => part < 0 || part > 255)) return []
  const prefix = `${octets[0]}.${octets[1]}.${octets[2]}`
  const self = octets[3]
  const out = []
  for (let host = 1; host <= 254; host += 1) {
    if (host !== self) out.push(`${prefix}.${host}`)
  }
  return out
}

/**
 * 可注入 socket 的发现通道。socket 需满足 dgram 最小接口：
 * `bind(port)`, `send(buf, port, addr, cb)`, `on(event, cb)`, `close()`, `address()`。
 *
 * @param {{
 *   socket: any,
 *   classId: string,
 *   identity: { deviceId:string, name?:string, isMonitor?:boolean, port?:number },
 *   port?: number,
 *   broadcastAddress?: string,
 *   onError?: (error:any)=>void,
 *   now?: ()=>string
 * }} options
 */
function createDiscovery(options) {
  const socket = options.socket
  const classId = text(options.classId)
  const port = Number(options.port) || DEFAULT_PORT
  const broadcastAddress = options.broadcastAddress || '255.255.255.255'
  const identity = options.identity
  const listeners = /** @type {Array<(peer:any, rinfo:any)=>void>} */ ([])

  function announce() {
    const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const encoded = encodeDiscovery({
      ...identity,
      classId,
      port: Number(identity.port) || port,
      nonce
    })
    if (!encoded.ok || !encoded.buffer) return { ok: false, reason: encoded.reason }
    socket.send(encoded.buffer, port, broadcastAddress, (/** @type {any} */ error) => {
      if (error && typeof options.onError === 'function') options.onError(error)
    })
    return { ok: true, nonce }
  }

  /** @param {(peer:any, rinfo:any)=>void} callback */
  function onPeer(callback) {
    listeners.push(callback)
  }

  function start() {
    socket.on('message', (/** @type {Buffer|Uint8Array} */ message, /** @type {any} */ rinfo) => {
      const decoded = decodeDiscovery(message, { classId })
      if (!decoded.ok || !decoded.peer) return
      // 不回放自己：以 deviceId 为准。
      if (decoded.peer.deviceId === identity.deviceId) return
      for (const listener of listeners) listener(decoded.peer, rinfo)
    })
    if (typeof options.onError === 'function') {
      socket.on('error', options.onError)
    }
    return new Promise((resolve, reject) => {
      try {
        if (typeof socket.setBroadcast === 'function') socket.setBroadcast(true)
        socket.bind(port, () => resolve(null))
      } catch (error) {
        if (typeof options.onError === 'function') options.onError(error)
        reject(error)
      }
    })
  }

  function stop() {
    try { socket.close() } catch (_) { /* 已关闭不算错误 */ }
  }

  return { announce, onPeer, start, stop }
}

module.exports = {
  MAGIC,
  DEFAULT_PORT,
  MAX_PAYLOAD_BYTES,
  encodeDiscovery,
  decodeDiscovery,
  subnetHosts,
  createDiscovery
}
