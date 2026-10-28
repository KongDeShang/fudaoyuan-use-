/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="collab">
    <div class="collab__head">
      <div>
        <h2 class="collab__title">班内协作</h2>
        <p class="collab__sub">同一班级的电脑之间互相同步记录；数字有出处，谁改的看得见。</p>
      </div>
      <div class="collab__icons">
        <el-button circle :aria-label="'怎么用'" :title="'怎么用'" @click="helpOpen = true">
          <el-icon><QuestionFilled /></el-icon>
        </el-button>
        <el-button circle :aria-label="'交接导出'" :title="'交接导出'" @click="router.push('/cadre-export')">
          <el-icon><Upload /></el-icon>
        </el-button>
      </div>
    </div>

    <div v-if="!hasWorkspace" class="collab__empty">请先创建班级工作区，再使用班内协作。</div>

    <template v-else>
      <el-alert
        v-if="isDemoWorkspace"
        title="本班包含演示数据，暂不参与班内协作"
        description="可以正常使用各页面与 Excel/CSV 导出；正式交接包与班内协作暂不可用。"
        type="info"
        :closable="false"
        show-icon
        class="collab__alert"
      />

      <section class="collab__status">
        <div class="collab__who">
          <span class="collab__name">{{ workspace.name }}</span>
          <el-tag :type="isMonitor ? 'primary' : 'info'" effect="plain" size="small">
            {{ isMonitor ? '我是班长' : '我是班委' }}
          </el-tag>
        </div>
        <p v-if="localAddress" class="collab__addr">
          本机地址（同一 WiFi 下）：{{ localAddress }}<template v-if="localPort"> · 端口 {{ localPort }}</template>
        </p>
        <div class="collab__chips">
          <span class="collab__chip" :class="{ 'is-busy': pendingCount > 0 }">
            {{ pendingCount > 0 ? `${pendingCount} 条待同步` : '已同步' }}
          </span>
          <span v-if="conflictCount" class="collab__chip is-warn">{{ conflictCount }} 处待处理</span>
          <span v-if="sessionCount" class="collab__chip">{{ sessionCount }} 台设备已连接</span>
        </div>
        <!-- R2-6：附件同步进度 -->
        <div v-if="attachmentProgress" class="collab__att-progress" aria-live="polite">
          <span class="collab__att-name">附件：{{ attachmentProgress.name || '…' }}（{{ attachmentProgress.done }}/{{ attachmentProgress.total }}）</span>
          <el-progress :percentage="attachmentProgress.total ? Math.round(attachmentProgress.done / attachmentProgress.total * 100) : 0" :stroke-width="8" :show-text="false" aria-label="附件同步进度" />
        </div>
        <div class="collab__actions">
          <el-button type="primary" :loading="syncing" @click="syncNow()">一键同步</el-button>
          <el-button v-if="isMonitor" :loading="joining" @click="openJoinCode">生成 6 位加入码</el-button>
          <el-button :loading="discovering" @click="discover()">找到同班电脑</el-button>
          <el-button @click="selfCheck()">连接自检</el-button>
        </div>
        <p v-if="joinCode" class="collab__code">
          把加入码告诉班委：<b>{{ joinCode }}</b>（一次有效，加入后作废）
        </p>
      </section>

      <!-- C-11：空态分角色三步指引 -->
      <section v-if="!sessionCount && !peers.length && !pendingCount" class="collab__guide">
        <h3>{{ isMonitor ? '班长这样开始' : '班委这样开始' }}</h3>
        <ol>
          <template v-if="isMonitor">
            <li>保持两台电脑连同一个 WiFi；</li>
            <li>点「生成 6 位加入码」，把码告诉班委；</li>
            <li>班委加入后，双方点「一键同步」。</li>
          </template>
          <template v-else>
            <li>点「找到同班电脑」，选中班长那台；</li>
            <li>输入班长给的 6 位加入码；</li>
            <li>加入成功后会自动同步，之后点「一键同步」即可。</li>
          </template>
        </ol>
        <p class="collab__guide-note">找不到对方？点「连接自检」看卡在哪一步。</p>
      </section>

      <section v-if="peers.length" class="collab__section">
        <h3>找到的同班电脑</h3>
        <div v-for="peer in peers" :key="peer.deviceId" class="collab__row">
          <span class="collab__row-name">{{ peer.name || peer.deviceId }}</span>
          <el-tag v-if="peer.isMonitor" type="primary" effect="plain" size="small">班长</el-tag>
          <span class="collab__row-addr">{{ peer.address }}:{{ peer.port }}</span>`n          <el-tag type="success" effect="plain" size="small">已上线</el-tag>
          <el-button link type="primary" size="small" @click="syncNow({ host: peer.address, port: peer.port, deviceId: peer.deviceId })">一键同步</el-button>
        </div>
      </section>

      <section v-if="conflictsOpen.length" class="collab__section">
        <h3>有出入的记录（{{ conflictsOpen.length }}）</h3>
        <!-- R2-1：有出入的记录台账——每条显示双方值，班长定夺（本机/对方/手动合并）。 -->
        <div v-for="conflict in conflictsOpen" :key="conflict.id" class="collab__conflict">
          <div class="collab__conflict-head">
            <span class="collab__row-name">{{ conflict.collection }} / {{ conflict.recordId }}</span>
            <el-tag size="small" effect="plain" type="warning">{{ conflict.field || '整条记录' }}</el-tag>
          </div>
          <div class="collab__conflict-vals">
            <span class="collab__conflict-side">本机：<b>{{ valueText(conflict.local, conflict.field) }}</b></span>
            <span class="collab__conflict-side">对方：<b>{{ valueText(conflict.remote, conflict.field) }}</b></span>
          </div>
          <div class="collab__conflict-actions">
            <el-button size="small" type="primary" plain @click="resolveConflict(conflict, 'local')">保留本机</el-button>
            <el-button size="small" type="primary" plain @click="resolveConflict(conflict, 'remote')">保留对方</el-button>
            <el-button size="small" @click="resolveConflict(conflict, 'merge')">手动合并</el-button>
          </div>
        </div>
        <p class="collab__manual-hint">保留对方会把这台电脑上的该字段改成对方的值并留痕；手动合并请先在对应页面改好，再回来点「手动合并」记录处理。</p>
      </section>

      <section v-if="sessions.length" class="collab__section">
        <h3>已连接的设备</h3>
        <div v-for="session in sessions" :key="session.deviceId" class="collab__row">
          <span class="collab__row-name">{{ session.name || session.deviceId }}</span>
          <el-tag v-if="session.isMonitor" type="primary" effect="plain" size="small">班长</el-tag>
          <el-tag :type="session.revokedAt ? 'info' : 'success'" effect="plain" size="small">
            {{ session.revokedAt ? '已移除' : '已连接' }}
          </el-tag>
          <span class="collab__row-time">{{ recentSyncText(session.deviceId) }}</span>
          <el-button v-if="!session.revokedAt" link type="danger" size="small" @click="revokeSession(session)">移除这台设备</el-button>
        </div>
      </section>

      <section class="collab__section">
        <h3 class="collab__members-head">
          班委成员
          <el-button circle size="small" aria-label="添加班委成员" title="添加班委成员" @click="openMemberDialog()">
            <el-icon><Plus /></el-icon>
          </el-button>
        </h3>
        <!-- Q-9：成员以胶囊展示，点胶囊即可编辑；添加后长期保留（固定班子）。 -->
        <div v-if="activeMembers.length" class="collab__member-chips">
          <el-tag
            v-for="member in activeMembers"
            :key="member.id"
            v-activate
            class="collab__member-chip"
            effect="plain"
            round
            @click="openMemberDialog(member)"
          >
            {{ member.name }}<span v-if="member.position"> · {{ member.position }}</span>
          </el-tag>
        </div>
        <p v-else class="collab__manual-hint">还没有班委成员，点右上角「+」添加，添加后长期保留。</p>
        <div v-if="leftMembers.length" class="collab__member-left">
          已离任：{{ leftMembers.map(m => m.name).join('、') }}
        </div>
      </section>

      <section class="collab__section">
        <h3>手动连接</h3>
        <p class="collab__manual-hint">找不到对方时：把班长电脑上显示的「本机地址」填进来（例如 192.168.1.9），再输加入码。</p>
        <div class="collab__manual-row">
          <el-input v-model="manualHost" placeholder="班长电脑的本机地址，如 192.168.1.9" style="width: 280px" />
          <el-input v-model="joinCode" placeholder="6 位加入码" maxlength="6" style="width: 140px" />
          <el-button :loading="joining" :disabled="!manualHost.trim() || !joinCode.trim()" @click="joinManual">加入</el-button>
        </div>
      </section>

      <section v-if="selfCheckResult.length" class="collab__section">
        <h3>连接自检</h3>
        <ul class="collab__check">
          <li v-for="(line, i) in selfCheckResult" :key="i">{{ line }}</li>
        </ul>
      </section>
    </template>

    <el-dialog v-model="memberDialogOpen" :title="memberEditingId ? '编辑班委成员' : '添加班委成员'" width="420px">
      <el-form label-width="64px">
        <el-form-item label="姓名">
          <el-input v-model="memberForm.name" maxlength="20" placeholder="成员姓名" />
        </el-form-item>
        <el-form-item label="职务">
          <el-input v-model="memberForm.position" maxlength="20" placeholder="如：学习委员（可留空）" />
        </el-form-item>
        <el-form-item v-if="memberEditingId" label="状态">
          <el-switch v-model="memberForm.active" active-text="在任" inactive-text="已离任" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="memberDialogOpen = false">取消</el-button>
        <el-button type="primary" @click="saveMember">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="helpOpen" title="怎么用班内协作" width="520px">
      <ol class="collab__help">
        <template v-if="isMonitor">
          <li>两台电脑连同一个 WiFi；</li>
          <li>你点「生成 6 位加入码」，把码告诉班委；</li>
          <li>班委加入后，两边点「一键同步」，谁改的都能看到。</li>
        </template>
        <template v-else>
          <li>点「找到同班电脑」，选中班长那台；</li>
          <li>输入班长给的 6 位加入码；</li>
          <li>加入后自动同步；以后每次点「一键同步」。</li>
        </template>
        <li class="collab__help-note">仅在可信局域网（家里/办公室自己的 WiFi）使用；加入码一次有效。</li>
      </ol>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { useTierStore } from '../../features/tierStore'
import { useCadreWorkspace } from './cadreWorkspace'
import { useCadreIdentity } from './cadreIdentity'
import { ensureSyncIncoming } from './syncIncomingService'
import { updateSyncSignal } from './syncStatusSignal'
import {
  applyIncomingOperations, buildWireOperations, detectLocalConflicts, maxSequenceByDevice
} from './cadreSync'
import {
  cadreSyncAdvanceCursor, cadreSyncConflict, cadreSyncDiscover, cadreSyncGeneratePairCode,
  cadreSyncHello, cadreSyncInit, cadreSyncPair, cadreSyncPull, cadreSyncPush, cadreSyncPrune,
  cadreSyncResolveConflict, cadreSyncRevoke, cadreSyncSetOutbox, cadreSyncStart, cadreSyncStatus,
  cadreSyncLocalAddress, cadreSyncListAttachments, cadreSyncGetAttachmentChunk, cadreSyncSetAttachments
} from '../../utils/cadreSyncBridge'
import { attachmentSyncPlan } from './attachmentSync'
import { addAttachmentFile } from '../../utils/ebridge'

const store = useAppStore()
const router = useRouter()
const tier = useTierStore()
const { workspace, hasWorkspace } = useCadreWorkspace(store)
const identity = useCadreIdentity(store)

const syncing = ref(false)
const joining = ref(false)
const discovering = ref(false)
const status = ref(null)
const peers = ref([])
const joinCode = ref('')
const manualHost = ref('')
const localAddress = ref('')
const localPort = ref('')
const selfCheckResult = ref([])
const helpOpen = ref(false)
// R2-6：附件同步进度（同步期间显示，完成置空）。
const attachmentProgress = ref(null)

const deviceId = computed(() => tier.trialInfo?.deviceId || 'local-device')
const classId = computed(() => String(workspace.value?.classId || ''))
const isMonitor = computed(() => workspace.value?.isMonitor === true)
const isDemoWorkspace = computed(() => workspace.value?.source === 'demo')
const deviceName = computed(() => String(store.settings?.userName || '本机'))
const pendingCount = computed(() => (store.mutations?.outbox?.() || []).filter((/** @type {any} */ o) => o.status === 'pending').length)
const sessions = computed(() => (status.value && Array.isArray(status.value.sessions)) ? status.value.sessions : [])
const sessionCount = computed(() => sessions.value.filter((/** @type {any} */ s) => !s.revokedAt).length)
const conflictCount = computed(() => (status.value && Array.isArray(status.value.conflicts)) ? status.value.conflicts.filter((/** @type {any} */ c) => c.status === 'open').length : 0)
const conflictsOpen = computed(() => (status.value && Array.isArray(status.value.conflicts)) ? status.value.conflicts.filter((/** @type {any} */ c) => c.status === 'open') : [])

/** R2-1：把冲突快照的某个字段显示成人话（整条冲突显示摘要）。 */
function valueText(snapshot, field) {
  if (!snapshot || typeof snapshot !== 'object') return '—'
  if (field && snapshot[field] !== undefined) return String(snapshot[field])
  const title = snapshot.title || snapshot.name || snapshot.studentName || ''
  return title ? `整条记录（${title}）` : '整条记录'
}

/** R2-1：班长定夺冲突（本机/对方/手动合并），全部留痕。 */
async function resolveConflict(conflict, resolution) {
  if (resolution === 'merge') {
    try {
      await ElMessageBox.confirm(
        '手动合并 = 你先在对应页面把字段改成合并结果并保存，再确认处理这条记录。确认前请保证页面上的值已经是合并后的值。',
        '手动合并',
        { type: 'info', confirmButtonText: '已改好，记录处理', cancelButtonText: '取消' }
      )
    } catch (_) {
      return
    }
  }
  if (resolution === 'remote' && conflict.remote && conflict.field) {
    const current = (store[conflict.collection] || []).find((/** @type {any} */ r) => r && String(r.id) === String(conflict.recordId))
    if (current) {
      const patch = { [conflict.field]: conflict.remote[conflict.field] }
      const result = await store.mutations?.updateRecord?.({
        collection: conflict.collection,
        id: current.id,
        patch,
        expectedRevision: current.revision,
        reason: '冲突裁定：保留对方'
      })
      if (!result || !result.ok) {
        ElMessage.error(result?.conflict?.message || '写入对方的值失败')
        return
      }
    }
  }
  const done = await cadreSyncResolveConflict({ id: conflict.id, resolution })
  if (!done.ok) return ElMessage.warning(done.reason || '处理失败')
  ElMessage.success(resolution === 'merge' ? '已记录为手动合并' : resolution === 'local' ? '已保留本机' : '已保留对方')
  await refreshStatus()
}

/** C-12：每台已连接设备最近一次同步时间。 */
function recentSyncText(deviceIdValue) {
  const cur = status.value && status.value.cursors && status.value.cursors[deviceIdValue]
  if (!cur || !cur.syncedAt) return '还没有同步过'
  const d = new Date(cur.syncedAt)
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `最近同步 ${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

async function refreshStatus() {
  const result = await cadreSyncStatus()
  if (result.ok && result.status) {
    status.value = result.status
    localPort.value = Number(result.status.address?.port) || 0
    updateSyncSignal(result.status, pendingCount.value)
  }
}

async function receiveIncoming(operations, sourceDeviceId) {
  const { toApply, conflicts } = detectLocalConflicts(store, operations, sourceDeviceId)
  for (const conflict of conflicts) {
    const enqueued = await cadreSyncConflict(conflict)
    if (isMonitor.value && enqueued.ok && enqueued.conflict) {
      await cadreSyncResolveConflict({ id: enqueued.conflict.id, resolution: 'local' })
    }
  }
  const applied = applyIncomingOperations(store, toApply, sourceDeviceId)
  if (applied.ok) {
    const byDevice = maxSequenceByDevice(toApply)
    for (const [dev, sequence] of Object.entries(byDevice)) {
      await cadreSyncAdvanceCursor({ remoteDeviceId: dev, sequence })
    }
    await cadreSyncPrune({})
  }
  return applied
}

async function refreshOutbox() {
  await cadreSyncSetOutbox(buildWireOperations(store, deviceId.value))
}

/** R2-6：同步附件——按清单找缺失，分块拉取落盘，进度写进 attachmentProgress。 */
async function syncAttachments(target) {
  const listed = await cadreSyncListAttachments({ host: target.host, port: target.port, peerDeviceId: target.deviceId })
  const entries = listed.ok && listed.body && Array.isArray(listed.body.entries) ? listed.body.entries : []
  const plan = attachmentSyncPlan(store.attachments || [], entries)
  if (!plan.total) return 0
  attachmentProgress.value = { done: 0, total: plan.total, name: '' }
  let fetched = 0
  try {
    for (const entry of plan.missing) {
      attachmentProgress.value.name = String(entry.name || entry.sha256 || '').slice(0, 40)
      const b64s = []
      const CHUNK = 512 * 1024
      let offset = 0
      for (;;) {
        const part = await cadreSyncGetAttachmentChunk({
          host: target.host, port: target.port, peerDeviceId: target.deviceId,
          sha256: String(entry.sha256), offset, length: CHUNK
        })
        const data = String(part && part.ok && part.body ? (part.body.data || part.body.buffer || '') : '')
        if (!data) break
        b64s.push(data)
        const bin = atob(data)
        offset += bin.length
        if (bin.length < CHUNK) break
      }
      if (b64s.length) {
        const bytes = Uint8Array.from(atob(b64s.join('')), /** @param {string} c */ c => c.charCodeAt(0))
        const meta = (entry.meta && typeof entry.meta === 'object') ? entry.meta : {}
        const saved = await addAttachmentFile({
          ownerType: String(meta.ownerType || ''),
          ownerId: String(meta.ownerId || ''),
          name: String(entry.name || ''),
          buffer: bytes
        })
        if (saved && saved.ok) {
          const record = {
            id: String(entry.id || `att-sync-${Date.now()}-${fetched}`),
            ownerType: String(meta.ownerType || ''),
            ownerId: String(meta.ownerId || ''),
            name: String(entry.name || ''),
            storedName: String(saved.storedName || ''),
            sha256: String(entry.sha256 || ''),
            bytes: Number(saved.bytes) || Number(entry.size) || 0,
            ext: String(saved.ext || ''),
            source: 'sync'
          }
          if (store.mutations && typeof store.mutations.applyBatch === 'function') {
            store.mutations.applyBatch([{
              collection: 'attachments', action: 'create', recordId: record.id,
              operationId: `att-${Date.now()}-${fetched}-${Math.floor(Math.random() * 1e6)}`,
              record, revision: 1, deviceId: target.deviceId
            }], { reason: '附件同步', notifyAudit: false })
          }
          fetched += 1
        }
      }
      attachmentProgress.value.done += 1
    }
  } finally {
    attachmentProgress.value = null
  }
  return fetched
}

/** C-9：一键同步（可选目标设备；失败自动重试一次并给原因与下一步）。 */
async function syncNow(peer) {
  if (isDemoWorkspace.value) {
    ElMessage.info('本班包含演示数据，暂不参与班内协作')
    return
  }
  syncing.value = true
  try {
    await refreshOutbox()
    // R2-6：发布本机附件清单，让对端能拉取缺失文件。
    await cadreSyncSetAttachments({
      manifest: (store.attachments || []).filter((/** @type {any} */ a) => a && a.sha256).map((/** @type {any} */ a) => ({
        sha256: String(a.sha256), name: String(a.name || ''), size: Number(a.bytes) || 0,
        meta: { ownerType: String(a.ownerType || ''), ownerId: String(a.ownerId || '') }
      }))
    })
    const statusNow = await cadreSyncStatus()
    const target = peer
      ? { host: String(peer.host || ''), port: Number(peer.port) || 0, deviceId: String(peer.deviceId || '') }
      : (statusNow.ok && statusNow.status?.hub?.deviceId
          ? { host: String(statusNow.status.hub.host || ''), port: Number(statusNow.status.hub.port) || 0, deviceId: String(statusNow.status.hub.deviceId) }
          : null)
    if (!target || !target.host || !target.port) {
      ElMessage.info('先找到或加入班长电脑，再点一键同步')
      return
    }
    const cursors = (statusNow.ok && statusNow.status?.cursors) || {}
    const pulled = await cadreSyncPull({ host: target.host, port: target.port, peerDeviceId: target.deviceId, cursors })
    if (pulled.ok && Array.isArray(pulled.body?.operations)) {
      await receiveIncoming(pulled.body.operations, target.deviceId)
    }
    const allOps = buildWireOperations(store, deviceId.value)
    const PUSH_PAGE = 200
    let pushedTotal = 0
    for (let i = 0; i < allOps.length; i += PUSH_PAGE) {
      const page = await cadreSyncPush({ host: target.host, port: target.port, peerDeviceId: target.deviceId, operations: allOps.slice(i, i + PUSH_PAGE) })
      if (!page.ok || !Array.isArray(page.body?.ack)) {
        // C-9：失败自动重试一次。
        const retry = await cadreSyncPush({ host: target.host, port: target.port, peerDeviceId: target.deviceId, operations: allOps.slice(i, i + PUSH_PAGE) })
        if (!retry.ok || !Array.isArray(retry.body?.ack)) {
          ElMessage.error('同步没完成：' + (retry.reason || retry.body?.reason || '对方没回应') + '。可以点「连接自检」看卡在哪一步')
          return
        }
        pushedTotal += retry.body.ack.length
        store.mutations?.markOutboxSynced?.(retry.body.ack)
      } else {
        pushedTotal += page.body.ack.length
        store.mutations?.markOutboxSynced?.(page.body.ack)
      }
    }
    await cadreSyncPrune({})
    // R2-6：附件同步（含进度条；失败不阻塞已完成的记录同步）。
    let attCount = 0
    try {
      attCount = await syncAttachments(target)
    } catch (_) {
      // 附件同步失败时给一条提示，但不推翻记录同步结果。
      ElMessage.warning('记录已同步；附件同步未完成，可稍后重试')
    }
    ElMessage.success(`同步完成：收到 ${(pulled.body?.operations || []).length} 条，送出 ${pushedTotal} 条${attCount ? `，附件 ${attCount} 个` : ''}`)
  } finally {
    syncing.value = false
    await refreshStatus()
  }
}

async function openJoinCode() {
  if (isDemoWorkspace.value) {
    ElMessage.info('本班包含演示数据，暂不生成加入码')
    return
  }
  const result = await cadreSyncGeneratePairCode({ ttlMs: 5 * 60 * 1000 })
  if (result.ok) joinCode.value = result.code
}

async function discover(quiet = false) {
  discovering.value = true
  try {
    const result = await cadreSyncDiscover({ httpPort: localPort.value })
    peers.value = result.ok ? (result.peers || []) : []
    if (!quiet) ElMessage.success(`找到 ${peers.value.length} 台同班电脑`)
  } finally {
    discovering.value = false
  }
}

// Q-9：每 30 秒自动找一次同班电脑，成员电脑在列表里显示「已上线」（页面打开期间）。
let presenceTimer = null

/** C-9：手动连接——单框地址（自动补端口），加入后记住班长电脑并自动同步。 */
async function joinManual() {
  if (joining.value) return
  const raw = manualHost.value.trim()
  if (!raw) return
  const code = joinCode.value.trim()
  if (!code) return ElMessage.warning('请填写 6 位加入码')
  const [hostPart, portPart] = raw.split(':')
  const host = hostPart.trim()
  const port = Number(portPart) || 0
  joining.value = true
  try {
    const greeted = await cadreSyncHello({ host, port: port || 41234 })
    if (!greeted.ok) {
      ElMessage.error('连不上班长电脑：' + (greeted.reason || '请确认两台电脑连同一个 WiFi'))
      return
    }
    const hubClassId = String(greeted.body?.classId || '')
    if (!hubClassId) return ElMessage.error('班长电脑还没有绑定班级')
    const paired = await cadreSyncPair({
      host, port: port || 41234, deviceId: deviceId.value, classId: hubClassId,
      name: deviceName.value, isMonitor: false, pairCode: code
    })
    if (!paired.ok) return ElMessage.error('加入失败：' + (paired.reason || paired.body?.reason || '加入码不对或已用过'))
    // 记住班长电脑地址，并把本机班级绑到同一班级。
    const hub = status.value?.hub || paired.body?.hub
    const hubPort = port || 41234
    if (hub) await cadreSyncStatus() // 触发主进程已存的 hub 地址刷新
    void hubPort
    joinCode.value = ''
    ElMessage.success('已加入班长班级，正在自动同步…')
    await refreshStatus()
    await syncNow()
  } finally {
    joining.value = false
  }
}

/** C-11：连接自检——逐项输出，失败给下一步。 */
async function selfCheck() {
  const lines = []
  const st = await cadreSyncStatus()
  const running = !!(st.ok && st.status && st.status.running)
  lines.push(running ? '① 本机协作服务：已开启' : '① 本机协作服务没开启——请退出应用重开一次')
  const addr = await cadreSyncLocalAddress()
  if (addr.ok && addr.address) {
    localAddress.value = String(addr.address)
    lines.push(`② 本机地址：${localAddress.value}（同一 WiFi 下的其他电脑用它找到你）`)
  } else {
    lines.push('② 没取到本机地址——请确认电脑连上了 WiFi')
  }
  if (isDemoWorkspace.value) {
    lines.push('③ 本班包含演示数据——协作暂不可用；要正式使用，请清除演示数据或录入真实名单')
  } else {
    lines.push('③ 本班数据：正式数据，可以参与协作')
  }
  lines.push('④ 两台电脑需连同一个 WiFi；还连不上，检查路由器是否开启了「访客网络/设备隔离」')
  selfCheckResult.value = lines
}

async function revokeSession(session) {
  const result = await cadreSyncRevoke({ deviceId: session.deviceId })
  if (!result.ok) return ElMessage.warning(result.reason || '移除失败')
  ElMessage.success('已移除这台设备，对方会立即失效')
  await refreshStatus()
}

// Q-9：成员胶囊 + 编辑弹窗（固定班子：添加一次长期保留）
const activeMembers = computed(() => identity.members.value.filter((/** @type {any} */ m) => m.status === 'active'))
const leftMembers = computed(() => identity.members.value.filter((/** @type {any} */ m) => m.status !== 'active'))
const memberDialogOpen = ref(false)
const memberEditingId = ref('')
const memberForm = ref({ name: '', position: '', active: true })

function openMemberDialog(member = null) {
  memberEditingId.value = member ? member.id : ''
  memberForm.value = member
    ? { name: member.name || '', position: member.position || '', active: member.status === 'active' }
    : { name: '', position: '', active: true }
  memberDialogOpen.value = true
}

function saveMember() {
  const name = String(memberForm.value.name || '').trim()
  if (!name) return ElMessage.warning('请填写成员姓名')
  if (memberEditingId.value) {
    const result = identity.updateMember(memberEditingId.value, {
      name,
      position: String(memberForm.value.position || '').trim(),
      status: memberForm.value.active ? 'active' : 'left',
      ...(memberForm.value.active ? {} : { leftAt: new Date().toISOString() })
    })
    if (!result.ok) return ElMessage.warning(result.reason)
    ElMessage.success('成员已更新')
  } else {
    const result = identity.addMember(name, memberForm.value.position)
    if (!result.ok) return ElMessage.warning(result.reason)
    ElMessage.success('成员已添加，会一直保留')
  }
  memberDialogOpen.value = false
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
  if (!isDemoWorkspace.value) {
    ensureSyncIncoming({ store, isMonitor })
    await refreshOutbox()
    const started = await cadreSyncStart({ port: 0 })
    if (started && started.ok) localPort.value = Number(started.address?.port) || 0
  }
  await refreshStatus()
  const addr = await cadreSyncLocalAddress()
  if (addr.ok) localAddress.value = String(addr.address || '')
  if (!isDemoWorkspace.value) {
    presenceTimer = setInterval(() => { void discover(true) }, 30 * 1000)
  }
})

