/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="sync">
    <div v-if="!hasWorkspace" class="sync__empty">请先创建班级工作区，再使用班内同步。</div>

    <template v-else>
      <section class="sync__bar">
        <div class="sync__who">
          <span class="sync__name">{{ workspace.name }}</span>
          <el-tag :type="isMonitor ? 'primary' : 'info'" effect="plain" size="small">
            {{ isMonitor ? '班长节点' : '普通班委' }}
          </el-tag>
        </div>
        <div class="sync__actions">
          <el-button :loading="syncing" type="primary" @click="syncNow()">立即同步</el-button>
          <el-button :disabled="!isMonitor" @click="openPairCode">生成配对码</el-button>
          <el-button @click="discover()">发现同班设备</el-button>
        </div>
      </section>

      <!-- DM-6：包含演示数据时同步不可用——入口禁用，主进程同样拒绝。 -->
      <el-alert
        v-if="isDemoWorkspace"
        title="本班包含演示数据，暂不参与班内同步"
        description="可以正常使用各页面与 Excel/CSV 导出；正式交接包与班内同步暂不可用。"
        type="info"
        :closable="false"
        show-icon
        class="sync__demo-alert"
      />

      <el-tabs v-model="tab">
        <el-tab-pane label="同步状态" name="status">
          <CadreSyncDiff
            :running="running"
            :status="status"
            :peers="peers"
            :pending="pendingCount"
            :last-result="lastResult"
            :monitor="isMonitor"
            :pair-code="pairCode"
            @toggle-monitor="toggleMonitor"
            @revoke="revokeDevice"
            @sync="syncNow"
          />
        </el-tab-pane>
        <el-tab-pane label="本班冲突" name="conflicts">
          <CadreConflictResolver :conflicts="status?.conflicts || []" @resolve="resolveConflict" />
        </el-tab-pane>
        <el-tab-pane label="上交 / 接收" name="handoff">
          <CadreHandoffCenter :workspace="workspace" />
        </el-tab-pane>
      </el-tabs>

      <section class="sync__manual">
        <p class="sync__manual-title">手动连接同班设备</p>
        <div class="sync__manual-row">
          <el-input v-model="manualHost" placeholder="对方局域网地址，如 192.168.1.9" style="width: 240px" />
          <el-input v-model="manualPort" placeholder="端口" style="width: 110px" />
          <el-input v-model="joinCode" placeholder="对方显示的 6 位配对码" style="width: 150px" />
          <el-button :loading="joining" :disabled="!manualHost || !joinCode" @click="joinPeer">连接并配对</el-button>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { useTierStore } from '../../features/tierStore'
import { useCadreWorkspace } from './cadreWorkspace'
import { ensureSyncIncoming } from './syncIncomingService'
import { updateSyncSignal } from './syncStatusSignal'
import {
  applyIncomingOperations, buildConflictResolution, buildWireOperations,
  detectLocalConflicts, maxSequenceByDevice
} from './cadreSync'
import { manifestOf, missingSha256s, fetchChunkedAttachment } from './syncAttachments'
import {
  cadreSyncAdvanceCursor, cadreSyncConflict, cadreSyncDiscover, cadreSyncGeneratePairCode,
  cadreSyncInit, cadreSyncPair, cadreSyncPull, cadreSyncPush, cadreSyncResolveConflict,
  cadreSyncSetOutbox, cadreSyncSetAttachments, cadreSyncListAttachments, cadreSyncGetAttachment,
  cadreSyncStatAttachment, cadreSyncGetAttachmentChunk,
  cadreSyncStart, cadreSyncStatus, cadreSyncRevoke, cadreSyncPrune
} from '../../utils/cadreSyncBridge'
import { addAttachmentFile } from '../../utils/ebridge'
import { uid } from '../../utils/dates'
import CadreSyncDiff from './CadreSyncDiff.vue'
import CadreConflictResolver from './CadreConflictResolver.vue'
import CadreHandoffCenter from './CadreHandoffCenter.vue'

const store = useAppStore()
const tier = useTierStore()
const { workspace, hasWorkspace, setMonitor } = useCadreWorkspace(store)

const tab = ref('status')
const running = ref(false)
const status = ref(null)
const peers = ref([])
const pairCode = ref('')
const manualHost = ref('')
const manualPort = ref('')
const joinCode = ref('')
const joining = ref(false)
const syncing = ref(false)
const lastResult = ref('')

