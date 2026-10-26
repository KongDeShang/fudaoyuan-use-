import { describe, expect, it } from 'vitest'
import dgram from 'node:dgram'
import { decodeDiscovery, encodeDiscovery } from '../src/main/cadre/syncDiscovery.js'

/**
 * UDP 发现的真实 socket 收发（S-4 补缺）：回环单播，验证报文经真实 datagram
 * 往返后仍能被解析（编解码已在 syncDiscovery.test.js 覆盖，这里钉住「真网络也能过」）。
 */

function bindLoopback() {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4')
    socket.bind(0, '127.0.0.1', () => resolve(socket))
  })
}

describe('UDP 发现真实 socket 往返', () => {
  it('encode → send → receive → decode 同班设备能解析', async () => {
    const receiver = await bindLoopback()
    const sender = await bindLoopback()
    const port = receiver.address().port

    const received = new Promise((resolve) => {
      receiver.once('message', (msg) => resolve(msg))
    })

    const encoded = encodeDiscovery({ deviceId: 'dev-a', classId: 'cls_1', name: '班长机', port: 41234 })
    sender.send(encoded.buffer, port, '127.0.0.1')

    const decoded = decodeDiscovery(await received, { classId: 'cls_1' })
    expect(decoded.ok).toBe(true)
    expect(decoded.peer).toMatchObject({ deviceId: 'dev-a', classId: 'cls_1', name: '班长机' })

    sender.close()
    receiver.close()
  })
})
