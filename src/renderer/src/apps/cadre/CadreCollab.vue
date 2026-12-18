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

      <!-- M-8：被移出班级 / 加入过期后，先告诉用户怎么重新加入，而不是只显示「同步失败」。 -->
      <el-alert
        v-if="syncSignal.needsRejoin"
        type="warning"
        show-icon
        :closable="false"
        class="collab__alert"
        :title="syncSignal.errorCode === 'SESSION_EXPIRED' ? '加入有效期已过，需要重新加入班级' : '你已被移出班级'"
        :description="syncSignal.errorCode === 'SESSION_EXPIRED'
          ? '请向班长要一个新的 6 位加入码，在「连接与诊断 → 手动连接主节点」里重新加入；本机已有数据不会被删除。'
          : '请联系班长重新邀请。班长在主节点「邀请班委」生成新加入码后，在「连接与诊断 → 手动连接主节点」输入即可；本机已有数据不会被删除。'"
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
              <span class="collab__role">{{ isMonitor ? '主节点' : '副节点' }}</span>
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
          <el-button v-if="!isMonitor" size="large" :disabled="!canRequestMain" :loading="roleRequestBusy" @click="requestMainNode">
            <el-icon><SetUp /></el-icon>{{ roleRequestState === 'pending' ? '等待主节点确认' : '申请主节点' }}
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
          <span v-if="!isMonitor && !hubInfo" class="collab__role-pending">先配对主节点，才能申请接管</span>
          <span v-if="!isMonitor && roleRequestState === 'pending'" class="collab__role-pending">接管申请等待主节点确认</span>
        </div>

        <div class="collab__node-row" aria-label="本机节点">
          <span class="collab__node-label">本机节点</span>
          <el-radio-group size="small" :model-value="currentNodeRole" :disabled="roleRequestBusy" @update:model-value="onNodeRoleChange">
            <el-radio-button value="main">主节点</el-radio-button>
            <el-radio-button value="secondary">副节点</el-radio-button>
            <el-radio-button value="">未设置</el-radio-button>
          </el-radio-group>
          <small class="collab__node-note">主节点是班内裁定角色，与班长职务无关；任何一台电脑都能成为主节点。</small>
          <small v-if="hasOtherMain" class="collab__node-hint">已有主节点，选主节点会发起接管申请。</small>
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
          <small>{{ conflictCount ? '需要主节点确认' : '没有记录出入' }}</small>
        </article>
      </section>

      <section v-if="!deviceRows.length" class="collab__onboarding">
        <div class="collab__onboarding-intro">
          <span class="collab__section-kicker">第一次连接</span>
          <h3>{{ isMonitor ? '主节点这样开始' : '副节点这样开始' }}</h3>
          <p>两台电脑接入同一个可信 WiFi 后，建立一次设备配对，后续同步无需重复输入。</p>
        </div>
        <ol class="collab__steps">
          <template v-if="isMonitor">
            <li><b>01</b><span><strong>邀请班委</strong><small>生成一次性 6 位加入码</small></span></li>
            <li><b>02</b><span><strong>等待连接</strong><small>班委在另一台电脑输入加入码</small></span></li>
            <li><b>03</b><span><strong>开始同步</strong><small>连接建立后一键对齐本班记录</small></span></li>
          </template>
          <template v-else>
            <li><b>01</b><span><strong>找到设备</strong><small>查找同一 WiFi 下的主节点</small></span></li>
            <li><b>02</b><span><strong>输入加入码</strong><small>使用主节点提供的一次性加入码</small></span></li>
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

      <!-- R2-1：有出入的记录台账（B-3 拆进 CollabConflictLedger，处理逻辑仍在本页 resolveConflict） -->
      <CollabConflictLedger
        :conflicts="conflictsOpen"
        :collection-label="collectionLabel"
        :value-text="valueText"
        @resolve="resolveConflict"
      />

      <!-- S-3：未能同步清单——跳过不等于悄悄丢掉，必须看得见原因。 -->
      <section v-if="deadLetters.length" class="collab__deadletter">
        <header class="collab__section-head">
          <div>
            <span class="collab__section-kicker">未能同步</span>
            <h3>{{ deadLetters.length }} 条记录被跳过</h3>
            <p>这些记录没有写入其他电脑，原因如下；其余记录不受影响。</p>
          </div>
          <el-button size="small" @click="clearDeadLetters">已了解，清空</el-button>
        </header>
        <ul class="collab__deadletter-list">
          <li v-for="item in deadLetters.slice(-5).reverse()" :key="item.operationId">
            <strong>{{ collectionLabel(item.collection) }}</strong>
            <span>{{ item.message }}</span>
            <small>{{ item.recordId }}</small>
          </li>
        </ul>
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

          <p v-if="isMonitor" class="collab__handover-hint">
            需要换一台电脑做裁定？让副节点点「申请主节点」，本机在下方确认。
          </p>

          <div v-if="deviceRows.length" class="collab__device-list">
            <article v-for="device in deviceRows" :key="device.deviceId" class="collab__device">
              <span class="collab__device-avatar">
                <el-icon><Monitor /></el-icon>
              </span>
              <span class="collab__device-copy">
                <span class="collab__device-name">
                  {{ device.name || device.deviceId }}
                  <el-tag v-if="device.isMonitor" type="primary" effect="plain" size="small">主节点</el-tag>
                </span>
                <small>
                  {{ device.online ? (device.address ? `${device.address}:${device.port}` : '当前在线')
                    : (device.revoked ? '已被移出班级' : (device.lastSeenAt ? `上次在线 ${recentSyncTextByTime(device.lastSeenAt)}` : recentSyncText(device.deviceId))) }}
                </small>
              </span>
              <span class="collab__device-state" :class="{ 'is-online': device.online, 'is-revoked': device.revoked }">
                {{ device.revoked ? '已撤销' : (device.online ? '当前在线' : '等待上线') }}
              </span>
              <el-button
                v-if="device.revoked"
                size="small"
                disabled
              >已移出</el-button>
              <el-button
                v-else-if="device.paired && device.online"
                size="small"
                type="primary"
                plain
                :loading="syncingDeviceId === device.deviceId"
                :disabled="syncing"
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

          <div v-if="isMonitor && pendingRoleRequests.length" class="collab__role-requests">
            <div class="collab__role-requests-head">
              <strong>主节点接管申请</strong>
              <small>确认后本机转为副节点，裁定权移交给申请方。</small>
            </div>
            <div v-for="r in pendingRoleRequests" :key="r.id" class="collab__role-request">
              <span class="collab__role-request-name">{{ r.fromName || r.fromDeviceId }}</span>
              <span class="collab__role-request-actions">
                <el-button size="small" type="primary" @click="decideRoleRequest(r.id, true)">同意</el-button>
                <el-button size="small" @click="decideRoleRequest(r.id, false)">拒绝</el-button>
              </span>
            </div>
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
              <small class="collab__member-lan">
                {{ member.lanName || '未绑定局域网' }}<template v-if="member.deviceId"> · {{ memberOnline(member) ? '在线' : '离线' }}</template>
              </small>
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
            <h4>手动连接主节点</h4>
            <p>输入主节点显示的「本机地址」和 6 位加入码。</p>
            <div class="collab__manual-row">
              <el-input v-model="manualHost" placeholder="主节点的本机地址，如 192.168.1.9" />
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
            <el-button size="small" @click="exportTrace">
              <el-icon><Download /></el-icon>导出一份同步记录（{{ traceCount }} 条）
            </el-button>
          </section>
          <section>
            <h4>新设备补历史（基线）</h4>
            <p>
              局域网同步只传「改动」，不传存量：全新电脑加入后是空库。让班长在主节点「班级交接导出」一份，
              在这里导入即可补齐全班历史（只接受与本机班级编号一致的包）。
            </p>
            <el-button :loading="importingBaseline" @click="importBaseline">
              <el-icon><Upload /></el-icon>导入本班交接包作为基线
            </el-button>
          </section>
          <section>
            <h4>网络与隐私</h4>
            <p>
              班内同步只走局域网、不经过服务器；但同一 WiFi 下懂技术的人仍可能截获通信内容。
              请只在班级自己的可信网络里使用，不要在公共 WiFi / 访客网络下同步。
            </p>
          </section>
          <section>
            <h4>退出班级 / 换班</h4>
            <p>
              先导出交接包，再退出：退出会解除班级绑定、停止协作，并清空同步流水与同步附件缓存；
              本机已有记录与业务附件原文件不会被删除。
            </p>
            <el-button type="warning" plain :loading="leaving" @click="leaveClass">
              退出当前班级
            </el-button>
          </section>
        </div>
      </details>
    </template>

    <el-dialog v-model="joinCodeOpen" title="邀请班委加入" width="420px">
      <div class="collab__code-panel">
        <span>一次性加入码</span>
        <strong>{{ joinCode || '------' }}</strong>
        <p>请让副节点在「连接与诊断」中输入主节点地址和这组数字。加入成功后，这组码立即失效。</p>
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
          <el-form-item label="局域网名称">
            <el-select
              v-model="memberForm.deviceId"
              filterable
              clearable
              placeholder="选择已发现/已配对设备（可留空）"
              style="width: 100%"
              @change="onMemberDeviceChange"
            >
              <el-option
                v-for="device in deviceRows"
                :key="device.deviceId"
                :label="device.name || device.deviceId"
                :value="device.deviceId"
              />
            </el-select>
            <el-input
              v-model="memberForm.lanName"
              maxlength="40"
              placeholder="设备在局域网中显示的名称"
              style="margin-top: 6px"
            />
            <div class="form-tip">用于把成员和班内同步设备对上；不是 IP，也不是单独名单。</div>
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
          <li>点「找到同班电脑」，选中主节点那台；</li>
          <li>输入主节点给的 6 位加入码；</li>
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
  Download, Monitor, Plus, QuestionFilled, Refresh, Search, SetUp, Upload, WarningFilled
} from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { useTierStore } from '../../features/tierStore'
import { useCadreWorkspace } from './cadreWorkspace'
import CollabConflictLedger from './CollabConflictLedger.vue'
import { useCadreIdentity } from './cadreIdentity'
import { ensureSyncIncoming } from './syncIncomingService'
import {
  beginSyncAttempt, completeSync, failSync, recordDiscoveredPeers, recordMonitorHello,
  syncSignal, updateSyncSignal
} from './syncStatusSignal'
import { buildConflictResolution, buildWireOperations } from './cadreSync'
import {
  cadreSyncDiagnostics, cadreSyncDiscover, cadreSyncGeneratePairCode,
  cadreSyncHello, cadreSyncInit, cadreSyncPair,
  cadreSyncResolveConflict, cadreSyncRevoke, cadreSyncSetOutbox, cadreSyncStart, cadreSyncStatus,
  cadreSyncUnbind,
  cadreSyncLocalAddress, onCadreBlobProgress,
  cadreSyncRequestNodeRole, cadreSyncNodeRoleState, cadreSyncListNodeRoleRequests, cadreSyncDecideNodeRole
} from '../../utils/cadreSyncBridge'
import { transferByteSummary } from './attachmentSync'
import { DEFAULT_CADRE_SYNC_PORT, runCadreSyncCycle, transferTaskKey } from './cadreSyncCycle'
import { recordSyncTrace, exportSyncTrace, syncTraceCount } from './syncTrace'
import { openClassPackage } from '../../utils/ebridge'
import { decryptBackup } from '../../utils/crypto'
import { applyClassPackageImport, buildClassPackageImport } from '../../utils/cadre/classPackageImport'