const deviceId = computed(() => tier.trialInfo?.deviceId || 'local-device')
const classId = computed(() => String(workspace.value?.classId || ''))
const isMonitor = computed(() => workspace.value?.isMonitor === true)
const isDemoWorkspace = computed(() => workspace.value?.source === 'demo')
const deviceName = computed(() => String(store.settings?.userName || '本机'))
const pendingCount = computed(() => (store.mutations?.outbox?.() || []).filter(o => o.status === 'pending').length)

async function refreshStatus() {
  const result = await cadreSyncStatus()
  if (result.ok && result.status) status.value = result.status
  // D-3：同步状态同步到顶栏信号（离开本页仍可见）。
  updateSyncSignal(status.value, pendingCount.value)
}

async function refreshOutbox() {
  await cadreSyncSetOutbox(buildWireOperations(store, deviceId.value))
}

async function receiveIncoming(operations, sourceDeviceId) {
  const { toApply, conflicts } = detectLocalConflicts(store, operations, sourceDeviceId)
  for (const conflict of conflicts) {
    const enqueued = await cadreSyncConflict(conflict)
    // 班长权威（ADR-011）：班长节点上的冲突以本机为准，直接裁定为 local。
    if (isMonitor.value && enqueued.ok && enqueued.conflict) {
      await cadreSyncResolveConflict({ id: enqueued.conflict.id, resolution: 'local' })
    }
  }
  const applied = applyIncomingOperations(store, toApply, sourceDeviceId)
  // D-2：只有 applyBatch 真的成功才推进游标，且只推已应用的操作——失败重试不丢操作。
  if (applied.ok) {
    const byDevice = maxSequenceByDevice(toApply)
    for (const [dev, sequence] of Object.entries(byDevice)) {
      await cadreSyncAdvanceCursor({ remoteDeviceId: dev, sequence })
    }
  }
  await refreshStatus()
  if (conflicts.length) {
    lastResult.value = `收到 ${operations.length} 条，其中 ${conflicts.length} 条与本地改动冲突，已进本班冲突清单`
  } else if (applied.ok) {
    lastResult.value = `已接收 ${operations.length} 条操作`
  }
  return applied
}

onMounted(async () => {
  if (!hasWorkspace.value) return
  await cadreSyncInit({
    deviceId: deviceId.value,
    classId: classId.value,
    name: deviceName.value,
    isMonitor: isMonitor.value,
    isDemo: isDemoWorkspace.value
  })
  if (isDemoWorkspace.value) return
  // D-3：入站接线只注册一次、活到应用退出；离开本页不再退订。
  ensureSyncIncoming({ store, isMonitor })
  await refreshOutbox()
  const started = await cadreSyncStart({ port: 0 })
  running.value = !!(started && started.ok)
  await refreshStatus()
})

async function openPairCode() {
  if (isDemoWorkspace.value) return ElMessage.info('本班包含演示数据，暂不生成加入码')
  if (!running.value) {
    const started = await cadreSyncStart({ port: 0 })
    running.value = !!(started && started.ok)
  }
  const result = await cadreSyncGeneratePairCode({ ttlMs: 5 * 60 * 1000 })
  if (result.ok) pairCode.value = result.code
}

async function discover() {
  const result = await cadreSyncDiscover({ httpPort: status.value?.address?.port || 0 })
  peers.value = result.ok ? (result.peers || []) : []
  ElMessage.success(`发现 ${peers.value.length} 台同班设备`)
}

async function joinPeer() {
  joining.value = true
  try {
    const result = await cadreSyncPair({
      host: manualHost.value.trim(),
      port: Number(manualPort.value) || 41234,
      deviceId: deviceId.value,
      classId: classId.value,
      name: deviceName.value,
      isMonitor: isMonitor.value,
      pairCode: joinCode.value.trim()
    })
    if (result.ok) {
      joinCode.value = ''
      ElMessage.success('已与该设备配对')
    } else {
      ElMessage.error(result.reason || result.body?.reason || '配对失败')
    }
  } finally {
    joining.value = false
  }
}

