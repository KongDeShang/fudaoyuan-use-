/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="collab">
    <header class="collab__head">
      <div class="collab__heading">
        <p class="collab__eyebrow">班内协作 · 局域网同步</p>
        <h2 class="collab__title">班内协作</h2>
        <p class="collab__sub">让班级记录在不同电脑间保持一致，每次同步都有记录、可追溯。</p>
      </div>
      <div class="collab__icons">
        <el-button :aria-label="'怎么用'" @click="helpOpen = true">
          <el-icon><QuestionFilled /></el-icon>怎么用
        </el-button>
        <el-button :aria-label="'交接导出'" @click="router.push('/cadre-export')">
          <el-icon><Upload /></el-icon>交接导出
        </el-button>
      </div>
    </header>

    <section v-if="!hasWorkspace" class="collab__empty">
      <span class="collab__empty-icon"><el-icon><Monitor /></el-icon></span>
      <h3>先绑定班级</h3>
      <p>班内协作依附于单班工作区。创建班级后，再连接同一班级的其他电脑。</p>
    </section>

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

      <section class="collab__console" :class="syncTone" aria-live="polite">
        <div class="collab__console-status">
          <span class="collab__signal">
            <el-icon v-if="syncing" class="is-spinning"><Refresh /></el-icon>
            <el-icon v-else-if="conflictCount"><WarningFilled /></el-icon>
            <el-icon v-else-if="deviceRows.length"><CircleCheck /></el-icon>
            <el-icon v-else><Connection /></el-icon>
          </span>
          <span class="collab__console-copy">
            <span class="collab__console-kicker">
              {{ workspace.name }}
              <span class="collab__role">{{ isMonitor ? '班长电脑' : '班委设备' }}</span>
            </span>
            <strong>{{ syncHeadline }}</strong>
            <small>{{ syncSummary }}</small>
          </span>
        </div>

        <div class="collab__console-actions">
          <el-button type="primary" size="large" :loading="syncing" @click="syncNow()">
            <el-icon><Refresh /></el-icon>一键同步
          </el-button>
          <el-button size="large" :loading="discovering" @click="discover()">
            <el-icon><Search /></el-icon>查找设备
          </el-button>
          <el-button v-if="isMonitor" size="large" :loading="joining" @click="openJoinCode">
            <el-icon><Plus /></el-icon>邀请班委
          </el-button>
        </div>

        <div class="collab__console-meta">
          <span>
            <i class="collab__status-dot" :class="{ 'is-online': status && status.running }"></i>
            {{ status && status.running ? '本机同步服务已开启' : '本机同步服务未启动' }}
          </span>
          <button
            v-if="localAddress"
            type="button"
            class="collab__address"
            title="复制本机地址"
            @click="copyText(localAddress + (localPort ? ':' + localPort : ''), '本机地址已复制')"
          >
            本机地址（同一 WiFi 下）：{{ localAddress }}<template v-if="localPort"> · 端口 {{ localPort }}</template>
            <el-icon><CopyDocument /></el-icon>
          </button>
          <span>{{ latestSyncText }}</span>
        </div>

        <div v-if="attachmentProgress" class="collab__att-progress">
          <span class="collab__att-name">
            附件：{{ attachmentProgress.name || '…' }}
            <template v-if="attachmentProgress.bytesTotal">
              {{ formatBytes(attachmentProgress.bytesTransferred) }} / {{ formatBytes(attachmentProgress.bytesTotal) }}
            </template>
            <template v-else>（{{ attachmentProgress.done }}/{{ attachmentProgress.total }}）</template>
            <template v-if="attachmentProgress.bytesPerSecond">
              · {{ formatTransferSpeed(attachmentProgress.bytesPerSecond) }}
            </template>
            <template v-if="attachmentProgress.etaSeconds">
              · {{ formatEta(attachmentProgress.etaSeconds) }}
            </template>
            <template v-if="attachmentProgress.failed">
              · {{ attachmentProgress.failed }} 个待重试
            </template>
          </span>
          <el-progress :percentage="attachmentProgress.percent || (attachmentProgress.total ? Math.round(attachmentProgress.done / attachmentProgress.total * 100) : 0)" :stroke-width="6" :show-text="false" aria-label="附件同步进度" />
        </div>
      </section>

      <section class="collab__metrics" aria-label="同步概况">
        <article>
          <span>待发送</span>
          <strong>{{ pendingCount }}</strong>
          <small>条本机改动</small>
        </article>
        <article>
          <span>已配对设备</span>
          <strong>{{ sessionCount }}</strong>
          <small>{{ sessionCount ? '可以发起同步' : '等待另一台电脑' }}</small>
        </article>
        <article :class="{ 'is-warning': conflictCount > 0 }">
          <span>待处理出入</span>
          <strong>{{ conflictCount }}</strong>
          <small>{{ conflictCount ? '需要班长确认' : '没有记录出入' }}</small>
        </article>
      </section>

      <section v-if="!deviceRows.length" class="collab__onboarding">
        <div class="collab__onboarding-intro">
          <span class="collab__section-kicker">第一次连接</span>
          <h3>{{ isMonitor ? '班长这样开始' : '班委这样开始' }}</h3>
          <p>两台电脑接入同一个可信 WiFi 后，建立一次设备配对，后续同步无需重复输入。</p>
        </div>
        <ol class="collab__steps">
          <template v-if="isMonitor">
            <li><b>01</b><span><strong>邀请班委</strong><small>生成一次性 6 位加入码</small></span></li>
            <li><b>02</b><span><strong>等待连接</strong><small>班委在另一台电脑输入加入码</small></span></li>
            <li><b>03</b><span><strong>开始同步</strong><small>连接建立后一键对齐本班记录</small></span></li>
          </template>
          <template v-else>
            <li><b>01</b><span><strong>找到设备</strong><small>查找同一 WiFi 下的班长电脑</small></span></li>
            <li><b>02</b><span><strong>输入加入码</strong><small>使用班长提供的一次性加入码</small></span></li>
            <li><b>03</b><span><strong>自动对齐</strong><small>加入成功后拉取本班最新记录</small></span></li>
          </template>
        </ol>
        <el-button v-if="isMonitor" type="primary" :loading="joining" @click="openJoinCode">
          生成 6 位加入码
          <el-icon><ArrowRight /></el-icon>
        </el-button>
        <el-button v-else type="primary" :loading="discovering" @click="discover()">
          找到同班电脑
          <el-icon><ArrowRight /></el-icon>
        </el-button>
      </section>

      <section v-if="conflictsOpen.length" class="collab__attention">
        <header class="collab__section-head">
          <div>
            <span class="collab__section-kicker">需要处理</span>
            <h3>有出入的记录 <span>{{ conflictsOpen.length }}</span></h3>
            <p>两台设备修改了同一个字段。班长确认后，处理结果会再次留痕。</p>
          </div>
          <el-icon class="collab__attention-icon"><WarningFilled /></el-icon>
        </header>
        <!-- R2-1：有出入的记录台账——每条显示双方值，班长定夺（本机/对方/手动合并）。 -->
        <div v-for="conflict in conflictsOpen" :key="conflict.id" class="collab__conflict">
          <div class="collab__conflict-head">
            <span class="collab__row-name">{{ collectionLabel(conflict.collection) }} · {{ conflict.recordId }}</span>
            <el-tag size="small" effect="plain" type="warning">{{ conflict.field || '整条记录' }}</el-tag>
          </div>
          <div class="collab__conflict-vals">
            <span class="collab__conflict-side"><small>本机</small><b>{{ valueText(conflict.local, conflict.field) }}</b></span>
            <span class="collab__conflict-side"><small>对方</small><b>{{ valueText(conflict.remote, conflict.field) }}</b></span>
          </div>
          <div class="collab__conflict-actions">
            <el-button size="small" type="primary" plain @click="resolveConflict(conflict, 'local')">保留本机</el-button>
            <el-button size="small" type="primary" plain @click="resolveConflict(conflict, 'remote')">保留对方</el-button>
            <el-button size="small" @click="resolveConflict(conflict, 'merge')">手动合并</el-button>
          </div>
        </div>
        <p class="collab__manual-hint">保留对方会把这台电脑上的该字段改成对方的值并留痕；手动合并请先在对应页面改好，再回来点「手动合并」记录处理。</p>
      </section>

      <div class="collab__workspace">
        <section class="collab__panel collab__devices">
          <header class="collab__section-head">
            <div>
              <span class="collab__section-kicker">设备网络</span>
              <h3>已连接的设备</h3>
              <p>已配对设备会保留在列表中；发现设备后可立即发起同步。</p>
            </div>
            <el-button size="small" :loading="discovering" @click="discover()">
              <el-icon><Search /></el-icon>刷新
            </el-button>
          </header>

          <div v-if="deviceRows.length" class="collab__device-list">
            <article v-for="device in deviceRows" :key="device.deviceId" class="collab__device">
              <span class="collab__device-avatar">
                <el-icon><Monitor /></el-icon>
              </span>
              <span class="collab__device-copy">
                <span class="collab__device-name">
                  {{ device.name || device.deviceId }}
                  <el-tag v-if="device.isMonitor" type="primary" effect="plain" size="small">班长</el-tag>
                </span>
                <small>
                  {{ device.online ? (device.address ? `${device.address}:${device.port}` : '当前在线') : recentSyncText(device.deviceId) }}
                </small>
              </span>
              <span class="collab__device-state" :class="{ 'is-online': device.online }">
                {{ device.online ? '当前在线' : '等待上线' }}
              </span>
              <el-button
                v-if="device.paired && device.online"
                size="small"
                type="primary"
                plain
                @click="syncNow({ host: device.address, port: device.port, deviceId: device.deviceId })"
              >
                同步
              </el-button>
              <el-button v-else-if="!device.paired && device.online" size="small" disabled>待配对</el-button>
              <el-button v-else link type="danger" size="small" @click="revokeSession(device)">移除</el-button>
            </article>
          </div>
          <div v-else class="collab__mini-empty">
            <span><el-icon><Connection /></el-icon></span>
            <strong>还没有连接设备</strong>
            <p>确保另一台电脑已打开班干部工作平台，并连接同一个 WiFi。</p>
            <el-button size="small" :loading="discovering" @click="discover()">查找同班电脑</el-button>
          </div>
        </section>

        <section class="collab__panel collab__members">
          <header class="collab__section-head">
            <div>
              <span class="collab__section-kicker">固定班子</span>
              <h3>班委成员</h3>
              <p>成员用于记录联系人，不会限制业务数据权限。</p>
            </div>
            <el-button size="small" aria-label="添加班委成员" @click="openMemberDialog()">
              <el-icon><Plus /></el-icon>添加成员
            </el-button>
          </header>

          <div v-if="activeMembers.length" class="collab__member-list">
            <button
              v-for="member in activeMembers"
              :key="member.id"
              type="button"
              class="collab__member"
              @click="openMemberDialog(member)"
            >
              <span class="collab__member-avatar">{{ memberInitial(member.name) }}</span>
              <span>
                <strong>{{ member.name }}</strong>
                <small>{{ member.position || '班委成员' }}</small>
              </span>
              <el-icon><ArrowRight /></el-icon>
            </button>
          </div>
          <button v-else type="button" class="collab__member-empty" @click="openMemberDialog()">
            <span><el-icon><Plus /></el-icon></span>
            <strong>添加第一位班委</strong>
            <small>固定成员会长期保留，可随时编辑或标记离任。</small>
          </button>
          <p v-if="leftMembers.length" class="collab__member-left">
            已离任：{{ leftMembers.map(m => m.name).join('、') }}
          </p>
        </section>
      </div>

      <details class="collab__advanced">
        <summary>
          <span><el-icon><SetUp /></el-icon>连接与诊断</span>
          <small>自动发现失败时，可手动输入地址或运行连接自检</small>
          <el-icon class="collab__advanced-arrow"><ArrowRight /></el-icon>
        </summary>
        <div class="collab__advanced-body">
          <section v-if="!isMonitor">
            <h4>手动连接班长电脑</h4>
            <p>输入班长电脑显示的「本机地址」和 6 位加入码。</p>
            <div class="collab__manual-row">
              <el-input v-model="manualHost" placeholder="班长电脑的本机地址，如 192.168.1.9" />
              <el-input v-model="joinCode" placeholder="6 位加入码" maxlength="6" />
              <el-button :loading="joining" :disabled="!manualHost.trim() || !joinCode.trim()" @click="joinManual">加入</el-button>
            </div>
          </section>
          <section>
            <h4>连接自检</h4>
            <p>本机服务、网络地址和班级状态逐项检查，并给出下一步。</p>
            <el-button :loading="checking" @click="selfCheck">
              <el-icon><SetUp /></el-icon>运行连接自检
            </el-button>
          </section>
        </div>
      </details>
    </template>

    <el-dialog v-model="joinCodeOpen" title="邀请班委加入" width="420px">
      <div class="collab__code-panel">
        <span>一次性加入码</span>
        <strong>{{ joinCode || '------' }}</strong>
        <p>请让班委在「连接与诊断」中输入班长电脑地址和这组数字。加入成功后，这组码立即失效。</p>
      </div>
      <template #footer>
        <el-button @click="joinCodeOpen = false">关闭</el-button>
        <el-button type="primary" :disabled="!joinCode" @click="copyText(joinCode, '加入码已复制')">
          <el-icon><CopyDocument /></el-icon>复制加入码
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="diagnosticOpen" title="连接自检" width="480px">
      <ul class="collab__diagnostic-list">
        <li v-for="(line, i) in selfCheckResult" :key="i">
          <el-icon><InfoFilled /></el-icon>
          <span>{{ line }}</span>
        </li>
      </ul>
      <template #footer>
        <el-button @click="diagnosticOpen = false">关闭</el-button>
        <el-button type="primary" :loading="checking" @click="selfCheck">重新检查</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="memberDialogOpen" :title="memberEditingId ? '编辑班委成员' : '添加班委成员'" width="420px">
      <el-form label-position="top">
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
        <el-button type="primary" @click="saveMember">保存成员</el-button>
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
import {
  ArrowRight, CircleCheck, Connection, CopyDocument, InfoFilled,
  Monitor, Plus, QuestionFilled, Refresh, Search, SetUp, Upload, WarningFilled
} from '@element-plus/icons-vue'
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
  cadreSyncLocalAddress, cadreSyncListAttachments,
  cadreSyncSetAttachments, cadreSyncDownloadBlob,
  cadreSyncUploadBlob, cadreSyncReceivedAttachments,
  onCadreBlobProgress, onCadreBlobReceived
} from '../../utils/cadreSyncBridge'
import { attachmentTransferPlan, transferByteSummary } from './attachmentSync'
import { manifestOf, primaryOwner } from './syncAttachments'