const store = useAppStore()
const router = useRouter()
const tier = useTierStore()
const SYNC_PORT = DEFAULT_CADRE_SYNC_PORT
const { workspace, hasWorkspace, setNodeRole, adoptClassId, clearWorkspace } = useCadreWorkspace(store)
const identity = useCadreIdentity(store)

const syncing = ref(false)
const syncingDeviceId = ref('')
const joining = ref(false)
const leaving = ref(false)
const importingBaseline = ref(false)
const discovering = ref(false)
const status = ref(null)
const peers = ref([])
const joinCode = ref('')
const manualHost = ref('')
const localAddress = ref('')
const localPort = ref('')
const selfCheckResult = ref([])
/** S-3：「未能同步」清单（跳过原因可见）。 */
const deadLetters = ref([])
const helpOpen = ref(false)
const joinCodeOpen = ref(false)
const diagnosticOpen = ref(false)
const checking = ref(false)
// R2-6：附件同步进度（同步期间显示，完成置空）。
const attachmentProgress = ref(null)
let stopBlobProgress = null
let activeTransferState = null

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

function beginAttachmentQueue(files) {
  activeTransferState = {
    files: Array.isArray(files) ? files : [],
    transferred: new Map(),
    samples: [],
    done: 0,
    failed: 0,
    lastName: ''
  }
  attachmentProgress.value = {
    done: 0,
    total: activeTransferState.files.length,
    name: '',
    percent: 0
  }
  refreshTransferProgress()
}

