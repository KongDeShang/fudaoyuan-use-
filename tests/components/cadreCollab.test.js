// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installElectronApi } from './helpers/mountView.js'

let conflictState = []
const resolveCalls = []
vi.mock('../../src/renderer/src/utils/cadreSyncBridge.js', () => ({
  cadreSyncStatus: async () => ({ ok: true, status: { running: true, address: { port: 41234 }, sessions: [], conflicts: conflictState, cursors: {}, classId: 'cls_1' } }),
  cadreSyncLocalAddress: async () => ({ ok: true, address: '192.168.1.9' }),
  cadreSyncInit: async () => ({ ok: true, status: { running: true } }),
  cadreSyncStart: async () => ({ ok: true, address: { port: 41234 } }),
  cadreSyncDiscover: async () => ({ ok: true, peers: [] }),
  cadreSyncGeneratePairCode: async () => ({ ok: true, code: '234567' }),
  cadreSyncHello: async () => ({ ok: true, body: { classId: 'cls_1' } }),
  cadreSyncPair: async () => ({ ok: true }),
  cadreSyncPull: async () => ({ ok: true, body: { operations: [] } }),
  cadreSyncPush: async () => ({ ok: true, body: { ack: [] } }),
  cadreSyncRequestNodeRole: async () => ({ ok: true, body: { request: { id: 'r1', status: 'pending' } } }),
  cadreSyncNodeRoleState: async () => ({ ok: true, body: { request: null } }),
  cadreSyncListNodeRoleRequests: async () => ({ ok: true, requests: [] }),
  cadreSyncDecideNodeRole: async () => ({ ok: true, request: { status: 'granted' } }),
  cadreSyncPrune: async () => ({ ok: true }),
  cadreSyncRevoke: async () => ({ ok: true }),
  cadreSyncSetOutbox: async () => ({ ok: true }),
  cadreSyncAdvanceCursor: async () => ({ ok: true }),
  cadreSyncConflict: async () => ({ ok: false }),
  cadreSyncResolveConflict: async (payload) => { resolveCalls.push(payload); return { ok: true } },
  cadreSyncApplyResult: async () => ({ ok: true }),
  cadreSyncListAttachments: async () => ({ ok: true, body: { entries: [] } }),
  cadreSyncGetAttachmentChunk: async () => ({ ok: false, body: {} }),
  cadreSyncDownloadBlob: async () => ({ ok: false, body: {} }),
  cadreSyncUploadBlob: async () => ({ ok: false, body: {} }),
  cadreSyncDownloadSmallBlobs: async () => ({ ok: true, files: [], failed: [] }),
  cadreSyncUploadSmallBlobs: async () => ({ ok: true, uploaded: [], failed: [] }),
  cadreSyncDiagnostics: async () => ({ ok: true, transfers: [], transferPool: { active: 0, queued: 0 }, blobs: { orphanShas: [] } }),
  cadreSyncSetAttachments: async () => ({ ok: true }),
  cadreSyncReceivedAttachments: async () => ({ ok: true, entries: [] }),
  onCadreSyncIncoming: () => () => {},
  onCadreBlobProgress: () => () => {},
  onCadreBlobReceived: () => () => {}
}))

// C-6/C-9/C-11：班内协作页（不依赖真实 Electron）。
import CadreCollab from '../../src/renderer/src/apps/cadre/CadreCollab.vue'

/** 模块级 state：vi.mock 工厂被提升，不能引用函数内变量。 */
let state = null
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))

function mountCollab({ isMonitor = true, name = '机械2401班' } = {}) {
  state = {
    settings: {
      userName: '张三',
      cadreWorkspace: { name, classId: 'cls_1', source: 'real', isMonitor, profile: { name: '张三', position: '班长' } }
    },
    students: [],
    attachments: [],
    logs: [],
    talks: [{ id: 't1', content: '本机内容', revision: 1 }],
    markDirty: () => {}
  }
  const mutations = {
    outbox: () => [],
    changeLog: () => [],
    updateRecord: vi.fn(async (input) => ({ ok: true, record: { ...input, revision: (input.expectedRevision || 0) + 1 } }))
  }
  state.mutations = mutations
  installElectronApi()
  return mount(CadreCollab, {
    global: appGlobal(),
    stubs: {
      'el-dialog': { template: '<div><slot /></div>' },
      teleport: true
    }
  })
}

describe('CadreCollab 班内协作页', () => {
  it('主节点空态显示三步指引与生成加入码按钮', async () => {
    const w = mountCollab({ isMonitor: true })
    await w.vm.$nextTick()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(w.text()).toContain('主节点这样开始')
    expect(w.text()).toContain('生成 6 位加入码')
    expect(w.text()).toContain('本机地址（同一 WiFi 下）')
  })

  it('班委空态显示三步指引，不出现生成加入码', async () => {
    const w = mountCollab({ isMonitor: false })
    await w.vm.$nextTick()
    expect(w.text()).toContain('副节点这样开始')
    expect(w.text()).toContain('找到同班电脑')
    expect(w.text()).not.toContain('生成 6 位加入码')
  })

  it('右上角保留「怎么用」与「交接导出」两个图标入口', async () => {
    const w = mountCollab()
    await w.vm.$nextTick()
    expect(w.findAll('button[aria-label="怎么用"]').length).toBe(1)
    expect(w.findAll('button[aria-label="交接导出"]').length).toBe(1)
    w.unmount()
  })

  it('R2-1：冲突台账显示双方值，保留本机/保留对方分别留痕', async () => {
    conflictState = [{
      id: 'c1', status: 'open', collection: 'talks', recordId: 't1', field: 'content',
      local: { content: '本机内容' }, remote: { content: '对方内容' }
    }]
    resolveCalls.length = 0
    const w = mountCollab()
    await w.vm.$nextTick()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(w.text()).toContain('两台设备改了同一条')
    expect(w.text()).toContain('本机内容')
    expect(w.text()).toContain('对方内容')

    const buttons = w.findAll('.collab__conflict-actions .el-button')
    await buttons[0].trigger('click') // 保留本机
    await w.vm.$nextTick()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(resolveCalls.some(c => c.id === 'c1' && c.resolution === 'local')).toBe(true)

    await buttons[1].trigger('click') // 保留对方
    await w.vm.$nextTick()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(resolveCalls.some(c => c.id === 'c1' && c.resolution === 'remote')).toBe(true)
    const updates = state.mutations.updateRecord.mock.calls
    expect(updates.some(u => u[0].collection === 'talks' && u[0].patch.content === '对方内容')).toBe(true)
    w.unmount()
  })
})
