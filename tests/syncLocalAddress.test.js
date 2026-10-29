import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { listPrivateIPv4 } = require('../src/main/cadre/syncIpc.js')

describe('局域网地址选择', () => {
  it('过滤公网、回环与无效地址，并优先真实网卡', () => {
    const addresses = listPrivateIPv4({
      'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.23.0.1' }],
      Ethernet: [{ family: 'IPv4', internal: false, address: '192.168.1.9' }],
      Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
      Public: [{ family: 'IPv4', internal: false, address: '8.8.8.8' }]
    })
    expect(addresses).toEqual([
      { name: 'Ethernet', address: '192.168.1.9' },
      { name: 'vEthernet (WSL)', address: '172.23.0.1' }
    ])
  })

  it('IPv6 与 malformed 项不会进入候选', () => {
    expect(listPrivateIPv4({
      'Wi-Fi': [
        { family: 'IPv6', internal: false, address: 'fe80::1' },
        null,
        { family: 'IPv4', internal: false, address: '10.0.0.8' }
      ]
    })).toEqual([{ name: 'Wi-Fi', address: '10.0.0.8' }])
  })
})
