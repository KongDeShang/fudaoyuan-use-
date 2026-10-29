import { describe, expect, it, vi } from 'vitest'
import {
  createDiscovery, decodeDiscovery, encodeDiscovery, subnetHosts
} from '../src/main/cadre/syncDiscovery.js'

describe('UDP 发现（ADR-011）', () => {
  it('报文可编码/解码往返，且带 magic 前缀', () => {
    const encoded = encodeDiscovery({
      deviceId: 'dev-a', classId: 'cls_1', name: '班长机', isMonitor: true, port: 41234
    })
    expect(encoded.ok).toBe(true)
    const decoded = decodeDiscovery(encoded.buffer, { classId: 'cls_1' })
    expect(decoded.ok).toBe(true)
    expect(decoded.peer).toMatchObject({
      deviceId: 'dev-a', classId: 'cls_1', name: '班长机', isMonitor: true, port: 41234
    })
  })

  it('不同班级 / 非法报文 / 缺字段一律拒绝', () => {
    const ok = encodeDiscovery({ deviceId: 'dev-a', classId: 'cls_1', port: 41234 })
    expect(decodeDiscovery(ok.buffer, { classId: 'cls_2' }).ok).toBe(false)
    expect(decodeDiscovery(Buffer.from('garbage'), { classId: 'cls_1' }).ok).toBe(false)
    const noField = encodeDiscovery({ deviceId: 'dev-a', classId: '', port: 41234 })
    expect(decodeDiscovery(noField.buffer, { classId: 'cls_1' }).ok).toBe(false)
  })

  it('通道只把同班设备交给监听者，并过滤自身', () => {
    const listeners = []
    const socket = {
      setBroadcast: vi.fn(),
      on(event, cb) {
        if (event === 'message') listeners.push(cb)
      },
      send: vi.fn((buf, port, addr, cb) => cb && cb()),
      bind: vi.fn((_port, cb) => cb && cb()),
      close: vi.fn()
    }
    const discovery = createDiscovery({
      socket,
      classId: 'cls_1',
      identity: { deviceId: 'self', isMonitor: true, port: 41234 }
    })
    const seen = []
    discovery.onPeer((peer) => seen.push(peer))
    discovery.start()

    const peerMsg = encodeDiscovery({ deviceId: 'dev-b', classId: 'cls_1', name: '班委B', port: 41235 })
    const foreignMsg = encodeDiscovery({ deviceId: 'dev-c', classId: 'cls_2', port: 41235 })
    const selfMsg = encodeDiscovery({ deviceId: 'self', classId: 'cls_1', port: 41234 })
    listeners.forEach(fn => fn(peerMsg.buffer, { address: '192.168.1.9' }))
    listeners.forEach(fn => fn(foreignMsg.buffer, { address: '192.168.1.10' }))
    listeners.forEach(fn => fn(selfMsg.buffer, { address: '192.168.1.11' }))

    expect(seen).toEqual([expect.objectContaining({ deviceId: 'dev-b', name: '班委B' })])
    expect(socket.bind).toHaveBeenCalledWith(41234, expect.any(Function))
    expect(socket.setBroadcast).toHaveBeenCalledWith(true)
  })

  it('announce 发送广播并返回 nonce', () => {
    const socket = {
      setBroadcast: vi.fn(),
      on: vi.fn(),
      send: vi.fn((buf, port, addr, cb) => cb && cb()),
      bind: vi.fn((_port, cb) => cb && cb()),
      close: vi.fn()
    }
    const discovery = createDiscovery({
      socket,
      classId: 'cls_1',
      identity: { deviceId: 'self', isMonitor: false, port: 41234 }
    })
    const result = discovery.announce()
    expect(result.ok).toBe(true)
    expect(result.nonce).toBeTruthy()
    expect(socket.send).toHaveBeenCalled()
  })

  it('HTTP 发现回退只扫描本机 IPv4 /24 的其他主机', () => {
    const hosts = subnetHosts('192.168.1.9')
    expect(hosts).toHaveLength(253)
    expect(hosts).toContain('192.168.1.1')
    expect(hosts).toContain('192.168.1.254')
    expect(hosts).not.toContain('192.168.1.9')
    expect(subnetHosts('bad-address')).toEqual([])
  })
})