function b64ToBytes(b64) {
  const bin = atob(String(b64 || ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return bytes
}

/**
 * 拉取单个附件：首选分块（B3-1），分块不可用回退整读。失败返回 null。
 * @param {{host:string, port:number, deviceId:string}} target
 * @param {string} sha
 * @param {any} statBody stat 结果（可能为 null）
 * @returns {Promise<{bytes:Uint8Array, ownerType:string, ownerId:string, name:string, category:string, sensitive:boolean}|null>}
 */
async function fetchOneAttachment(target, sha, statBody) {
  const chunked = await fetchChunkedAttachment({
    sha256: sha,
    stat: async () => ({ ok: !!statBody, bytes: Number(statBody && statBody.bytes) || 0 }),
    getChunk: async (s, offset, length) => {
      const r = await cadreSyncGetAttachmentChunk({
        host: target.host, port: target.port, peerDeviceId: target.deviceId,
        sha256: s, offset, length
      })
      const b = (r.ok && r.body && r.body.ok === true) ? r.body : null
      return b ? { ok: true, offset: Number(b.offset) || 0, data: String(b.data || '') } : { ok: false }
    }
  })

  if (chunked.ok && chunked.bytes) {
    return {
      bytes: chunked.bytes,
      ownerType: String(statBody?.ownerType || ''),
      ownerId: String(statBody?.ownerId || ''),
      name: String(statBody?.name || ''),
      category: String(statBody?.category || 'other'),
      sensitive: statBody?.sensitive === true
    }
  }

  // 分块不可用（对端或本端不支持）→ 回退整读，老路径不回归。
  const got = await cadreSyncGetAttachment({
    host: target.host, port: target.port, peerDeviceId: target.deviceId, sha256: sha
  })
  if (!got.ok || !got.body || got.body.ok !== true || !got.body.data) return null
  return {
    bytes: b64ToBytes(got.body.data),
    ownerType: String(got.body.ownerType || ''),
    ownerId: String(got.body.ownerId || ''),
    name: String(got.body.name || ''),
    category: String(got.body.category || 'other'),
    sensitive: got.body.sensitive === true
  }
}

/** 附件按 SHA256 去重拉取：本地没有的才向对端取，已有一律不重传。 */
async function syncAttachments(target) {
  const local = Array.isArray(store.attachments) ? store.attachments : []
  await cadreSyncSetAttachments(manifestOf(local))
  const listed = await cadreSyncListAttachments({ host: target.host, port: target.port, peerDeviceId: target.deviceId })
  const remoteManifest = (listed.ok && listed.body && Array.isArray(listed.body.manifest)) ? listed.body.manifest : []
  if (!remoteManifest.length) return 0
  let fetched = 0
  for (const sha of missingSha256s(local, remoteManifest)) {
    // 先 stat 拿大小与元数据；分块可用时用它，分块失败时元数据仍可复用。
    const statRes = await cadreSyncStatAttachment({
      host: target.host, port: target.port, peerDeviceId: target.deviceId, sha256: sha
    })
    const statBody = (statRes.ok && statRes.body && statRes.body.ok === true) ? statRes.body : null

    const got = await fetchOneAttachment(target, sha, statBody)
    if (!got) continue
    const { bytes, ownerType, ownerId, name, category, sensitive } = got

    const saved = await addAttachmentFile({
      ownerType,
      ownerId,
      name,
      buffer: bytes
    })
    if (!saved || saved.ok !== true) continue
    const meta = {
      id: uid('att'),
      ownerType,
      ownerId,
      category,
      name,
      storedName: String(saved.storedName || ''),
      ext: String(saved.ext || ''),
      bytes: Number(bytes.length) || 0,
      sha256: sha,
      caption: '',
      sensitive,
      sort: local.length + 1,
      addedAt: new Date().toISOString(),
      addedBy: 'sync',
      deletedAt: null
    }
    store.attachments.push(meta)
    fetched += 1
  }
  if (fetched) store.markDirty('attachments')
  return fetched
}

async function syncNow(peer) {
  if (isDemoWorkspace.value) {
    ElMessage.info('本班包含演示数据，暂不参与班内同步')
    return
  }
  syncing.value = true
  try {
    await refreshOutbox()
    const statusNow = await cadreSyncStatus()
    // D-3：目标优先取「发现到的设备」；否则用配对时记住的中枢地址（设备 ID 为主，不拿 IP 冒充）。
    const target = peer
      ? { host: String(peer.address || ''), port: Number(peer.port) || 0, deviceId: String(peer.deviceId || '') }
      : (statusNow.ok && statusNow.status?.hub?.deviceId
          ? {
              host: String(statusNow.status.hub.host || ''),
              port: Number(statusNow.status.hub.port) || 0,
              deviceId: String(statusNow.status.hub.deviceId)
            }
          : null)
    if (!target || !target.host || !target.port) {
      ElMessage.warning('请先发现或配对一台同班设备（普通班委需先向班长配对）')
      return
    }
    const cursors = (statusNow.ok && statusNow.status && statusNow.status.cursors) || {}
    const pulled = await cadreSyncPull({
      host: target.host,
      port: target.port,
      peerDeviceId: target.deviceId,
      cursors
    })
    if (pulled.ok && Array.isArray(pulled.body?.operations)) {
      await receiveIncoming(pulled.body.operations, target.deviceId)
    }
    // D-8：推送分页——每批最多 200 条，逐批 ack，避免单请求过大。
    const allOps = buildWireOperations(store, deviceId.value)
    const PUSH_PAGE = 200
    let pushedTotal = 0
    let pushedOk = true
    let pushReason = ''
    for (let i = 0; i < allOps.length; i += PUSH_PAGE) {
      const chunk = allOps.slice(i, i + PUSH_PAGE)
      const page = await cadreSyncPush({
        host: target.host,
        port: target.port,
        peerDeviceId: target.deviceId,
        operations: chunk
      })
      if (page.ok && Array.isArray(page.body?.ack)) {
        pushedTotal += page.body.ack.length
        store.mutations?.markOutboxSynced?.(page.body.ack)
      } else {
        pushedOk = false
        pushReason = page.reason || page.body?.reason || '同步未完成'
        break
      }
    }
    if (pushedOk) {
      const attFetched = await syncAttachments(target)
      await cadreSyncPrune({})
      lastResult.value = `同步完成：接收 ${(pulled.body?.operations || []).length} 条，送达 ${pushedTotal} 条，附件 ${attFetched} 个`
    } else {
      lastResult.value = pushReason
    }
    await refreshStatus()
  } catch (error) {
    lastResult.value = error?.message || String(error)
  } finally {
    syncing.value = false
  }
}

async function toggleMonitor(on) {
  setMonitor(on)
  await cadreSyncInit({
    deviceId: deviceId.value,
    classId: classId.value,
    name: deviceName.value,
    isMonitor: on
  })
  await refreshStatus()
}

/** 撤销一台已配对设备：主进程吊销会话 token，之后该设备的请求一律 401。 */
async function revokeDevice(deviceId) {
  const result = await cadreSyncRevoke({ deviceId: String(deviceId || '') })
  if (!result.ok) {
    ElMessage.warning(result.reason || '撤销失败')
    return
  }
  ElMessage.success('设备已撤销')
  await refreshStatus()
}

async function resolveConflict(id, resolution) {
  const conflict = (status.value?.conflicts || []).find(c => c.id === id)
  if (!conflict) {
    ElMessage.error('冲突不存在')
    return
  }
  if (resolution !== 'local') {
    const input = buildConflictResolution(store, conflict, resolution)
    if (input) {
      const applied = store.mutations?.applyBatch?.(
        [{ type: 'update', collection: input.collection, id: input.id, patch: input.patch }],
        { reason: '冲突裁定', notifyAudit: false }
      )
      if (!applied || !applied.ok) {
        ElMessage.error('冲突写入失败')
        return
      }
    }
  }
  const result = await cadreSyncResolveConflict({ id, resolution })
  if (result.ok) ElMessage.success('已裁定')
  else ElMessage.error(result.reason || '裁定失败')
  await refreshStatus()
}
</script>

<style scoped>
.sync { display: flex; flex-direction: column; gap: 14px; }
.sync__empty { padding: 24px; color: var(--text-3); text-align: center; }
.sync__bar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--r-lg);
  background: var(--card);
}
.sync__who { display: flex; align-items: center; gap: 8px; }
.sync__name { font-weight: 700; color: var(--text-1); }
.sync__actions { display: flex; gap: 8px; flex-wrap: wrap; }
.sync__manual { padding: 14px; border: 1px dashed var(--line-2); border-radius: var(--r-lg); }
.sync__manual-title { margin: 0 0 10px; font-size: var(--fs-sm); color: var(--text-2); font-weight: 600; }
.sync__manual-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
</style>