onBeforeUnmount(() => {
  if (presenceTimer) clearInterval(presenceTimer)
  presenceTimer = null
})
</script>

<style scoped>
.collab { display: flex; flex-direction: column; gap: 14px; max-width: 880px; margin-inline: auto; }
.collab__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.collab__title { margin: 0; font-size: 20px; color: var(--text-1); }
.collab__sub { margin: 4px 0 0; color: var(--text-3); font-size: var(--fs-sm); }
.collab__icons { display: flex; gap: 8px; }
.collab__status {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.collab__who { display: flex; align-items: center; gap: 8px; }
.collab__name { font-size: 16px; font-weight: 600; color: var(--text-1); }
.collab__addr { margin: 6px 0; color: var(--text-2); font-size: var(--fs-sm); font-variant-numeric: tabular-nums; }
.collab__chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.collab__chip {
  padding: 2px 10px;
  border-radius: var(--r-pill);
  background: var(--card-2);
  color: var(--text-2);
  font-size: var(--fs-xs);
}
.collab__chip.is-busy { color: var(--accent-ink); background: var(--accent-soft); }
.collab__chip.is-warn { color: var(--warn-ink); background: var(--warn-soft); }
.collab__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.collab__code { margin: 10px 0 0; color: var(--text-2); font-size: var(--fs-sm); }
.collab__code b { font-size: 18px; letter-spacing: .1em; color: var(--accent-ink); }
.collab__guide, .collab__section {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.collab__guide h3, .collab__section h3 { margin: 0 0 10px; font-size: 15px; color: var(--text-1); }
.collab__guide ol, .collab__help { margin: 0; padding-left: 20px; color: var(--text-2); font-size: var(--fs-sm); line-height: 1.9; }
.collab__guide-note, .collab__manual-hint { margin: 8px 0 0; color: var(--text-3); font-size: var(--fs-xs); }
.collab__row {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 8px 0; border-top: 1px dashed var(--line-2);
  font-size: var(--fs-sm); color: var(--text-2);
}
.collab__row-name { min-width: 120px; font-weight: 600; color: var(--text-1); }
.collab__row-addr, .collab__row-time { margin-left: auto; color: var(--text-3); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
.collab__member-add, .collab__manual-row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }`n.collab__members-head { display: flex; align-items: center; gap: 8px; }`n.collab__member-chips { display: flex; flex-wrap: wrap; gap: 8px; }`n.collab__member-chip { cursor: pointer; }`n.collab__member-left { margin-top: 8px; font-size: var(--fs-xs); color: var(--text-3); }`n.collab__conflict { padding: 10px 0; border-top: 1px dashed var(--line-2); }`n.collab__conflict-head { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }`n.collab__conflict-vals { display: flex; flex-wrap: wrap; gap: 16px; font-size: var(--fs-sm); color: var(--text-2); }`n.collab__conflict-side b { color: var(--text-1); }`n.collab__conflict-actions { margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap; }
.collab__check { margin: 0; padding-left: 18px; color: var(--text-2); font-size: var(--fs-sm); line-height: 2; }
.collab__help-note { color: var(--warn-ink); }
.collab__alert { margin-bottom: 0; }
.collab__empty { padding: 40px; text-align: center; color: var(--text-3); }

/* P-5：窄屏适配——按钮组换行、地址与标题不挤压 */
@media (max-width: 720px) {
  .collab__actions { flex-direction: column; align-items: stretch; }
  .collab__actions :deep(.el-button) { width: 100%; margin-left: 0; }
  .collab__member-add, .collab__manual-row { flex-direction: column; align-items: stretch; }
  .collab__member-add :deep(.el-input), .collab__manual-row :deep(.el-input) { width: 100% !important; }
  .collab__row-name { min-width: 0; }
  .collab__row-addr, .collab__row-time { margin-left: 0; }
}
</style>