function markAttachmentTask(task) {
  if (!activeTransferState || !task) return
  const entry = task.entry || task.item
  activeTransferState.lastName = String(entry?.name || entry?.sha256 || '').slice(0, 40)
  refreshTransferProgress()
}

function markAttachmentDone(result) {
  if (!activeTransferState || !result) return
  if (result.ok) recordSyncTrace('attachment', `${result.key} ${Number(result.bytes) || 0}B`)
  else recordSyncTrace('attachment-error', String(result.error || result.key).slice(0, 120))
  if (result.ok) activeTransferState.transferred.set(result.key, Number(result.bytes) || 0)
  else activeTransferState.failed += 1
  activeTransferState.done += 1
  refreshTransferProgress()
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
// A-3b-2：主节点接管（申请 + 原主节点确认）。
const roleRequestBusy = ref(false)
const roleRequests = ref([])
const roleRequestState = ref('')
let rolePollTimer = null
let roleRequestsTimer = null

const pendingRoleRequests = computed(() =>
  roleRequests.value.filter((/** @type {any} */ item) => item && item.status === 'pending'))
const hubInfo = computed(() => status.value?.hub || null)
const canRequestMain = computed(() =>
  !isMonitor.value && !!hubInfo.value && roleRequestState.value !== 'pending')
const currentNodeRole = computed(() => workspace.value?.nodeRole || '')
const hasOtherMain = computed(() =>
  deviceRows.value.some((/** @type {any} */ device) => device.isMonitor && String(device.deviceId) !== String(deviceId.value)))
const deviceName = computed(() => String(store.settings?.userName || '本机'))
const pendingCount = computed(() => (store.mutations?.outbox?.() || []).filter((/** @type {any} */ o) => o.status === 'pending').length)
const sessions = computed(() => (status.value && Array.isArray(status.value.sessions)) ? status.value.sessions : [])
const sessionCount = computed(() => sessions.value.filter((/** @type {any} */ s) => !s.revokedAt).length)
const conflictCount = computed(() => (status.value && Array.isArray(status.value.conflicts)) ? status.value.conflicts.filter((/** @type {any} */ c) => c.status === 'open').length : 0)
const conflictsOpen = computed(() => (status.value && Array.isArray(status.value.conflicts)) ? status.value.conflicts.filter((/** @type {any} */ c) => c.status === 'open') : [])
const activeSessions = computed(() => sessions.value.filter((/** @type {any} */ item) => !item.revokedAt))
const revokedSessions = computed(() => sessions.value.filter((/** @type {any} */ item) => !!item.revokedAt))
const deviceRows = computed(() => {
  /** @type {Map<string, any>} */
  const rows = new Map()
  for (const session of activeSessions.value) {
    // M-8：每台设备的最近活动时间与有效期，供协作页判定「在线 / 离线 / 已撤销」。
    rows.set(String(session.deviceId), {
      ...session,
      paired: true,
      online: false,
      address: '',
      port: 0,
      revoked: false,
      lastSeenAt: session.lastSeenAt || '',
      expiresAt: session.expiresAt || ''
    })
  }
  // M-8：已撤销的设备保留一行（不可再同步），提示「已被移出班级」。
  for (const session of revokedSessions.value) {
    const id = String(session.deviceId || '')
    if (!id || rows.has(id)) continue
    rows.set(id, {
      ...session,
      paired: true,
      online: false,
      address: '',
      port: 0,
      revoked: true,
      lastSeenAt: session.lastSeenAt || '',
      expiresAt: session.expiresAt || ''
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
      // M-8：已撤销设备不应该因为被发现而显示成「在线」，否则用户会以为它还连着。
      online: previous?.revoked ? false : true,
      revoked: previous?.revoked === true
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
  if (conflictCount.value) return '有两台设备改同一条，需要选版本'
  if (pendingCount.value) return `${pendingCount.value} 条改动等待同步`
  if (!deviceRows.value.length) return '等待另一台班委电脑'
  return '本班数据已对齐'
})
const syncSummary = computed(() => {
  if (conflictCount.value) return `先处理 ${conflictCount.value} 处双端修改（两台设备改了同一条），再继续同步。`
  if (pendingCount.value) return '连接可用后，本机改动会按操作日志发送给主节点。'
  if (!deviceRows.value.length) return '先连接同一 WiFi 下的设备；完成配对后即可开始同步。'
  return '当前没有待发送记录，也没有两台设备改同一条的情况。'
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

/** R2-1：定夺冲突（本机/对方/手动合并），全部留痕。 */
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
  // M-3 / M-4：按 fields 逐个字段写回；删除冲突单独走 delete，不再生产 `"name、phone"` 伪字段。
  const plan = buildConflictResolution(store, conflict, resolution)
  if (plan && plan.type === 'delete') {
    const deleted = await store.mutations?.deleteRecord?.({
      collection: plan.collection,
      id: plan.id,
      reason: '冲突裁定：接受对方删除'
    })
    // 记录已经被删掉也算达成目的，不挡着用户把冲突关掉。
    if (deleted && deleted.ok === false && deleted.conflict?.code !== 'record-not-found') {
      ElMessage.error(deleted.conflict?.message || '执行删除失败')
      return
    }
  } else if (plan && plan.type === 'update') {
    const result = await store.mutations?.updateRecord?.({
      collection: plan.collection,
      id: plan.id,
      patch: plan.patch,
      reason: '冲突裁定：保留对方'
    })
    if (!result || !result.ok) {
      // L-11：失败要说清「记录变了」还是「记录没了」，让用户知道下一步。
      const code = result?.conflict?.code || ''
      if (code === 'record-not-found') {
        ElMessage.warning('这条记录已被删除，请刷新后重新处理这条冲突')
      } else if (code === 'revision-mismatch') {
        ElMessage.warning('记录刚被改过，请重新看一下两边的值再裁定')
      } else {
        ElMessage.error(result?.conflict?.message || '写入对方的值失败')
      }
      return
    }
  }
  const done = await cadreSyncResolveConflict({ id: conflict.id, resolution })
  if (!done.ok) return ElMessage.warning(done.reason || '处理失败')
  const fieldText = Array.isArray(conflict.fields) && conflict.fields.length
    ? conflict.fields.join('、')
    : (conflict.field || '整条')
  recordSyncTrace('conflict-resolved', `${conflict.collection || '?'}.${fieldText} → ${resolution}`)
  ElMessage.success(resolution === 'merge'
    ? '已记录为手动合并'
    : resolution === 'local' ? '已保留本机' : (conflict.kind === 'delete' ? '已接受对方删除' : '已保留对方'))
  await refreshStatus()
}

/** C-12：每台已连接设备最近一次同步时间（S-2：拉取位点在 peers，推送在 cursors）。 */
function recentSyncText(deviceIdValue) {
  const cur = status.value && status.value.cursors && status.value.cursors[deviceIdValue]
  const peer = status.value && status.value.peers && status.value.peers[deviceIdValue]
  const at = (cur && cur.syncedAt) || (peer && peer.lastServedAt)
  if (!at) return '还没有同步过'
  return recentSyncTextByTime(String(at))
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

async function refreshStatus() {
  const result = await cadreSyncStatus()
  if (result.ok && result.status) {
    status.value = result.status
    localPort.value = Number(result.status.address?.port) || 0
    updateSyncSignal(result.status, pendingCount.value, { isMonitor: isMonitor.value })
  }
  // S-3：未能同步清单随状态一起刷新（不是「静默跳过」，要看得见）。
  deadLetters.value = store.mutations?.deadLetters?.() || []
}

/** S-3：清空未能同步清单（用户已知道原因、决定不再处理时）。 */
function clearDeadLetters() {
  const result = store.mutations?.clearDeadLetters?.()
  deadLetters.value = store.mutations?.deadLetters?.() || []
  if (result?.removed) ElMessage.success(`已清空 ${result.removed} 条未能同步记录`)
}

/** A-3b-2：主节点加载收到的接管申请。 */
async function loadRoleRequests() {
  if (!isMonitor.value) { roleRequests.value = []; return }
  const result = await cadreSyncListNodeRoleRequests()
  if (result && result.ok && Array.isArray(result.requests)) roleRequests.value = result.requests
}

function stopRolePolling() {
  if (rolePollTimer) { clearInterval(rolePollTimer); rolePollTimer = null }
}

/** A-3b-2：申请方轮询，主节点确认后本机转为主节点。 */
async function pollRoleState() {
  const hub = hubInfo.value
  if (!hub || !hub.deviceId) return
  const result = await cadreSyncNodeRoleState({
    peerDeviceId: hub.deviceId, host: hub.host, port: hub.port
  })
  const request = result && result.ok && result.body ? result.body.request : null
  if (!request) return
  if (request.status === 'granted') {
    stopRolePolling()
    roleRequestState.value = 'granted'
    setNodeRole('main')
    ElMessage.success('已接管主节点，本机现在负责处理双端修改')
    await refreshStatus()
  } else if (request.status === 'rejected') {
    stopRolePolling()
    roleRequestState.value = 'rejected'
    ElMessage.warning('主节点拒绝了接管申请')
  }
}

/** A-3b-2：副节点申请成为主节点。 */
async function requestMainNode() {
  const hub = hubInfo.value
  if (!hub || !hub.deviceId || roleRequestBusy.value) return
  roleRequestBusy.value = true
  try {
    const result = await cadreSyncRequestNodeRole({
      peerDeviceId: hub.deviceId, host: hub.host, port: hub.port
    })
    if (!result || !result.ok) {
      ElMessage.error((result && result.reason) || '接管申请发送失败')
      return
    }
    roleRequestState.value = 'pending'
    ElMessage.success('已提交接管申请，等待主节点确认')
    stopRolePolling()
    rolePollTimer = setInterval(pollRoleState, 2000)
  } finally {
    roleRequestBusy.value = false
  }
}

/** A-3b-2：主节点确认/拒绝接管；确认后本机转为副节点。 */
async function decideRoleRequest(id, approve) {
  const result = await cadreSyncDecideNodeRole({ id, decision: approve ? 'granted' : 'rejected' })
  if (!result || !result.ok) {
    ElMessage.error((result && result.reason) || '接管申请处理失败')
    return
  }
  if (approve) {
    setNodeRole('secondary')
    ElMessage.success('已移交主节点，本机转为副节点')
  } else {
    ElMessage.info('已拒绝接管申请')
  }
  await loadRoleRequests()
  await refreshStatus()
}

/** B-24：本机节点控制——已有主节点时选主节点必须走接管申请。 */
async function onNodeRoleChange(next) {
  const value = next === 'main' || next === 'secondary' ? next : ''
  if (value === currentNodeRole.value) return
  if (value === 'main') {
    if (hasOtherMain.value) {
      if (!hubInfo.value) {
        ElMessage.warning('先配对主节点，再申请接管')
        return
      }
      await requestMainNode()
      return
    }
    setNodeRole('main')
    ElMessage.success('本机已设为班内主节点')
    await refreshStatus()
    return
  }
  if (isMonitor.value) {
    try {
      await ElMessageBox.confirm(
        '本机将不再负责处理班内双端修改；如果班里没有其他主节点，这些修改会转为人工处理。确定切换吗？',
        '切换本机节点',
        { type: 'warning', confirmButtonText: '确认切换', cancelButtonText: '取消' }
      )
    } catch (_) {
      return
    }
  }
  setNodeRole(value)
  ElMessage.success(value === 'secondary' ? '本机已设为副节点' : '本机节点已设为未设置')
  await refreshStatus()
}

async function refreshOutbox() {
  await cadreSyncSetOutbox(buildWireOperations(store, deviceId.value))
}

/** C-9：一键同步（可选目标设备；失败自动重试一次并给原因与下一步）。 */
async function syncNow(peer, options = {}) {
  const quiet = options.quiet === true
  if (isDemoWorkspace.value) {
    if (!quiet) ElMessage.info('本班包含演示数据，暂不参与班内协作')
    return
  }
  syncing.value = true
  syncingDeviceId.value = peer?.deviceId ? String(peer.deviceId) : 'all'
  beginSyncAttempt()
  try {
    await refreshOutbox()
    const result = await runCadreSyncCycle({
      store,
      deviceId: deviceId.value,
      isMonitor: isMonitor.value,
      target: peer
        ? { host: String(peer.host || ''), port: Number(peer.port) || 0, deviceId: String(peer.deviceId || '') }
        : undefined,
      onAttachmentQueue: beginAttachmentQueue,
      onAttachmentTask: markAttachmentTask,
      onAttachmentDone: markAttachmentDone
    })
    if (!result.ok) {
      recordSyncTrace('sync-error', String(result.reason || '未知原因').slice(0, 120))
      if (!quiet) {
        ElMessage.error(/主节点/.test(String(result.reason || ''))
          ? result.reason
          : `同步没完成：${result.reason || '对方没回应'}。可以点「连接自检」看卡在哪一步`)
      }
      failSync(String(result.reason || '同步失败'), {
        monitorOffline: /主节点|连接|没回应|超时|offline/i.test(String(result.reason || ''))
      })
      return
    }
    completeSync(result, {
      isMonitor: isMonitor.value,
      remoteHead: result.monitorHead,
      remoteBusy: result.monitorBusy
    })
    recordSyncTrace('sync', `完成：收 ${result.pulled} 送 ${result.pushed} 附件收 ${result.downloaded || 0} 发 ${result.uploaded || 0}` + (result.failed ? ` 失败 ${result.failed}` : ''))
    if (!quiet) {
      ElMessage.success(
        `同步完成：收到 ${result.pulled} 条，送出 ${result.pushed} 条`
        + (result.downloaded || result.uploaded
          ? `，附件收 ${result.downloaded} / 发 ${result.uploaded}`
          : '')
        + (result.failed ? `，${result.failed} 个附件未完成` : '')
      )
    }
  } catch (error) {
    const reason = (error && error.message) || String(error)
    failSync(reason, { monitorOffline: true })
    if (!quiet) ElMessage.error('同步没完成：' + reason)
  } finally {
    syncing.value = false
    syncingDeviceId.value = ''
    attachmentProgress.value = null
    activeTransferState = null
    await refreshStatus()
  }
}

async function openJoinCode() {
  if (isDemoWorkspace.value) {
    ElMessage.info('本班包含演示数据，暂不生成加入码')
    return
  }
  // U-11：生成失败/异常都要有反馈，不再静默（"点了没反应"）。
  try {
    const result = await cadreSyncGeneratePairCode({ ttlMs: 5 * 60 * 1000 })
    if (!result.ok) {
      ElMessage.warning(result.reason || '生成加入码失败')
      return
    }
    joinCode.value = result.code
    joinCodeOpen.value = true
    recordSyncTrace('pair-code', '生成 6 位加入码')
  } catch (e) {
    ElMessage.error(`生成加入码失败：${(e && e.message) || e}`)
  }
}

async function discover(quiet = false) {
  discovering.value = true
  try {
    const result = await cadreSyncDiscover({ httpPort: localPort.value })
    peers.value = result.ok ? (result.peers || []) : []
    recordDiscoveredPeers(peers.value)
    if (!quiet) {
      recordSyncTrace('discover', `发现 ${peers.value.length} 台同班电脑`)
      if (peers.value.length) ElMessage.success(`找到 ${peers.value.length} 台同班电脑`)
      else ElMessage.info('暂时没有发现同班电脑，可展开「连接与诊断」手动连接')
    }
  } catch (e) {
    // U-11：发现失败如实说清，不再静默。
    peers.value = []
    if (!quiet) ElMessage.error(`查找同班电脑失败：${(e && e.message) || e}`)
  } finally {
    discovering.value = false
  }
}

// Q-9：每 30 秒自动找一次同班电脑，成员电脑在列表里显示「已上线」（页面打开期间）。
let presenceTimer = null

/** C-9：手动连接——单框地址（自动补端口），加入后记住主节点并自动同步。 */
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
      ElMessage.error('连不上主节点：' + (greeted.reason || '请确认两台电脑连同一个 WiFi'))
      return
    }
    const hubClassId = String(greeted.body?.classId || '')
    recordMonitorHello(greeted.body)
    if (!hubClassId) return ElMessage.error('主节点还没有绑定班级')
    const hubName = String(greeted.body?.peer?.className || greeted.body?.peer?.name || '该班级')
    const hubDevice = String(greeted.body?.peer?.name || greeted.body?.peer?.deviceId || '主节点')

    // S-1：先对齐班级编号，再配对。只配对不回写 classId 的话，加入会「成功」，
    // 但随后每一次 /hello 与 /pull 都会被 authorize 判「班级不一致」。
    if (String(classId.value || '') !== hubClassId) {
      const studentCount = Array.isArray(store.students) ? store.students.length : 0
      const detail = studentCount
        ? `主节点：${hubDevice}。本机已有 ${studentCount} 条学生档案：加入后数据仍保留，但会与「${hubName}」的记录混在一起，事后无法自动区分。建议先「交接导出」一份再决定。`
        : `主节点：${hubDevice}。本机还没有学生档案，可以安全加入「${hubName}」。`
      try {
        await ElMessageBox.confirm(detail, `加入「${hubName}」？`, {
          type: studentCount ? 'warning' : 'info',
          confirmButtonText: '确认加入',
          cancelButtonText: '取消'
        })
      } catch (_) {
        return
      }
      // 先让主进程接受新班级编号（单班不变式在那一侧判断，见 syncRuntime.init），
      // 成功后再改本机工作区。顺序反过来会出现"界面已经显示新班、主进程仍绑着旧班"
      // 的死结：之后每次 init 都被 class-rebind-blocked 挡住，用户看不出原因。
      const reinitialized = await cadreSyncInit({
        deviceId: deviceId.value,
        classId: hubClassId,
        name: deviceName.value,
        isMonitor: false,
        className: String(workspace.value?.name || hubName)
      })
      if (!reinitialized?.ok) return ElMessage.error(reinitialized?.reason || '同步服务重新初始化失败')
      const adopted = adoptClassId(hubClassId, { force: true })
      if (!adopted.ok) return ElMessage.error(adopted.reason || '对齐班级编号失败')
      recordSyncTrace('join-class', `本机班级编号已对齐主节点 ${hubClassId.slice(0, 12)}…`)
    }

    const paired = await cadreSyncPair({
      host, port: port || 41234, deviceId: deviceId.value, classId: hubClassId,
      name: deviceName.value, isMonitor: false, pairCode: code
    })
    if (!paired.ok) {
      recordSyncTrace('join-error', String(paired.reason || paired.body?.reason || '加入码不对或已用过').slice(0, 120))
      return ElMessage.error('加入失败：' + (paired.reason || paired.body?.reason || '加入码不对或已用过'))
    }
    joinCode.value = ''
    recordSyncTrace('join', `加入「${hubName}」成功`)
    ElMessage.success(`已加入「${hubName}」，正在自动同步…`)
    await refreshStatus()
    await refreshOutbox()
    await syncNow()
  } finally {
    joining.value = false
  }
}

/**
 * M-5：新设备基线。同步通道只传增量，新电脑加入后是空库；用本班交接包补齐历史。
 * 只接受 classId 与本机一致的包（M-2），加密模块要口令。
 */
async function importBaseline() {
  if (importingBaseline.value) return
  importingBaseline.value = true
  try {
    const opened = await openClassPackage()
    if (!opened.ok) {
      if (!opened.canceled) ElMessage.error(opened.error || '班级包读取失败')
      return
    }
    const packageClassId = String(opened.manifest?.classId || '')
    if (packageClassId && packageClassId !== String(classId.value || '')) {
      ElMessage.error('这个包不是本班的（班级编号不一致），不能作为本机基线')
      return
    }
    const modules = { ...opened.modules }
    if (opened.manifest.encrypted && Array.isArray(opened.manifest.sensitiveModules)) {
      try {
        const { value } = await ElMessageBox.prompt(
          '这个班级包包含加密的敏感模块，请输入导出时设置的口令。',
          '输入口令',
          { inputType: 'password', inputPlaceholder: '请输入口令', confirmButtonText: '解密', cancelButtonText: '取消' }
        )
        for (const key of opened.manifest.sensitiveModules) {
          if (key in modules) modules[key] = await decryptBackup(modules[key], String(value || ''))
        }
      } catch (error) {
        if (error === 'cancel' || error === 'close') return
        ElMessage.error(error?.message || '口令错误或包已损坏')
        return
      }
    }
    const plan = buildClassPackageImport(store, opened.manifest, modules)
    const applied = applyClassPackageImport(store, plan)
    if (!applied.ok) {
      ElMessage.error(applied.conflict?.message || '基线导入失败，现有数据没有改变')
      return
    }
    recordSyncTrace('baseline-import', `导入基线 ${plan.operations.length} 条操作`)
    ElMessage.success(`基线已导入：生效 ${plan.modules.reduce((sum, item) => sum + item.added + item.updated, 0)} 条`)
    await refreshStatus()
  } catch (error) {
    ElMessage.error(error?.message || '基线导入失败')
  } finally {
    importingBaseline.value = false
  }
}

/**
 * L-8：退出班级 / 换班。没有这个出口时，一届用完只能「恢复出厂」把全部数据清掉。
 *
 * 5.3.1 起这里必须走 `unbind`（解除绑定 + 清同步流水），不能只 `stop` + 清工作区：
 * 同步层的操作日志没有 classId，新班级第一次 /pull 会把上一个班的操作取走。
 * 主进程已经从另一头堵住了这条路（`class-rebind-blocked`），这里是配套的钥匙。
 */
async function leaveClass() {
  if (leaving.value) return
  // S2-3（P1-8）：退出 = 解除绑定 + 清同步层，业务记录按 N-1 选项 C「保留本机但
  // 打旧班标记」。第一道确认先把「会清理什么 / 保留什么」说清，避免用户以为退出
  // 就等于归档或销毁。
  const studentCount = Array.isArray(store.students) ? store.students.length : 0
  try {
    await ElMessageBox.confirm(
      '退出后会：\n'
      + '· 解除本机班级绑定、停止班内协作服务；\n'
      + '· 清空本机的同步流水、设备配对与同步附件缓存；\n'
      + `· 本机当前仍保留 ${studentCount} 名学生及考勤/谈话等业务记录，这些记录<b>不会删除</b>，`
      + '也不会自动归入新班级，加入新班前请自行确认处理方式。\n\n'
      + '换班前强烈建议先「班级交接导出」一份 .ewclass 留档，再把数据交给辅导员。',
      '退出当前班级？',
      {
        type: 'warning',
        confirmButtonText: '我已知晓，继续退出',
        cancelButtonText: '取消',
        dangerouslyUseHTMLString: true
      }
    )
    // 第二道门槛：业务记录保留本机、且未验证用户是否已导出交接包，再确认一次。
    if (studentCount > 0) {
      await ElMessageBox.confirm(
        `本机还保留着 ${studentCount} 名学生的业务记录（谈话、考勤、心理等）。`
        + '退出后这些记录不会归档到新班，也不会随交接自动上交。\n\n'
        + '若尚未「班级交接导出」，请先取消后去导出；确认已处理完毕再退出。',
        '业务记录尚未随退出清除',
        { type: 'warning', confirmButtonText: '我已经处理，仍要退出', cancelButtonText: '取消' }
      )
    }
  } catch (_) {
    return
  }
  leaving.value = true
  try {
    const unbound = await cadreSyncUnbind().catch(() => null)
    if (!unbound || unbound.ok === false) {
      // 绑定没解开就清工作区，界面会显示"未绑定"而主进程仍绑着旧班：
      // 下一次 init 会被 class-rebind-blocked 挡住，用户看到的是一个查不出原因的死结。
      ElMessage.error((unbound && unbound.reason) || '解除班级绑定失败，请稍后重试')
      return
    }
    // N-1（选项 C）：退出时保留旧班业务数据，但打上「旧班」标记，避免与新班数据混在一起分不清。
    const leftWorkspace = workspace.value || {}
    store.settings = {
      ...store.settings,
      cadrePreviousClass: {
        classId: String(leftWorkspace.classId || ''),
        name: String(leftWorkspace.name || ''),
        leftAt: new Date().toISOString(),
        // 这些是当时留在本机的记录条数，给「归档提示」一个数量级参考。
        recordCounts: {
          students: Array.isArray(store.students) ? store.students.length : 0,
          attendance: Array.isArray(store.attendance) ? store.attendance.length : 0
        }
      }
    }
    store.markDirty?.('settings')
    clearWorkspace()
    recordSyncTrace('leave-class', '退出班级，解除工作区绑定并清空同步流水')
    ElMessage.success('已退出班级，请重新创建工作区或加入新的班级')
    router.push('/')
  } finally {
    leaving.value = false
  }
}

/** A-2：导出一份同步记录（JSONL），真机验收留档用。 */
const traceCount = computed(() => syncTraceCount())
function exportTrace() {
  const text = exportSyncTrace()
  const blob = new Blob([text], { type: 'application/x-ndjson' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `同步记录-${new Date().toISOString().slice(0, 10)}.jsonl`
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success(`已导出 ${syncTraceCount()} 条同步记录`)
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
    // L-1：同步配置损坏时已自动备份并重置，这里必须说清「要重新配对」。
    if (st.ok && st.status?.loadIssue?.code === 'state-corrupt') {
      lines.push(`①-1 同步配置曾损坏：原文件已备份为 ${st.status.loadIssue.backup || '（备份失败）'}，本机需要重新加入班级`)
    }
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
    const transferMode = String(st.ok ? st.status?.blobTransferMode || '' : '')
    if (transferMode === 'off') {
      lines.push('④ 附件传输：兼容模式（v2 已关闭，旧附件仍可读取）')
    } else if (transferMode === 'preview' || transferMode === 'diagnostic') {
      lines.push('④ 附件传输：预览模式（支持断点续传；失败会自动回退旧链路）')
    } else {
      lines.push('④ 附件传输：v2 已启用')
    }
    lines.push('⑤ 两台电脑需连同一个 WiFi；还连不上，检查路由器是否开启了「访客网络/设备隔离」')
    const diagnostics = await cadreSyncDiagnostics()
    if (diagnostics.ok) {
      const active = Number(diagnostics.transferPool?.active) || 0
      const queued = Number(diagnostics.transferPool?.queued) || 0
      const pendingFiles = (diagnostics.transfers || []).filter((item) =>
        item && ['queued', 'transferring', 'retrying', 'paused', 'failed'].includes(item.status)).length
      const orphans = Number(diagnostics.blobs?.orphanShas?.length) || 0
      lines.push(`⑥ 附件队列：${active} 个正在传，${queued} 个排队；${pendingFiles} 个续传记录，${orphans} 个到期孤儿文件`)
    } else {
      lines.push('⑥ 附件队列：暂时读不到本机传输统计')
    }
    selfCheckResult.value = lines
  } catch (error) {
    selfCheckResult.value = [`连接自检没有完成：${error && error.message ? error.message : String(error)}`]
  } finally {
    checking.value = false
  }
}

async function revokeSession(session) {
  try {
    await ElMessageBox.confirm(
      `将移除设备「${session.name || session.deviceId}」，对方会立即失效。`,
      '移除设备',
      { type: 'warning', confirmButtonText: '移除', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  const result = await cadreSyncRevoke({ deviceId: session.deviceId })
  if (!result.ok) return ElMessage.warning(result.reason || '移除失败')
  recordSyncTrace('revoke', `移除设备 ${String(session.deviceId || '').slice(0, 8)}…`)
  // M-8：明确告诉操作人影响范围——对方下一次同步被拒、本班其他设备不受影响、对方本机数据不会被删。
  const remaining = Number(result.remainingActiveSessions)
  ElMessage.success(
    '已移除这台设备：对方下一次同步会被拒绝并停止重试；对方本机已有的业务数据不会被删除'
    + (Number.isFinite(remaining) ? `；本班当前仍有 ${remaining} 台在线会话` : '')
  )
  await refreshStatus()
}

// Q-9：成员胶囊 + 编辑弹窗（固定班子：添加一次长期保留）
const activeMembers = computed(() => identity.members.value.filter((/** @type {any} */ m) => m.status === 'active'))
const leftMembers = computed(() => identity.members.value.filter((/** @type {any} */ m) => m.status !== 'active'))
const memberDialogOpen = ref(false)
const memberEditingId = ref('')
const memberForm = ref({ name: '', position: '', active: true, lanName: '', deviceId: '' })

function openMemberDialog(member = null) {
  memberEditingId.value = member ? member.id : ''
  memberForm.value = member
    ? {
        name: member.name || '',
        position: member.position || '',
        active: member.status === 'active',
        lanName: member.lanName || '',
        deviceId: member.deviceId || ''
      }
    : { name: '', position: '', active: true, lanName: '', deviceId: '' }
  memberDialogOpen.value = true
}

/** B-18：成员对应的局域网设备是否在线。 */
function memberOnline(member) {
  if (!member || !member.deviceId) return false
  return deviceRows.value.some((/** @type {any} */ device) =>
    String(device.deviceId) === String(member.deviceId) && device.online === true)
}

/** B-18：选中设备时自动带出它在局域网里的名称。 */
function onMemberDeviceChange(deviceId) {
  const device = deviceRows.value.find((/** @type {any} */ item) => String(item.deviceId) === String(deviceId))
  if (device) memberForm.value.lanName = String(device.name || device.deviceId || '')
}

function saveMember() {
  const name = String(memberForm.value.name || '').trim()
  if (!name) return ElMessage.warning('请填写成员姓名')
  if (memberEditingId.value) {
    const result = identity.updateMember(memberEditingId.value, {
      name,
      position: String(memberForm.value.position || '').trim(),
      lanName: String(memberForm.value.lanName || '').trim(),
      deviceId: String(memberForm.value.deviceId || '').trim(),
      status: memberForm.value.active ? 'active' : 'left',
      ...(memberForm.value.active ? {} : { leftAt: new Date().toISOString() })
    })
    if (!result.ok) return ElMessage.warning(result.reason)
    ElMessage.success('成员已更新')
  } else {
    const result = identity.addMember(name, memberForm.value.position, {
      lanName: memberForm.value.lanName,
      deviceId: memberForm.value.deviceId
    })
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
    isDemo: isDemoWorkspace.value,
    className: String(workspace.value?.name || '')
  })
  if (!isDemoWorkspace.value) {
    ensureSyncIncoming({ store, isMonitor })
    stopBlobProgress = onCadreBlobProgress(onTransferProgress)
    await refreshOutbox()
    let started = await cadreSyncStart({ port: SYNC_PORT })
    if (!started || !started.ok) started = await cadreSyncStart({ port: 0 })
    if (started && started.ok) localPort.value = Number(started.address?.port) || 0
  }
  await refreshStatus()
  if (isMonitor.value) {
    await loadRoleRequests()
    roleRequestsTimer = setInterval(loadRoleRequests, 5000)
  }
  const addr = await cadreSyncLocalAddress()
  if (addr.ok) localAddress.value = String(addr.address || '')
  if (!isDemoWorkspace.value) {
    await discover(true)
    presenceTimer = setInterval(async () => {
      await discover(true)
    }, 60 * 1000)
  }
})

onBeforeUnmount(() => {
  if (presenceTimer) clearInterval(presenceTimer)
  presenceTimer = null
  stopRolePolling()
  if (roleRequestsTimer) clearInterval(roleRequestsTimer)
  roleRequestsTimer = null
  if (stopBlobProgress) stopBlobProgress()
  stopBlobProgress = null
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
    "node node"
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

.collab__node-row {
  grid-area: node;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding-top: 14px;
  border-top: 1px solid var(--line-2);
}
.collab__node-label { color: var(--text-3); font-size: var(--fs-2xs); font-weight: 600; }
.collab__node-note { color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.5; }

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

.collab__node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
}
.collab__node-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.collab__node-copy strong { color: var(--text-1); font-size: var(--fs-sm); }
.collab__node-copy small { color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.5; }
.collab__node-hint { color: var(--warn-ink); }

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
.collab__handover-hint { margin: 10px 0 0; color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.5; }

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
.collab__device-state.is-revoked { color: var(--danger-ink); }
.collab__device-state.is-revoked::before { background: var(--danger); }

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

.collab__role-requests {
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--warn-line);
  border-radius: var(--r-md);
  background: var(--warn-soft);
}
.collab__role-requests-head { display: flex; flex-direction: column; gap: 3px; margin-bottom: 8px; }
.collab__role-requests-head strong { color: var(--text-1); font-size: var(--fs-sm); }
.collab__role-requests-head small { color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.5; }
.collab__role-request { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 0; border-top: 1px dashed var(--warn-line); }
.collab__role-request-name { color: var(--text-1); font-size: var(--fs-sm); font-weight: 600; }
.collab__role-request-actions { display: inline-flex; gap: 6px; }
.collab__role-pending { color: var(--warn-ink); font-size: var(--fs-2xs); }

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
.collab__member-lan { color: var(--text-mute) !important; }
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

/* S-3：未能同步清单 */
.collab__deadletter {
  padding: 16px 18px;
  border: 1px solid var(--warn-line);
  border-radius: var(--r-lg);
  background: color-mix(in srgb, var(--warn-soft) 40%, var(--card));
}
.collab__deadletter .collab__section-head { align-items: flex-start; }
.collab__deadletter-list {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.collab__deadletter-list li {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--card-2);
  font-size: var(--fs-xs);
  color: var(--text-2);
}
.collab__deadletter-list strong { color: var(--text-1); }
.collab__deadletter-list small { color: var(--text-3); margin-left: auto; }
</style>