const store = useAppStore()
const router = useRouter()
const tier = useTierStore()
const SYNC_PORT = 41234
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
const joinCodeOpen = ref(false)
const diagnosticOpen = ref(false)
const checking = ref(false)
// R2-6：附件同步进度（同步期间显示，完成置空）。
const attachmentProgress = ref(null)
let stopBlobProgress = null
let stopBlobReceived = null
let activeTransferState = null

function transferTaskKey(type, sha256) {
  return `${type}:${String(sha256 || '').toLowerCase()}`
}

function refreshTransferProgress() {
  const state = activeTransferState
  if (!state) return
  const summary = transferByteSummary(state.files, state.transferred, state.done)
  const now = Date.now()
  state.samples = state.samples.filter((item) => now - item.at <= 4000)
  let bytesPerSecond = 0
  if (state.samples.length >= 2) {
    const first = state.samples[0]
    const last = state.samples[state.samples.length - 1]
    const seconds = Math.max(0.25, (last.at - first.at) / 1000)
    bytesPerSecond = Math.max(0, (last.bytes - first.bytes) / seconds)
  }
  const remaining = Math.max(0, summary.bytesTotal - summary.bytesTransferred)
  attachmentProgress.value = {
    ...attachmentProgress.value,
    done: state.done,
    total: state.files.length,
    name: state.lastName,
    bytesTotal: summary.bytesTotal,
    bytesTransferred: summary.bytesTransferred,
    percent: summary.percent,
    bytesPerSecond,
    etaSeconds: bytesPerSecond > 0 ? Math.ceil(remaining / bytesPerSecond) : 0,
    failed: state.failed
  }
}

