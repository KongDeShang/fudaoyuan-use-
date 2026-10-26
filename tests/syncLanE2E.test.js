import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRuntime } from '../src/main/cadre/syncRuntime.js'
import { pairWith, pullFrom, pushTo } from '../src/main/cadre/syncClient.js'

/**
 * 班内同步的多设备集成测试（ADR-011）：用**真实 HTTP + 回环地址**起多个
 * 运行时，验证配对、增量推送/拉取、游标、撤销即时生效与越界拒绝。
 * 不依赖 UDP 广播（测试环境不可靠），传输层本身走真 socket。
 */

const runtimes = []
const dirs = []

function makeRuntime(deviceId) {
  const dir = mkdtempSync(join(tmpdir(), 'ew-sync-e2e-'))
  dirs.push(dir)
  const runtime = createSyncRuntime({ dir, deviceId })
  runtimes.push(runtime)
  return runtime
}

async function startOn(runtime, classId, name, isMonitor) {
  runtime.init({ classId, name, isMonitor })
  const started = await runtime.start(0)
  if (!started.ok) throw new Error(started.reason || '启动失败')
  return started.address.port
}

afterAll(async () => {
  for (const runtime of runtimes) await runtime.stop()
  for (const dir of dirs) {
    try { rmSync(dir, { recursive: true, force: true }) } catch (_) { /* 清理尽力而为 */ }
  }
})

describe('班内同步多设备集成（真实 HTTP 传输）', () => {
  it('配对 → 增量推送 → 拉取 → 游标推进，三台设备一致', async () => {
    const hub = makeRuntime('hub')
    const hubPort = await startOn(hub, 'cls_1', '班长机', true)
    const { code } = hub.generatePairCodeNow()

    // 节点 A、B 分别配对到班长
    for (const device of [['node-a', '班委A'], ['node-b', '班委B']]) {
      const node = makeRuntime(device[0])
      const nodePort = await startOn(node, 'cls_1', device[1], false)
      const paired = await pairWith({
        host: '127.0.0.1',
        port: hubPort,
        payload: { deviceId: device[0], classId: 'cls_1', name: device[1], isMonitor: false, pairCode: code }
      })
      expect(paired.ok).toBe(true)
      node.store.putSession({
        deviceId: 'hub',
        classId: 'cls_1',
        token: paired.body.token,
        isMonitor: true,
        name: '班长机'
      })
      void nodePort
    }

    const nodeA = runtimes.find(r => r.getIdentity().deviceId === 'node-a')
    const nodeB = runtimes.find(r => r.getIdentity().deviceId === 'node-b')
    const tokenA = nodeA.store.getSession('hub').token
    const tokenB = nodeB.store.getSession('hub').token

    // A 推两条给班长
    const pushed = await pushTo({
      host: '127.0.0.1', port: hubPort,
      payload: {
        deviceId: 'node-a', classId: 'cls_1', token: tokenA,
        operations: [
          { operationId: 'op-1', deviceId: 'node-a', sequence: 1, collection: 'students', recordId: 's1', action: 'create', record: { id: 's1', name: '张三' }, revision: 1 },
          { operationId: 'op-2', deviceId: 'node-a', sequence: 2, collection: 'students', recordId: 's1', action: 'update', fields: { name: '张三丰' }, revision: 2 }
        ]
      }
    })
    expect(pushed.ok).toBe(true)
    expect(pushed.body.applied).toBe(2)
    expect(pushed.body.ack).toEqual(['op-1', 'op-2'])

    // 班长游标已推进到 node-a 的 sequence=2
    expect(hub.store.getCursor('node-a').sequence).toBe(2)

    // B 按「尚未收到任何 node-a 的操作」游标向班长拉取，应拿到 A 的两条
    const pulled = await pullFrom({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-b', classId: 'cls_1', token: tokenB, cursors: {} }
    })
    expect(pulled.ok).toBe(true)
    expect(pulled.body.operations.map(o => o.operationId)).toEqual(['op-1', 'op-2'])

    // 推进 B 的游标后，再拉只拿增量
    nodeB.store.advanceCursor('node-a', 2)
    const pulledAgain = await pullFrom({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-b', classId: 'cls_1', token: tokenB, cursors: nodeB.store.snapshot().cursors }
    })
    expect(pulledAgain.body.operations).toHaveLength(0)
  })

  it('外班设备不能配对；撤销后下一次请求即被拒', async () => {
    const hub = makeRuntime('hub2')
    const hubPort = await startOn(hub, 'cls_1', '班长机', true)
    const { code } = hub.generatePairCodeNow()

    // 异班配对：班级不一致 → 拒绝
    const foreign = await pairWith({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'rogue', classId: 'cls_2', name: '别的班', isMonitor: false, pairCode: code }
    })
    expect(foreign.ok).toBe(false)
    expect(foreign.status).toBe(401)

    // 正常配对一台，然后班长撤销它
    const node = makeRuntime('node-c')
    await startOn(node, 'cls_1', '班委C', false)
    const paired = await pairWith({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-c', classId: 'cls_1', name: '班委C', isMonitor: false, pairCode: code }
    })
    expect(paired.ok).toBe(true)
    node.store.putSession({ deviceId: 'hub', classId: 'cls_1', token: paired.body.token, isMonitor: true, name: '班长机' })

    const okPush = await pushTo({
      host: '127.0.0.1', port: hubPort,
      payload: {
        deviceId: 'node-c', classId: 'cls_1', token: paired.body.token,
        operations: [{ operationId: 'op-c', deviceId: 'node-c', sequence: 1, collection: 'students', recordId: 's9', action: 'create', record: { id: 's9', name: '王五' }, revision: 1 }]
      }
    })
    expect(okPush.ok).toBe(true)

    hub.store.revokeSession('node-c')
    const denied = await pushTo({
      host: '127.0.0.1', port: hubPort,
      payload: {
        deviceId: 'node-c', classId: 'cls_1', token: paired.body.token,
        operations: [{ operationId: 'op-c2', deviceId: 'node-c', sequence: 2, collection: 'students', recordId: 's9', action: 'update', fields: { name: '王五丰' }, revision: 2 }]
      }
    })
    expect(denied.ok).toBe(false)
    expect(denied.status).toBe(401)
  })
})
