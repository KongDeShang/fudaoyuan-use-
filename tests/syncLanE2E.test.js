import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRuntime } from '../src/main/cadre/syncRuntime.js'
import { pairWith, hello, pullFrom, pushTo, requestNodeRole, getNodeRoleState } from '../src/main/cadre/syncClient.js'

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

    // 节点 A、B 分别配对到班长（C-10：加入码单次使用，每台要一个新码）。
    for (const device of [['node-a', '班委A'], ['node-b', '班委B']]) {
      const node = makeRuntime(device[0])
      const nodePort = await startOn(node, 'cls_1', device[1], false)
      const { code: nodeCode } = hub.generatePairCodeNow()
      const paired = await pairWith({
        host: '127.0.0.1',
        port: hubPort,
        payload: { deviceId: device[0], classId: 'cls_1', name: device[1], isMonitor: false, pairCode: nodeCode }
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

    // S-2 起「推送」不再推进游标：`cursors[deviceId]` 是**本机拉取**某个对端的位点，
    // 与"对端把操作推给我"是两件事（推进了反而会让本机拉取时跳过真实增量）。
    // 这里要验的是"班长确实收下了这两条"，判据是操作日志，不是游标。
    expect(hub.store.getCursor('node-a').sequence).toBe(0)
    expect(hub.store.operationsSince({})).toHaveLength(2)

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

  it('D-1：普通班委经 hello + 配对码加入，拿到中枢 classId', async () => {
    const hub = makeRuntime('hub-join')
    const hubPort = await startOn(hub, 'cls_join', '班长机', true)
    const { code } = hub.generatePairCodeNow()

    // 入班前不知道班级：空 classId 打招呼，拿回中枢 classId 与身份。
    const greeted = await hello({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-join', classId: '' }
    })
    expect(greeted.ok).toBe(true)
    expect(greeted.body.classId).toBe('cls_join')
    expect(greeted.body.peer.isMonitor).toBe(true)

    const node = makeRuntime('node-join')
    const paired = await pairWith({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-join', classId: greeted.body.classId, name: '班委D', isMonitor: false, pairCode: code }
    })
    expect(paired.ok).toBe(true)
    expect(paired.body.hub.classId).toBe('cls_join')

    // 渲染层随后用 hello 拿到的 classId 绑定本地工作区（模拟 Setup → 建工作区）。
    const bound = node.init({ classId: greeted.body.classId, name: '机械2401班', isMonitor: false })
    expect(bound.ok).toBe(true)
    expect(node.getClassId()).toBe('cls_join')

    // 中枢侧应已为入班设备建立会话（D-5 会在后续批次收紧配对码单次使用）。
    expect(hub.store.getSession('node-join')).toMatchObject({ isMonitor: false, classId: 'cls_join' })

    // C-10：加入码单次使用——同一个码再来一次必须失败。
    const again = await pairWith({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-join2', classId: 'cls_join', name: '班委E', isMonitor: false, pairCode: code }
    })
    expect(again.ok).toBe(false)
  })

  it('D-2：后加入的第三台设备能从班长日志补齐全历史（不再只给待发队列）', async () => {
    const hub = makeRuntime('hub-log')
    const hubPort = await startOn(hub, 'cls_log', '班长机', true)
    const { code } = hub.generatePairCodeNow()

    // A 先入班并推两条。
    const a = makeRuntime('node-log-a')
    await startOn(a, 'cls_log', '班委A', false)
    const pairedA = await pairWith({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-log-a', classId: 'cls_log', name: '班委A', isMonitor: false, pairCode: code }
    })
    expect(pairedA.ok).toBe(true)
    const pushed = await pushTo({
      host: '127.0.0.1', port: hubPort,
      payload: {
        deviceId: 'node-log-a', classId: 'cls_log', token: pairedA.body.token,
        operations: [
          { operationId: 'log-1', deviceId: 'node-log-a', sequence: 1, collection: 'students', recordId: 's1', action: 'create', record: { id: 's1', name: '张三' }, revision: 1 },
          { operationId: 'log-2', deviceId: 'node-log-a', sequence: 2, collection: 'students', recordId: 's2', action: 'create', record: { id: 's2', name: '李四' }, revision: 1 }
        ]
      }
    })
    expect(pushed.ok).toBe(true)

    // B 此时才入班：配对后按空游标拉取，应拿到 A 的两条。
    const code2 = hub.generatePairCodeNow()
    const pairedB = await pairWith({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-log-b', classId: 'cls_log', name: '班委B', isMonitor: false, pairCode: code2.code }
    })
    expect(pairedB.ok).toBe(true)
    const pulled = await pullFrom({
      host: '127.0.0.1', port: hubPort,
      payload: { deviceId: 'node-log-b', classId: 'cls_log', token: pairedB.body.token, cursors: {} }
    })
    expect(pulled.ok).toBe(true)
    expect(pulled.body.operations.map((/** @type {any} */ op) => op.operationId).sort())
      .toEqual(['log-1', 'log-2'])
  })

  it('D-2：应用失败不落日志、不推游标；重试成功后数据完整', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-sync-flaky-'))
    dirs.push(dir)
    let attempts = 0
    const hub = createSyncRuntime({
      dir,
      deviceId: 'hub-flaky',
      applyOperations: async (operations) => {
        attempts += 1
        if (attempts === 1) return { ok: false, reason: '模拟渲染层应用失败' }
        return { ok: true, applied: operations.length, operationIds: operations.map((/** @type {any} */ op) => op.operationId), conflicts: [] }
      }
    })
    runtimes.push(hub)
    hub.init({ classId: 'cls_flaky', name: '班长机', isMonitor: true })
    const started = await hub.start(0)
    const port = started.address.port
    const { code } = hub.generatePairCodeNow()
    const paired = await pairWith({
      host: '127.0.0.1', port,
      payload: { deviceId: 'node-flaky', classId: 'cls_flaky', name: '班委F', isMonitor: false, pairCode: code }
    })
    expect(paired.ok).toBe(true)

    const ops = [{ operationId: 'flaky-1', deviceId: 'node-flaky', sequence: 1, collection: 'students', recordId: 's1', action: 'create', record: { id: 's1', name: '张三' }, revision: 1 }]
    // 第一次失败：不落日志、不推游标。
    const first = await pushTo({ host: '127.0.0.1', port, payload: { deviceId: 'node-flaky', classId: 'cls_flaky', token: paired.body.token, operations: ops } })
    expect(first.ok).toBe(true)
    expect(hub.store.operationsSince({})).toHaveLength(0)
    expect(hub.store.getCursor('node-flaky').sequence).toBe(0)

    // 重试成功：日志到位、拉取能拿到；游标仍由**拉取方**推进（S-2），不因推送而变。
    const second = await pushTo({ host: '127.0.0.1', port, payload: { deviceId: 'node-flaky', classId: 'cls_flaky', token: paired.body.token, operations: ops } })
    expect(second.ok).toBe(true)
    expect(second.body.applied).toBe(1)
    expect(hub.store.operationsSince({})).toHaveLength(1)
    expect(hub.store.getCursor('node-flaky').sequence).toBe(0)
  })

  it('主节点接管：副节点申请 → 主节点确认 → 申请方会话转主节点', async () => {
    const hub = makeRuntime('hub-role')
    const port = await startOn(hub, 'cls_role', '主节点机', true)
    const node = makeRuntime('node-role')
    await startOn(node, 'cls_role', '副节点A', false)

    const { code } = hub.generatePairCodeNow()
    const paired = await pairWith({
      host: '127.0.0.1', port,
      payload: { deviceId: 'node-role', classId: 'cls_role', name: '副节点A', isMonitor: false, pairCode: code }
    })
    expect(paired.ok).toBe(true)
    node.store.putSession({ deviceId: 'hub-role', classId: 'cls_role', token: paired.body.token, isMonitor: true, name: '主节点机' })
    const token = node.store.getSession('hub-role').token

    const requested = await requestNodeRole({
      host: '127.0.0.1', port,
      payload: { deviceId: 'node-role', classId: 'cls_role', token, name: '副节点A' }
    })
    expect(requested.ok).toBe(true)
    expect(requested.body.request.status).toBe('pending')

    const decided = hub.decideNodeRoleRequest(requested.body.request.id, 'granted', 'hub-role')
    expect(decided.ok).toBe(true)
    expect(hub.store.getSession('node-role').isMonitor).toBe(true)

    const state = await getNodeRoleState({
      host: '127.0.0.1', port,
      payload: { deviceId: 'node-role', classId: 'cls_role', token }
    })
    expect(state.ok).toBe(true)
    expect(state.body.request.status).toBe('granted')
  })
})