function onTransferProgress(progress) {
  const state = activeTransferState
  if (!state) return
  const key = transferTaskKey(progress?.direction || 'download', progress?.sha256)
  if (state.transferred.has(key)) {
    state.transferred.set(key, Math.max(0, Number(progress?.bytesTransferred) || 0))
    state.lastName = String(progress?.name || state.lastName || '')
    const summary = transferByteSummary(state.files, state.transferred, state.done)
    state.samples.push({ at: Date.now(), bytes: summary.bytesTransferred })
    refreshTransferProgress()
  }
}

function formatTransferSpeed(bytesPerSecond) {
  const value = Number(bytesPerSecond) || 0
  if (value <= 0) return ''
  return `${formatBytes(value)}/s`
}

function formatEta(seconds) {
  const value = Math.max(0, Number(seconds) || 0)
  if (!value) return ''
  if (value < 60) return `约 ${value} 秒`
  const minutes = Math.ceil(value / 60)
  return `约 ${minutes} 分钟`
}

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
const activeSessions = computed(() => sessions.value.filter((/** @type {any} */ item) => !item.revokedAt))
const deviceRows = computed(() => {
  /** @type {Map<string, any>} */
  const rows = new Map()
  for (const session of activeSessions.value) {
    rows.set(String(session.deviceId), {
      ...session,
      paired: true,
      online: false,
      address: '',
      port: 0
    })
  }
  for (const peer of peers.value) {
    const id = String(peer.deviceId || '')
    if (!id) continue
    const previous = rows.get(id)
    rows.set(id, {
      ...(previous || {}),
      ...peer,
      paired: Boolean(previous),
      online: true
    })
  }
  return [...rows.values()]
})
const latestSyncText = computed(() => {
  const times = Object.values(status.value?.cursors || {})
    .map((cursor) => cursor && cursor.syncedAt)
    .filter(Boolean)
    .sort()
  if (!times.length) return '尚未完成首次同步'
  return recentSyncTextByTime(String(times[times.length - 1]))
})
const syncHeadline = computed(() => {
  if (syncing.value) return '正在对齐本班数据'
  if (conflictCount.value) return '有记录需要确认'
  if (pendingCount.value) return `${pendingCount.value} 条改动等待同步`
  if (!deviceRows.value.length) return '等待另一台班委电脑'
  return '本班数据已对齐'
})
const syncSummary = computed(() => {
  if (conflictCount.value) return `先处理 ${conflictCount.value} 处字段出入，再继续同步。`
  if (pendingCount.value) return '连接可用后，本机改动会按操作日志发送给班长节点。'
  if (!deviceRows.value.length) return '先连接同一 WiFi 下的设备；完成配对后即可开始同步。'
  return '当前没有待发送记录，也没有未处理冲突。'
})
const syncTone = computed(() => ({
  'is-syncing': syncing.value,
  'is-warning': !syncing.value && conflictCount.value > 0,
  'is-idle': !syncing.value && !conflictCount.value && !deviceRows.value.length,
  'is-ready': !syncing.value && !conflictCount.value && deviceRows.value.length > 0
}))

const COLLECTION_LABELS = /** @type {Record<string,string>} */ ({
  students: '学生档案',
  talks: '谈心谈话',
  attendance: '考勤管理',
  dorm: '宿舍管理',
  leave: '假期动向',
  pcontact: '家长联系',
  stay: '校外住宿',
  discipline: '记过处分',
  focus: '重点学生',
  psych: '心理摸排',
  warnhelp: '学业预警',
  scores: '成绩管理',
  finance: '家庭困难',
  honor: '评优榜样',
  comp: '科创竞赛',
  org: '班团组织',
  party: '党建工作',
  meeting: '主题班会',
  safety: '安全事件'
})

/** @param {string} collection */
function collectionLabel(collection) {
  return COLLECTION_LABELS[String(collection || '')] || String(collection || '记录')
}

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
  return recentSyncTextByTime(String(cur.syncedAt))
}

/** @param {string} value */
function recentSyncTextByTime(value) {
  const d = new Date(value)
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `最近同步 ${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** @param {string} text @param {string} successMessage */
async function copyText(text, successMessage) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(successMessage)
  } catch (_) {
    ElMessage.warning('复制失败，请手动选择文本')
  }
}

/** @param {string} value */
function memberInitial(value) {
  return String(value || '班').trim().slice(0, 1) || '班'
}

/** @param {number} bytes */
function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0)
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

/** @param {any} payload */
function receiveBlobMetadata(payload) {
  const sha256 = String(payload?.sha256 || '').toLowerCase()
  const ownerType = String(payload?.ownerType || '')
  const ownerId = String(payload?.ownerId || '')
  if (!sha256 || !ownerType || !ownerId) return
  const exists = (store.attachments || []).some((item) =>
    item && String(item.sha256 || '').toLowerCase() === sha256
    && item.ownerType === ownerType && item.ownerId === ownerId && !item.deletedAt)
  if (exists) return
  const record = {
    id: String(payload.id || `att-sync-${sha256.slice(0, 12)}`),
    ownerType,
    ownerId,
    name: String(payload.name || ''),
    storedName: String(payload.storedName || `_blobs/${sha256}`),
    sha256,
    bytes: Number(payload.bytes) || 0,
    ext: String(payload.ext || ''),
    source: 'sync'
  }
  store.mutations?.applyBatch?.([{
    collection: 'attachments',
    action: 'create',
    recordId: record.id,
    operationId: `blob-received-${sha256}-${ownerType}-${ownerId}`,
    record,
    revision: 1,
    deviceId: String(payload.sourceDeviceId || 'peer')
  }], { reason: '附件同步落档', notifyAudit: false })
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
async function listRemoteAttachments(target) {
  const entries = []
  let cursor = 0
  for (let page = 0; page < 100; page += 1) {
    const listed = await cadreSyncListAttachments({
      host: target.host,
      port: target.port,
      peerDeviceId: target.deviceId,
      cursor,
      limit: 200,
      maxBytes: 256 * 1024
    })
    if (!listed.ok || !listed.body) break
    const pageEntries = Array.isArray(listed.body.entries)
      ? listed.body.entries
      : (Array.isArray(listed.body.manifest) ? listed.body.manifest : [])
    entries.push(...pageEntries)
    if (listed.body.nextCursor == null) break
    cursor = Number(listed.body.nextCursor)
  }
  return entries
}

async function syncAttachments(target) {
  const entries = await listRemoteAttachments(target)
  const plan = attachmentTransferPlan(store.attachments || [], entries)
  const tasks = [
    ...plan.downloads.map((entry) => ({ type: 'download', entry })),
    ...plan.uploads.map((item) => ({ type: 'upload', item }))
  ]
  if (!tasks.length) return { downloaded: 0, uploaded: 0, failed: 0 }
  const files = tasks.map((task) => {
    const entry = task.type === 'download' ? task.entry : task.item
    return {
      key: transferTaskKey(task.type, entry.sha256),
      bytes: Math.max(0, Number(entry.bytes ?? entry.size) || 0)
    }
  })
  activeTransferState = {
    files,
    transferred: new Map(),
    samples: [],
    done: 0,
    failed: 0,
    lastName: ''
  }
  attachmentProgress.value = { done: 0, total: tasks.length, name: '', percent: 0 }
  refreshTransferProgress()
  let downloadedCount = 0
  let uploadedCount = 0
  let failed = 0
  try {
    let cursor = 0
    const workers = Array.from({ length: Math.min(4, tasks.length) }, async () => {
      while (cursor < tasks.length) {
        const task = tasks[cursor]
        cursor += 1
        const key = files[cursor - 1].key
        const taskName = String((task.entry || task.item)?.name || (task.entry || task.item)?.sha256 || '').slice(0, 40)
        if (activeTransferState) activeTransferState.lastName = taskName
        refreshTransferProgress()
        if (task.type === 'download') {
          const entry = task.entry
          const owner = primaryOwner(entry)
          const attachmentId = `att-sync-${String(entry.sha256).slice(0, 12)}`
          const downloaded = await cadreSyncDownloadBlob({
            host: target.host,
            port: target.port,
            peerDeviceId: target.deviceId,
            sha256: String(entry.sha256),
            bytes: Number(entry.bytes ?? entry.size) || 0,
            fileId: attachmentId,
            ownerType: owner.ownerType,
            ownerId: owner.ownerId,
            ownerRefs: Array.isArray(entry.ownerRefs) ? entry.ownerRefs : [owner],
            name: String(entry.name || ''),
            ext: String(entry.ext || entry.meta?.ext || '')
          })
          if (downloaded.ok) {
            const references = Array.isArray(downloaded.references) && downloaded.references.length
              ? downloaded.references
              : [{ fileId: downloaded.id || attachmentId, ownerType: owner.ownerType, ownerId: owner.ownerId }]
            const operations = references.map((reference, index) => {
              const record = {
                id: String(reference.fileId),
                ownerType: String(reference.ownerType),
                ownerId: String(reference.ownerId),
                name: String(entry.name || ''),
                storedName: String(downloaded.storedName || `_blobs/${entry.sha256}`),
                sha256: String(entry.sha256 || ''),
                bytes: Number(downloaded.bytes) || Number(entry.bytes) || Number(entry.size) || 0,
                ext: String(downloaded.ext || entry.ext || entry.meta?.ext || ''),
                source: 'sync'
              }
              return {
                collection: 'attachments', action: 'create', recordId: record.id,
                operationId: `att-${entry.sha256}-${record.ownerType}-${record.ownerId}-${index}`,
                record, revision: 1, deviceId: target.deviceId
              }
            })
            if (store.mutations && typeof store.mutations.applyBatch === 'function') {
              store.mutations.applyBatch(operations, { reason: '附件同步', notifyAudit: false })
            }
            downloadedCount += 1
            if (activeTransferState) {
              activeTransferState.transferred.set(key, Number(downloaded.bytes) || files[cursor - 1].bytes)
            }
          } else {
            failed += 1
            if (activeTransferState) activeTransferState.failed += 1
          }
        } else {
          const item = task.item
          const uploaded = await cadreSyncUploadBlob({
            host: target.host,
            port: target.port,
            peerDeviceId: target.deviceId,
            sha256: String(item.sha256),
            bytes: Number(item.bytes) || 0,
            fileId: String(item.id || ''),
            ownerType: String(item.ownerType || ''),
            ownerId: String(item.ownerId || ''),
            ownerRefs: Array.isArray(item.ownerRefs) ? item.ownerRefs : undefined,
            name: String(item.name || ''),
            ext: String(item.ext || '')
          })
          if (uploaded.ok) {
            uploadedCount += 1
            if (activeTransferState) {
              activeTransferState.transferred.set(key, Number(item.bytes) || files[cursor - 1].bytes)
            }
          } else {
            failed += 1
            if (activeTransferState) activeTransferState.failed += 1
          }
        }
        if (activeTransferState) activeTransferState.done += 1
        refreshTransferProgress()
      }
    })
    await Promise.all(workers)
  } finally {
    attachmentProgress.value = null
    activeTransferState = null
  }
  return { downloaded: downloadedCount, uploaded: uploadedCount, failed }
}

/** C-9：一键同步（可选目标设备；失败自动重试一次并给原因与下一步）。 */
async function syncNow(peer, options = {}) {
  const quiet = options.quiet === true
  if (isDemoWorkspace.value) {
    if (!quiet) ElMessage.info('本班包含演示数据，暂不参与班内协作')
    return
  }
  syncing.value = true
  try {
    await refreshOutbox()
    // R2-6：发布本机附件清单，让对端能拉取缺失文件。
    await cadreSyncSetAttachments(manifestOf(store.attachments || []))
    const statusNow = await cadreSyncStatus()
    const target = peer
      ? { host: String(peer.host || ''), port: Number(peer.port) || 0, deviceId: String(peer.deviceId || '') }
      : (statusNow.ok && statusNow.status?.hub?.deviceId
          ? { host: String(statusNow.status.hub.host || ''), port: Number(statusNow.status.hub.port) || 0, deviceId: String(statusNow.status.hub.deviceId) }
          : null)
    if (!target || !target.host || !target.port) {
      if (!quiet) ElMessage.info('先找到或加入班长电脑，再点一键同步')
      return
    }
    let cursors = (statusNow.ok && statusNow.status?.cursors) || {}
    let pulledOperations = 0
    for (let page = 0; page < 100; page += 1) {
      const pulled = await cadreSyncPull({
        host: target.host,
        port: target.port,
        peerDeviceId: target.deviceId,
        cursors,
        limit: 300,
        maxBytes: 512 * 1024
      })
      if (!pulled.ok || !Array.isArray(pulled.body?.operations)) {
        if (!quiet) ElMessage.error('拉取记录失败：' + (pulled.reason || pulled.body?.reason || '对方没回应'))
        return
      }
      const receivedPage = pulled.body.operations
      if (receivedPage.length) {
        await receiveIncoming(receivedPage, target.deviceId)
        pulledOperations += receivedPage.length
      }
      if (!pulled.body.hasMore) break
      const refreshed = await cadreSyncStatus()
      cursors = (refreshed.ok && refreshed.status?.cursors) || cursors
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
          if (!quiet) ElMessage.error('同步没完成：' + (retry.reason || retry.body?.reason || '对方没回应') + '。可以点「连接自检」看卡在哪一步')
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
    let attResult = { downloaded: 0, uploaded: 0, failed: 0 }
    try {
      attResult = await syncAttachments(target)
    } catch (_) {
      // 附件同步失败时给一条提示，但不推翻记录同步结果。
      if (!quiet) ElMessage.warning('记录已同步；附件同步未完成，可稍后重试')
    }
    if (!quiet) ElMessage.success(
      `同步完成：收到 ${pulledOperations} 条，送出 ${pushedTotal} 条`
      + (attResult.downloaded || attResult.uploaded
        ? `，附件收 ${attResult.downloaded} / 发 ${attResult.uploaded}`
        : '')
      + (attResult.failed ? `，${attResult.failed} 个附件未完成` : '')
    )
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
  if (!result.ok) {
    ElMessage.warning(result.reason || '生成加入码失败')
    return
  }
  joinCode.value = result.code
  joinCodeOpen.value = true
}

async function discover(quiet = false) {
  discovering.value = true
  try {
    const result = await cadreSyncDiscover({ httpPort: localPort.value })
    peers.value = result.ok ? (result.peers || []) : []
    if (!quiet) {
      if (peers.value.length) ElMessage.success(`找到 ${peers.value.length} 台同班电脑`)
      else ElMessage.info('暂时没有发现同班电脑，可展开「连接与诊断」手动连接')
    }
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
  if (checking.value) return
  checking.value = true
  diagnosticOpen.value = true
  selfCheckResult.value = []
  try {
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
  } catch (error) {
    selfCheckResult.value = [`连接自检没有完成：${error && error.message ? error.message : String(error)}`]
  } finally {
    checking.value = false
  }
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
    stopBlobProgress = onCadreBlobProgress(onTransferProgress)
    stopBlobReceived = onCadreBlobReceived(receiveBlobMetadata)
    const received = await cadreSyncReceivedAttachments()
    if (received.ok && Array.isArray(received.entries)) {
      for (const entry of received.entries) receiveBlobMetadata(entry)
    }
    await refreshOutbox()
    let started = await cadreSyncStart({ port: SYNC_PORT })
    if (!started || !started.ok) started = await cadreSyncStart({ port: 0 })
    if (started && started.ok) localPort.value = Number(started.address?.port) || 0
  }
  await refreshStatus()
  const addr = await cadreSyncLocalAddress()
  if (addr.ok) localAddress.value = String(addr.address || '')
  if (!isDemoWorkspace.value) {
    await discover(true)
    presenceTimer = setInterval(async () => {
      await discover(true)
      const target = deviceRows.value.find((device) => device.paired && device.online && device.address && device.port)
      if (target && !syncing.value) {
        await syncNow({
          host: target.address,
          port: target.port,
          deviceId: target.deviceId
        }, { quiet: true })
      }
    }, 60 * 1000)
  }
})

onBeforeUnmount(() => {
  if (presenceTimer) clearInterval(presenceTimer)
  presenceTimer = null
  if (stopBlobProgress) stopBlobProgress()
  stopBlobProgress = null
  if (stopBlobReceived) stopBlobReceived()
  stopBlobReceived = null
})
</script>

<style scoped>
.collab {
  display: flex;
  width: 100%;
  max-width: 1120px;
  margin-inline: auto;
  flex-direction: column;
  gap: 18px;
}

.collab__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  padding: 4px 2px 2px;
  animation: collab-rise 320ms var(--ease) both;
}

.collab__eyebrow,
.collab__section-kicker {
  margin: 0 0 8px;
  color: var(--accent-ink);
  font-size: var(--fs-2xs);
  font-weight: 650;
  letter-spacing: .08em;
}

.collab__title {
  margin: 0;
  color: var(--text-1);
  font-size: clamp(25px, 2.3vw, 30px);
  font-weight: 700;
  line-height: 1.22;
  letter-spacing: -.03em;
}

.collab__sub {
  max-width: 660px;
  margin: 8px 0 0;
  color: var(--text-3);
  font-size: var(--fs-sm);
  line-height: 1.65;
}

.collab__icons,
.collab__console-actions,
.collab__conflict-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.collab__icons :deep(.el-button) {
  margin-left: 0;
}

.collab__alert {
  margin-bottom: 0;
}

.collab__console {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    "status actions"
    "meta meta"
    "progress progress";
  gap: 20px 28px;
  padding: 24px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background:
    radial-gradient(circle at 100% 0%, var(--accent-soft), transparent 34%),
    var(--card-grad, var(--card));
  box-shadow: var(--sh-sm), inset 0 1px 0 var(--card-hi, rgba(255,255,255,.55));
  animation: collab-rise 380ms var(--ease) both;
}

.collab__console::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 4px;
  background: var(--accent);
}

.collab__console.is-warning::before { background: var(--warn); }
.collab__console.is-ready::before { background: var(--ok); }
.collab__console.is-idle::before { background: var(--line-strong); }

.collab__console-status {
  grid-area: status;
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 16px;
}

.collab__signal {
  position: relative;
  flex: 0 0 auto;
  display: grid;
  width: 52px;
  height: 52px;
  place-items: center;
  border: 1px solid var(--accent-line);
  border-radius: 50%;
  color: var(--accent-ink);
  background: var(--accent-soft);
  font-size: 23px;
}

.collab__signal::after {
  content: "";
  position: absolute;
  inset: -7px;
  border: 1px solid color-mix(in srgb, var(--accent) 13%, transparent);
  border-radius: inherit;
}

.collab__console.is-ready .collab__signal {
  color: var(--success-ink);
  border-color: var(--ok-line);
  background: var(--ok-soft);
}

.collab__console.is-warning .collab__signal {
  color: var(--warn-ink);
  border-color: var(--warn-line);
  background: var(--warn-soft);
}

.collab__console-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}

.collab__console-kicker {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.collab__role {
  padding: 1px 8px;
  border: 1px solid var(--accent-line);
  border-radius: var(--r-pill);
  color: var(--accent-ink);
  background: var(--accent-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.collab__console-copy strong {
  overflow: hidden;
  color: var(--text-1);
  font-size: clamp(19px, 1.8vw, 23px);
  font-weight: 680;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.collab__console-copy small {
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.collab__console-actions {
  grid-area: actions;
  align-self: center;
  justify-content: flex-end;
}

.collab__console-actions :deep(.el-button) {
  min-height: 40px;
  margin-left: 0;
  border-radius: var(--r-sm);
}

.collab__console-actions :deep(.el-button--primary) {
  min-width: 134px;
  font-weight: 650;
  box-shadow: 0 7px 18px color-mix(in srgb, var(--accent) 18%, transparent);
}

.collab__console-meta {
  grid-area: meta;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 18px;
  padding-top: 15px;
  border-top: 1px solid var(--line-2);
  color: var(--text-3);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.collab__console-meta > span,
.collab__address {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.collab__status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-mute);
}

.collab__status-dot.is-online {
  background: var(--ok);
  box-shadow: 0 0 0 4px var(--ok-soft);
}

.collab__address {
  padding: 0;
  border: 0;
  color: var(--text-2);
  background: transparent;
  font: inherit;
  cursor: pointer;
}

.collab__address:hover {
  color: var(--accent-ink);
}

.collab__att-progress {
  grid-area: progress;
  display: grid;
  grid-template-columns: auto minmax(140px, 1fr);
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--card-2);
}

.collab__att-name {
  color: var(--text-2);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.collab__metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
}

.collab__metrics article {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 12px;
  padding: 14px 18px;
  border-left: 1px solid var(--line-2);
}

.collab__metrics article:first-child { border-left: 0; }
.collab__metrics article > span { color: var(--text-3); font-size: var(--fs-xs); font-weight: 600; }
.collab__metrics article > strong { grid-row: 1 / 3; grid-column: 2; align-self: center; color: var(--text-1); font-size: 25px; line-height: 1; font-variant-numeric: tabular-nums; }
.collab__metrics article > small { color: var(--text-3); font-size: var(--fs-2xs); }
.collab__metrics article.is-warning > strong { color: var(--warn-ink); }

.collab__onboarding {
  display: grid;
  grid-template-columns: minmax(220px, .8fr) minmax(0, 1.5fr) auto;
  align-items: center;
  gap: 24px;
  padding: 22px 24px;
  border: 1px dashed var(--accent-line);
  border-radius: var(--r-lg);
  background: color-mix(in srgb, var(--accent-soft) 34%, var(--card));
}

.collab__onboarding-intro h3,
.collab__section-head h3 {
  margin: 0;
  color: var(--text-1);
  font-size: var(--fs-h3);
  font-weight: 650;
}

.collab__onboarding-intro p,
.collab__section-head p {
  margin: 5px 0 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.collab__steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.collab__steps li {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  gap: 9px;
  padding: 11px 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: color-mix(in srgb, var(--card) 88%, transparent);
}

.collab__steps b {
  color: var(--accent-ink);
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.collab__steps span { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.collab__steps strong { color: var(--text-1); font-size: var(--fs-xs); font-weight: 650; }
.collab__steps small { color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.45; }
.collab__onboarding > :deep(.el-button) { margin-left: 0; white-space: nowrap; }

.collab__attention {
  padding: 20px 22px;
  border: 1px solid var(--warn-line);
  border-radius: var(--r-lg);
  background: color-mix(in srgb, var(--warn-soft) 44%, var(--card));
}

.collab__section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.collab__section-head h3 span {
  display: inline-grid;
  min-width: 22px;
  height: 22px;
  margin-left: 4px;
  place-items: center;
  border-radius: var(--r-pill);
  color: var(--warn-ink);
  background: var(--warn-soft);
  font-size: var(--fs-2xs);
}

.collab__attention-icon {
  color: var(--warn-ink);
  font-size: 24px;
}

.collab__conflict {
  margin-top: 14px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--warn-line) 64%, transparent);
  border-radius: var(--r-md);
  background: color-mix(in srgb, var(--card) 82%, transparent);
}

.collab__conflict + .collab__conflict { margin-top: 10px; }
.collab__conflict-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.collab__row-name { color: var(--text-1); font-size: var(--fs-sm); font-weight: 650; }
.collab__conflict-vals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.collab__conflict-side { display: flex; min-width: 0; flex-direction: column; gap: 3px; padding: 10px 12px; border-radius: var(--r-sm); background: var(--card-2); }
.collab__conflict-side small { color: var(--text-3); font-size: var(--fs-2xs); }
.collab__conflict-side b { overflow-wrap: anywhere; color: var(--text-1); font-size: var(--fs-sm); font-weight: 600; }
.collab__conflict-actions { margin-top: 10px; }
.collab__manual-hint { margin: 10px 0 0; color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.55; }

.collab__workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(300px, .75fr);
  gap: 18px;
  align-items: start;
}

.collab__panel {
  min-width: 0;
  padding: 20px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
  box-shadow: var(--sh-xs);
}

.collab__section-head :deep(.el-button) { flex: 0 0 auto; margin-left: 0; }

.collab__device-list { margin-top: 16px; }

.collab__device {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 11px;
  padding: 12px 0;
  border-top: 1px solid var(--line-2);
}

.collab__device:first-child { border-top: 0; padding-top: 0; }
.collab__device-avatar,
.collab__member-avatar {
  display: grid;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 11px;
  color: var(--accent-ink);
  background: var(--accent-soft);
  font-size: 17px;
  font-weight: 650;
}
.collab__device-copy { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
.collab__device-name { display: flex; align-items: center; gap: 7px; min-width: 0; color: var(--text-1); font-size: var(--fs-sm); font-weight: 650; }
.collab__device-name :deep(.el-tag) { height: 19px; }
.collab__device-copy small { overflow: hidden; color: var(--text-3); font-size: var(--fs-2xs); font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }
.collab__device-state { display: inline-flex; align-items: center; gap: 6px; color: var(--text-mute); font-size: var(--fs-2xs); white-space: nowrap; }
.collab__device-state::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--text-mute); }
.collab__device-state.is-online { color: var(--success-ink); }
.collab__device-state.is-online::before { background: var(--ok); box-shadow: 0 0 0 3px var(--ok-soft); }

.collab__mini-empty {
  display: flex;
  min-height: 190px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  padding: 24px;
  text-align: center;
}

.collab__mini-empty > span {
  display: grid;
  width: 44px;
  height: 44px;
  margin-bottom: 10px;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 50%;
  color: var(--accent-ink);
  background: var(--card-2);
  font-size: 20px;
}
.collab__mini-empty strong { color: var(--text-1); font-size: var(--fs-sm); }
.collab__mini-empty p { max-width: 320px; margin: 6px 0 14px; color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.55; }

.collab__member-list { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.collab__member {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  color: var(--text-1);
  background: var(--card-2);
  text-align: left;
  cursor: pointer;
  transition: border-color var(--dur-fast) var(--ease), background var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease);
}
.collab__member:hover { border-color: var(--accent-line); background: var(--card); box-shadow: var(--sh-xs); }
.collab__member > span:nth-child(2) { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.collab__member strong { overflow: hidden; font-size: var(--fs-sm); font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
.collab__member small { color: var(--text-3); font-size: var(--fs-2xs); }
.collab__member > :deep(.el-icon) { color: var(--text-mute); }

.collab__member-empty {
  display: flex;
  width: 100%;
  min-height: 150px;
  margin-top: 16px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  padding: 18px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--r-md);
  color: var(--text-3);
  background: var(--card-2);
  cursor: pointer;
}
.collab__member-empty > span { display: grid; width: 34px; height: 34px; margin-bottom: 8px; place-items: center; border-radius: 50%; color: var(--accent-ink); background: var(--accent-soft); }
.collab__member-empty strong { color: var(--text-1); font-size: var(--fs-sm); }
.collab__member-empty small { margin-top: 4px; font-size: var(--fs-2xs); }
.collab__member-left { margin: 12px 0 0; color: var(--text-3); font-size: var(--fs-2xs); }

.collab__advanced {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}

.collab__advanced summary {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 15px 18px;
  color: var(--text-2);
  cursor: pointer;
  list-style: none;
}
.collab__advanced summary::-webkit-details-marker { display: none; }
.collab__advanced summary > span { display: inline-flex; align-items: center; gap: 8px; color: var(--text-1); font-size: var(--fs-sm); font-weight: 650; }
.collab__advanced summary small { color: var(--text-3); font-size: var(--fs-2xs); }
.collab__advanced-arrow { color: var(--text-mute); transition: transform var(--dur) var(--ease); }
.collab__advanced[open] .collab__advanced-arrow { transform: rotate(90deg); }
.collab__advanced-body { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; padding: 18px; border-top: 1px solid var(--line-2); background: var(--card-2); }
.collab__advanced-body section { min-width: 0; padding: 16px; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--card); }
.collab__advanced-body h4 { margin: 0; color: var(--text-1); font-size: var(--fs-sm); font-weight: 650; }
.collab__advanced-body p { margin: 5px 0 12px; color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.55; }
.collab__manual-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.collab__manual-row :deep(.el-input:first-child) { flex: 1 1 220px; }
.collab__manual-row :deep(.el-input:nth-child(2)) { width: 140px; }

.collab__empty {
  display: flex;
  min-height: 300px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  padding: 36px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  color: var(--text-3);
  background: var(--card);
  text-align: center;
}
.collab__empty-icon { display: grid; width: 50px; height: 50px; margin-bottom: 12px; place-items: center; border-radius: 50%; color: var(--accent-ink); background: var(--accent-soft); font-size: 22px; }
.collab__empty h3 { margin: 0; color: var(--text-1); font-size: var(--fs-h3); }
.collab__empty p { max-width: 440px; margin: 7px 0 0; font-size: var(--fs-sm); line-height: 1.6; }

.collab__code-panel {
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 10px 0 2px;
  text-align: center;
}
.collab__code-panel > span { color: var(--text-3); font-size: var(--fs-xs); }
.collab__code-panel > strong { margin: 10px 0; color: var(--accent-ink); font-family: var(--font-mono, "Cascadia Code", Consolas, monospace); font-size: 38px; letter-spacing: .18em; line-height: 1; }
.collab__code-panel p { max-width: 330px; margin: 0; color: var(--text-3); font-size: var(--fs-xs); line-height: 1.6; }

.collab__diagnostic-list { display: flex; margin: 0; padding: 0; flex-direction: column; gap: 8px; list-style: none; }
.collab__diagnostic-list li { display: flex; align-items: flex-start; gap: 9px; padding: 10px 12px; border-radius: var(--r-sm); color: var(--text-2); background: var(--card-2); font-size: var(--fs-xs); line-height: 1.55; }
.collab__diagnostic-list :deep(.el-icon) { flex: 0 0 auto; margin-top: 2px; color: var(--accent-ink); }

.collab__help { margin: 0; padding-left: 20px; color: var(--text-2); font-size: var(--fs-sm); line-height: 1.9; }
.collab__help-note { color: var(--warn-ink); }

.collab__address:focus-visible,
.collab__member:focus-visible,
.collab__member-empty:focus-visible,
.collab__advanced summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.is-spinning { animation: collab-spin 900ms linear infinite; }

@keyframes collab-rise {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes collab-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 1180px) {
  .collab__console { grid-template-columns: 1fr; grid-template-areas: "status" "actions" "meta" "progress"; gap: 16px; }
  .collab__console-actions { justify-content: flex-start; }
  .collab__onboarding { grid-template-columns: 1fr; gap: 16px; }
  .collab__workspace { grid-template-columns: 1fr; }
}

@media (max-width: 720px) {
  .collab__head { align-items: stretch; flex-direction: column; gap: 16px; }
  .collab__icons :deep(.el-button) { flex: 1; }
  .collab__console { padding: 20px 18px; }
  .collab__console-actions { align-items: stretch; flex-direction: column; }
  .collab__console-actions :deep(.el-button) { width: 100%; }
  .collab__console-copy strong { white-space: normal; }
  .collab__metrics { grid-template-columns: 1fr; }
  .collab__metrics article { border-top: 1px solid var(--line-2); border-left: 0; }
  .collab__metrics article:first-child { border-top: 0; }
  .collab__steps { grid-template-columns: 1fr; }
  .collab__attention,
  .collab__panel { padding: 16px; }
  .collab__device { grid-template-columns: auto minmax(0, 1fr) auto; }
  .collab__device-state { grid-column: 2; }
  .collab__device :deep(.el-button) { grid-column: 3; grid-row: 1 / 3; }
  .collab__conflict-vals,
  .collab__advanced-body { grid-template-columns: 1fr; }
  .collab__advanced summary { grid-template-columns: 1fr auto; }
  .collab__advanced summary small { display: none; }
  .collab__manual-row { align-items: stretch; flex-direction: column; }
  .collab__manual-row :deep(.el-input),
  .collab__manual-row :deep(.el-input:nth-child(2)),
  .collab__manual-row :deep(.el-button) { width: 100%; }
}

@media (prefers-reduced-motion: reduce) {
  .collab__head,
  .collab__console,
  .is-spinning {
    animation: none;
  }

  .collab__member,
  .collab__advanced-arrow {
    transition: none;
  }
}
</style>
