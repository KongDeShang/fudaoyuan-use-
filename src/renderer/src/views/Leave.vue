/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="leave-view">
    <PageHeader title="假期动向" />
    <ListToolbar>
      <template #filters>
          <el-select v-model="ui.filterHoliday" placeholder="假期" aria-label="假期" clearable size="small" style="width: 130px">
                    <el-option v-for="h in holidayList" :key="h" :label="h" :value="h" />
                  </el-select>
          <el-select v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
                    <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
                  </el-select>
          <el-select v-model="ui.filterStatus" placeholder="状态" aria-label="状态" clearable size="small" style="width: 120px">
                    <el-option v-for="s in LEAVE_STATUS" :key="s" :label="s" :value="s" />
                  </el-select>
      </template>
      <template #actions>
          <el-button plain @click="openBatchAdd">
                    <el-icon><Collection /></el-icon> 批量设置
                  </el-button>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增记录
                  </el-button>
      </template>
    </ListToolbar>

    <!-- 假期时间线：一条时间线（可左右滑动），节点为各假期，标注当前时间点 -->
    <div v-if="timelineNodes.length" class="holiday-timeline">
      <div class="holiday-timeline__scroll">
        <template v-for="n in timelineNodes" :key="n.key">
          <div v-if="n.type === 'now'" class="now-mark">
            <span class="now-mark__line"></span>
            <span class="now-mark__label">现在</span>
          </div>
          <div
            v-else
            class="holiday-node"
            :class="{ 'holiday-node--active': ui.filterHoliday === n.name, 'holiday-node--future': n.future }"
            v-activate @click="ui.filterHoliday = ui.filterHoliday === n.name ? '' : n.name"
          >
            <span class="holiday-node__month">{{ n.label }}<template v-if="n.dur">（{{ n.dur }}天）</template></span>
            <span class="holiday-node__dot"><span class="holiday-node__dot-inner"></span></span>
            <span class="holiday-node__name">{{ n.name }}</span>
            <span class="holiday-node__count">离 {{ n.away }} · 留 {{ n.stay }}</span>
          </div>
        </template>
      </div>
      <div class="holiday-timeline__ops">
        <el-button size="small" @click="holidayDialog = true">
          <el-icon><Plus /></el-icon> 新增假期
        </el-button>
        <el-button v-if="ui.filterHoliday" link size="small" @click="ui.filterHoliday = ''">清除筛选</el-button>
      </div>
    </div>

    <!-- 新增假期弹窗 -->
    <el-dialog v-model="holidayDialog" title="新增假期（显示在时间线上）" width="440px">
      <el-form label-width="88px" size="small">
        <el-form-item label="假期名称">
          <el-input v-model="holidayDraft.name" placeholder="如：清明节、中秋节" />
        </el-form-item>
        <el-form-item label="放假时间">
          <el-date-picker v-model="holidayDraft.range" type="daterange" value-format="YYYY-MM-DD" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" style="width: 100%" />
        </el-form-item>
        <el-form-item label="放假时长">
          <span v-if="holidayDraft.range && holidayDraft.range.length === 2" class="holiday-dur-preview">
            {{ fmtRange(holidayDraft.range[0], holidayDraft.range[1]) }}，共 {{ holidayDur(holidayDraft.range[0], holidayDraft.range[1]) }} 天
          </span>
          <span v-else class="holiday-dur-preview holiday-dur-preview--empty">选择起止日期后自动计算</span>
        </el-form-item>
        <el-form-item v-if="customHolidays.length" label="已添加">
          <div class="holiday-custom-list">
            <span v-for="(c, i) in customHolidays" :key="c.name" class="holiday-custom-item">
              {{ c.name }}（{{ fmtRange(c.start, c.end) }}，{{ holidayDur(c.start, c.end) }}天）
              <!-- 图标按钮：没有文字，role/tabindex 由 v-activate 补，名字得自己给 -->
              <el-icon
                class="holiday-custom-item__del"
                role="button"
                title="删除这个自定义节假日"
                aria-label="删除这个自定义节假日"
                v-activate
                @click="removeHoliday(i)"
              ><Close /></el-icon>
            </span>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="holidayDialog = false">取消</el-button>
        <el-button type="primary" @click="saveHoliday">添加</el-button>
      </template>
    </el-dialog>

    <div v-if="filteredGroups.length" class="leave-grid">
      <div v-for="g in filteredGroups" :key="g.class" class="leave-card" v-activate @click="openDetail(g)">
        <div class="leave-card__head">
          <span class="leave-card__class">{{ g.class }}</span>
          <span class="leave-card__holiday">{{ g.holiday || '未分类' }}</span>
        </div>
        <div class="leave-card__stats">
          <span class="leave-card__stat leave-card__stat--away">离校 {{ g.away.length }} 人</span>
          <span class="leave-card__stat leave-card__stat--stay">留校 {{ g.stay.length }} 人</span>
          <span class="leave-card__stat">共 {{ g.records.length }} 人</span>
        </div>
      </div>
    </div>
    <EmptyState v-else icon="Position" title="暂无假期动向" description="点击上方按钮新增记录">
      <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
    </EmptyState>

    <!-- 批量设置弹窗：一次为多名学生设置同一假期与状态 -->
    <el-dialog v-model="batchDialog" title="批量设置假期动向" width="520px">
      <el-form label-width="88px" size="small">
        <el-form-item label="假期">
          <el-select v-model="batchDraft.holiday" style="width: 100%">
            <el-option v-for="h in LEAVE_HOLIDAYS" :key="h" :label="h" :value="h" />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="batchDraft.status">
            <el-radio-button value="离校">离校</el-radio-button>
            <el-radio-button value="留校">留校</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="学生">
          <el-select v-model="batchDraft.studentName" filterable multiple allow-create default-first-option placeholder="从学生名单选择（可多选），也支持直接输入不在名单的学生" style="width: 100%">
            <el-option v-for="s in store.students" :key="s.id" :label="s.name" :value="s.name">
              <span>{{ s.name }}</span>
              <span class="batch-option__meta">{{ [s.studentNo, s.class].filter(Boolean).join(' · ') }}</span>
            </el-option>
          </el-select>
        </el-form-item>

        <template v-if="batchDraft.status === '离校'">
          <el-form-item label="离校日期"><el-date-picker v-model="batchDraft.leaveDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" /></el-form-item>
          <el-form-item label="返校日期"><el-date-picker v-model="batchDraft.returnDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" /></el-form-item>
          <el-form-item label="去向"><el-input v-model="batchDraft.destination" placeholder="去向地点（批量共用）" /></el-form-item>
          <el-form-item label="交通工具">
            <el-select v-model="batchDraft.transport" clearable style="width: 100%">
              <el-option v-for="t in LEAVE_TRANSPORTS" :key="t" :label="t" :value="t" />
            </el-select>
          </el-form-item>
          <el-form-item label="家庭地址"><el-input v-model="batchDraft.homeAddress" placeholder="家庭地址（批量共用）" /></el-form-item>
          <el-form-item label="是否到家">
            <el-select v-model="batchDraft.arriveHome" style="width: 100%">
              <el-option v-for="a in LEAVE_ARRIVE" :key="a" :label="a" :value="a" />
            </el-select>
          </el-form-item>
          <el-form-item label="到家时间"><el-input v-model="batchDraft.arriveTime" placeholder="如：当天 18:30" /></el-form-item>
        </template>
        <template v-else>
          <el-form-item label="留校理由"><el-input v-model="batchDraft.stayReason" type="textarea" :rows="2" placeholder="留校理由（批量共用）" /></el-form-item>
          <el-form-item label="留校时间"><el-input v-model="batchDraft.stayPeriod" placeholder="如：10.1-10.7" /></el-form-item>
        </template>

        <el-form-item label="家长知情"><el-switch v-model="batchDraft.parentKnown" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="batchDialog = false">取消</el-button>
        <el-button type="primary" @click="saveBatch">为 {{ batchDraft.studentName.length }} 名学生生成记录</el-button>
      </template>
    </el-dialog>

    <!-- 班级详情抽屉 -->
    <el-drawer v-model="detailDrawer" :title="detailTitle" size="860px">
      <div v-if="currentRecords.length" class="leave-detail-table">
        <BatchUpdateBar
          :count="selectedIds.length"
          :fields="batchFields"
          label="假期动向记录"
          @submit="onBatchSubmit"
          @clear="recordTableRef?.clear()"
          @select-page="recordTableRef?.selectPage()"
          @select-all="recordTableRef?.selectFiltered()"
        />
        <RecordTable
          ref="recordTableRef"
          state-key="leave.records"
          v-model:selected="selectedIds"
          :records="currentRecords"
          :columns="tableColumns"
          :row-actions="rowActions"
          :page-size="200"
          empty-text="该班暂无假期动向记录"
        >
          <template #col:studentName="{ row }">
            <AvatarChip :name="row.studentName || ''" :gender="store.genderOf(row.studentName)" size="small" />
          </template>
          <template #col:status="{ row }">
            <StatusBadge :label="row.status || '离校'" :variant="statusVariant(row.status)" />
          </template>
          <template #col:parentKnown="{ row }">{{ row.parentKnown ? '是' : '否' }}</template>
          <template #col:arriveHome="{ row }">
            <span :class="{ 'detail-arrived--yes': row.arriveHome === '是', 'detail-arrived--no': row.arriveHome === '否' }">
              {{ row.arriveHome || '待定' }}
            </span>
          </template>
        </RecordTable>
      </div>
      <EmptyState v-else icon="Position" title="该班暂无记录" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑动向' : '新增动向'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { confirmDanger } from '../utils/confirmDanger'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceClassSync } from '../utils/workspaceContext'
import { applyBatchUpdate } from '../utils/batchUpdate'
 import { createMutationService } from '../stores/mutation'
import { LEAVE_STATUS, LEAVE_HOLIDAYS, LEAVE_TRANSPORTS, LEAVE_ARRIVE } from '../utils/constants/status'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import RecordTable from '../components/table/RecordTable.vue'
import BatchUpdateBar from '../components/batch/BatchUpdateBar.vue'

const store = useAppStore()
 const mutation = store.mutations || createMutationService({
   getCollection: name => store[name],
   markDirty: part => store.markDirty?.(part),
   actor: () => store.settings?.userName || store.settings?.counselor || '本机用户',
   role: () => 'local',
   deviceId: () => 'local-browser',
   onAudit: entry => store.addLog?.(entry)
 })

// 筛选状态走共享存储（模块 E）：切页回来筛选不丢。一律用 ui.xxx（reactive 属性）。
const ui = useViewState('leave', { filterClass: '', filterStatus: '', filterHoliday: '' })
useWorkspaceClassSync(ui)

// 内置假期→放假时间段（起止日期）
const HOLIDAY_RANGES = {
  '元旦假期': { start: '2026-01-01', end: '2026-01-03' },
  '寒假': { start: '2026-02-01', end: '2026-02-28' },
  '五一假期': { start: '2026-05-01', end: '2026-05-05' },
  '暑假': { start: '2026-07-01', end: '2026-08-31' },
  '国庆假期': { start: '2026-10-01', end: '2026-10-08' }
}
const holidayList = computed(() => [...new Set(store.leave.map(r => r.holiday).filter(Boolean))].sort())
// 日期格式化
function fmtDate(date) {
  if (!date) return ''
  const [, m, d] = date.split('-')
  return `${date.slice(0, 4)}年${Number(m)}月${Number(d)}日`
}
// 时间段范围（跨月/跨年省略重复年份月份）
function fmtRange(start, end) {
  if (!start) return '时间待定'
  if (!end || end === start) return fmtDate(start)
  const sy = start.slice(0, 4), sm = Number(start.slice(5, 7)), sd = Number(start.slice(8, 10))
  const ey = end.slice(0, 4), em = Number(end.slice(5, 7)), ed = Number(end.slice(8, 10))
  if (sy === ey && sm === em) return `${sy}年${sm}月${sd}-${ed}日`
  if (sy === ey) return `${sy}年${sm}月${sd}日-${em}月${ed}日`
  return `${sy}年${sm}月${sd}日-${ey}年${em}月${ed}日`
}
// 放假时长（天）
function holidayDur(start, end) {
  if (!start || !end) return 0
  const a = new Date(start.replace(/-/g, '/'))
  const b = new Date(end.replace(/-/g, '/'))
  return Math.round((b - a) / 86400000) + 1
}
// 自定义假期（存 settings，持久化；兼容旧版本仅存月份/单日期的记录）
const customHolidays = computed(() => (store.settings.customHolidays || []).map(c => {
  const start = c.start || c.date || (c.ym ? `${c.ym}-01` : '')
  const end = c.end || start
  return { name: c.name, start, end }
}))
const holidayDialog = ref(false)
const holidayDraft = ref({ name: '', range: [] })
function saveHoliday() {
  const d = holidayDraft.value
  if (!d.name.trim() || !d.range || d.range.length !== 2) {
    ElMessage.warning('请填写假期名称并选择放假起止日期')
    return
  }
  const list = store.settings.customHolidays || (store.settings.customHolidays = [])
  if (list.some(c => c.name === d.name.trim())) {
    ElMessage.warning('该假期已存在')
    return
  }
  list.push({ name: d.name.trim(), start: d.range[0], end: d.range[1] })
  store.markDirty('settings')
  holidayDraft.value = { name: '', range: [] }
  holidayDialog.value = false
  ElMessage.success('假期已添加')
}
async function removeHoliday(i) {
  const list = store.settings.customHolidays || []
  const h = list[i]
  if (!h) return
  // 删假期不只是删一行设置：已经挂在这个假期名下的动向记录会变成"没有起止日期"，
  // 在时间轴上只剩一个孤零零的节点。记录不会被删，但会**失去日期范围** ——
  // 这件事必须在按确认之前说，顺带告诉用户受影响的条数。
  const used = (store.leave || []).filter(r => r.holiday === h.name).length
  const tail = used
    ? `已有 ${used} 条动向记录挂在它上面，删掉后这些记录会失去日期范围（记录本身不删）。`
    : ''
  if (!await confirmDanger(
    `将删除自定义假期「${h.name}」。${tail}这条设置无法从操作日志里撤销。`,
    '确认删除假期')) return
  list.splice(i, 1)
  store.markDirty('settings')
  ElMessage.success('假期已删除')
}
// 当前年月日（用于时间线"现在"定位与未来荧光）
function currentYMD() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
// 时间线节点：内置+自定义假期按开始日期排序，插入"现在"标记，未来节点荧光
const timelineNodes = computed(() => {
  const now = currentYMD()
  const map = new Map()
  for (const r of store.leave) {
    const h = r.holiday || '其他'
    if (!map.has(h)) {
      const meta = HOLIDAY_RANGES[h] || { start: '', end: '' }
      map.set(h, {
        name: h, start: meta.start, end: meta.end,
        label: fmtRange(meta.start, meta.end), dur: holidayDur(meta.start, meta.end), away: 0, stay: 0
      })
    }
    const s = map.get(h)
    if (r.status === '留校') s.stay++
    else s.away++
  }
  // 内置假期即使无记录也展示在时间线上
  for (const [name, meta] of Object.entries(HOLIDAY_RANGES)) {
    if (!map.has(name)) map.set(name, {
      name, start: meta.start, end: meta.end,
      label: fmtRange(meta.start, meta.end), dur: holidayDur(meta.start, meta.end), away: 0, stay: 0
    })
  }
  // 自定义假期：**只为补齐起止日期**，不能把已有的离/留计数冲掉。
  // 旧写法无条件 map.set：只要上面第一轮已经从记录里累计过这个假期（away/stay 非 0），
  // 到这里就被重置成 0 —— 用户自建的假期在时间线上永远显示"离 0 · 留 0"。
  for (const c of customHolidays.value) {
    const exist = map.get(c.name)
    if (exist) {
      exist.start = c.start
      exist.end = c.end
      exist.label = fmtRange(c.start, c.end)
      exist.dur = holidayDur(c.start, c.end)
      continue
    }
    map.set(c.name, {
      name: c.name, start: c.start, end: c.end,
      label: fmtRange(c.start, c.end), dur: holidayDur(c.start, c.end), away: 0, stay: 0
    })
  }
  const sorted = [...map.values()].sort((a, b) => (a.start || '9999-12-31').localeCompare(b.start || '9999-12-31'))
  // 插入"现在"标记：第一个开始日不早于今天的假期前
  const nodes = []
  let inserted = false
  for (const h of sorted) {
    if (!inserted && (!h.start || h.start >= now)) {
      nodes.push({ key: 'now', type: 'now' })
      inserted = true
    }
    nodes.push({ ...h, key: `h_${h.name}`, future: !!h.start && h.start > now })
  }
  if (!inserted) nodes.push({ key: 'now', type: 'now' })
  return nodes
})

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'leave',
  idPrefix: 'leave',
  touch: true,
  messages: { added: '动向已添加', updated: '动向已更新' },
  subject: '动向记录',
  describe: (r) => [r.studentName, r.holiday].filter(Boolean).join(' · '),
  defaults: {
    studentName: '', holiday: '国庆假期', status: '离校', leaveDate: '', returnDate: '',
    destination: '', transport: '', homeAddress: '', arriveHome: '待定', arriveTime: '',
    stayReason: '', stayPeriod: '', parentKnown: false, notes: ''
  }
})

/**
 * 离校日期：**只有「离校」记录必填**。
 *
 * 不能直接写 required —— 这张表单同时服务离校和留校两种记录，留校的人
 * 根本没有离校日期（批量导入留校记录时 leaveDate 就是空串）。
 * 但「离校」却漏填日期的话，这条记录在按假期/日期做的批量统计里等于不存在。
 */
function leaveDateRequired(value, form) {
  if (form.status !== '离校') return true
  return !!value || '离校记录必须填写离校日期'
}

/** 返校日期不能早于离校日期（都是 YYYY-MM-DD，比字符串即可） */
function returnAfterLeave(value, form) {
  const start = form.leaveDate
  if (!value || !start) return true
  return String(value) >= String(start) || '返校日期不能早于离校日期'
}

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'holiday', label: '假期', type: 'select', options: LEAVE_HOLIDAYS },
  { key: 'status', label: '状态', type: 'select', options: LEAVE_STATUS },
  { key: 'leaveDate', label: '离校日期', type: 'date', validator: leaveDateRequired },
  { key: 'returnDate', label: '返校日期', type: 'date', validator: returnAfterLeave },
  { key: 'destination', label: '去向', type: 'input', placeholder: '离校同学填写：去向地点' },
  { key: 'transport', label: '交通工具', type: 'select', options: LEAVE_TRANSPORTS },
  { key: 'homeAddress', label: '家庭地址', type: 'input', placeholder: '离校同学填写：家庭地址' },
  { key: 'arriveHome', label: '是否到家', type: 'select', options: LEAVE_ARRIVE },
  { key: 'arriveTime', label: '到家时间', type: 'input', placeholder: '如：当天 18:30' },
  { key: 'stayReason', label: '留校理由', type: 'textarea', rows: 2, placeholder: '留校同学填写' },
  { key: 'stayPeriod', label: '留校时间', type: 'input', placeholder: '如：10.1-10.7' },
  { key: 'parentKnown', label: '家长知情', type: 'switch' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const tableColumns = [
  { key: 'studentName', label: '学生', minWidth: 150 },
  { key: 'holiday', label: '假期', width: 120 },
  { key: 'status', label: '状态', width: 100, sortable: true },
  { key: 'leaveDate', label: '离校日期', width: 120, sortable: true },
  { key: 'returnDate', label: '返校日期', width: 120, sortable: true },
  { key: 'destination', label: '去向', minWidth: 130 },
  { key: 'transport', label: '交通工具', width: 110 },
  { key: 'arriveHome', label: '是否到家', width: 110 },
  { key: 'stayReason', label: '留校理由', minWidth: 140 },
  { key: 'parentKnown', label: '家长知情', width: 100 }
]
const rowActions = [
  { key: 'edit', label: '编辑', handler: row => openEdit(row) },
  { key: 'delete', label: '删除', type: 'danger', handler: row => confirmDelete(row) }
]

// 以班级为单位分组（假期筛选后）
const filteredGroups = computed(() => {
  const map = new Map()
  for (const r of store.leave) {
    if (ui.filterHoliday && r.holiday !== ui.filterHoliday) continue
    if (ui.filterStatus && r.status !== ui.filterStatus) continue
    const cls = store.classOf(r.studentName)
    if (ui.filterClass && cls !== ui.filterClass) continue
    const key = cls || '未分班'
    if (!map.has(key)) map.set(key, { class: key, records: [] })
    map.get(key).records.push(r)
  }
  return [...map.values()].map(g => ({
    ...g,
    holiday: g.records[0]?.holiday || '',
    away: g.records.filter(r => r.status !== '留校'),
    stay: g.records.filter(r => r.status === '留校')
  }))
})

const detailDrawer = ref(false)
const currentRecords = ref([])
const detailTitle = ref('')
const recordTableRef = ref(null)
const selectedIds = ref([])
function openDetail(g) {
  currentRecords.value = g.records
  selectedIds.value = []
  detailTitle.value = `${g.class} · 假期动向`
  detailDrawer.value = true
}

const batchFields = formFields.filter(f => f.key !== 'studentName' && f.type !== 'switch')
const fieldLabelOf = (key) => (formFields.find(f => f.key === key) || {}).label || key

function onBatchSubmit({ patch }) {
  let r
  try {
    r = applyBatchUpdate(store, {
      collection: 'leave', ids: selectedIds.value, patch,
      label: '假期动向', fieldLabel: fieldLabelOf
    })
  } catch (e) {
    ElMessage.error(e.message || '批量修改失败')
    return
  }
  if (!r.changed) {
    ElMessage.warning('勾选的记录里没有需要改的（要改的值和现在一样）')
    return
  }
  ElMessage.success(
    `已修改 ${r.updated} 条假期动向记录` +
    (r.missing ? `，另有 ${r.missing} 条已不存在` : '') +
    '，可在「操作日志」里整体撤销'
  )
  recordTableRef.value?.clear()
}

// 批量设置：一次为多名学生生成同一假期/状态的记录
const batchDialog = ref(false)
const batchDraft = ref({
  holiday: '国庆假期', status: '离校', studentName: [],
  leaveDate: '', returnDate: '', destination: '', transport: '', homeAddress: '', arriveHome: '待定', arriveTime: '',
  stayReason: '', stayPeriod: '', parentKnown: true
})
function openBatchAdd() {
  batchDraft.value = {
    holiday: '国庆假期', status: '离校', studentName: [],
    leaveDate: today(), returnDate: '', destination: '', transport: '', homeAddress: '', arriveHome: '待定', arriveTime: '',
    stayReason: '', stayPeriod: '', parentKnown: true
  }
  batchDialog.value = true
}
function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function saveBatch() {
  const d = batchDraft.value
  if (!d.studentName.length) {
    ElMessage.warning('请先选择学生')
    return
  }
  // 批量弹窗是自己写的 el-form，不走 EditorModal 的字段规则，日期先后只能在这里兜。
  // 填反了会一次性给整批人写下"返校早于离校"的记录。
  if (d.status === '离校' && d.leaveDate && d.returnDate && String(d.returnDate) < String(d.leaveDate)) {
    ElMessage.warning('返校日期不能早于离校日期')
    return
  }
  const records = []
  for (const name of d.studentName) {
    if (store.leave.some(r => r.studentName === name && r.holiday === d.holiday)) continue // 同一假期已有记录则跳过
    const s = store.studentByName(name)
    const base = { id: `leave_${Date.now()}_${records.length}`, studentId: s?.id || '', studentName: name, holiday: d.holiday, status: d.status, parentKnown: d.parentKnown, notes: '' }
    if (d.status === '留校') {
      records.push({ ...base, leaveDate: '', returnDate: '', destination: '', transport: '', homeAddress: '', arriveHome: '', arriveTime: '', stayReason: d.stayReason, stayPeriod: d.stayPeriod })
    } else {
      records.push({ ...base, leaveDate: d.leaveDate, returnDate: d.returnDate, destination: d.destination, transport: d.transport, homeAddress: d.homeAddress, arriveHome: d.arriveHome, arriveTime: d.arriveTime, stayReason: '', stayPeriod: '' })
    }
  }
  if (!records.length) {
    ElMessage.info('这些学生在本次假期里已有记录，没有新增')
    batchDialog.value = false
    return
  }
  const result = mutation.applyBatch(
    records.map(record => ({ type: 'create', collection: 'leave', record })),
    { notifyAudit: false, reason: 'leave:batch-create' }
  )
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '批量生成假期记录失败')
    return
  }
  store.addLog({
    module: '请假动向',
    action: '批量添加',
    target: d.holiday,
    count: records.length,
    detail: `${d.holiday}：为 ${records.length} 名学生生成${d.status}记录`,
    source: 'manual',
    operationIds: result.operationIds,
    undoImport: {
      kind: 'batch',
      collection: 'leave',
      journal: { addedIds: records.map(record => record.id), updated: [] }
    }
  })
  batchDialog.value = false
  ElMessage.success(`已为 ${records.length} 名学生生成记录`)
}

function statusVariant(s) {
  if (s === '留校') return 'info'
  return 'warning'
}
</script>

<style scoped>
.leave-view { max-width: 1200px; margin: 0 auto; }
/* 假期时间线：一条横线可左右滑动，节点为假期，标注"现在"与未来荧光 */
.holiday-timeline { display: flex; align-items: stretch; gap: 10px; margin: 10px 0 18px; padding: 10px 14px; background: var(--card, #fff); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-lg, 12px); }
.holiday-timeline__scroll { position: relative; flex: 1; min-width: 0; display: flex; align-items: flex-start; justify-content: flex-start; gap: 0; overflow-x: auto; padding: 4px 6px 10px; scrollbar-width: thin; }
.holiday-timeline__scroll::-webkit-scrollbar { height: 6px; }
.holiday-timeline__scroll::-webkit-scrollbar-thumb { background: rgba(107,138,255,.35); border-radius: 3px; }
.holiday-timeline__scroll::before { content: ''; position: absolute; left: 10px; right: 10px; top: 52px; height: 3px; background: linear-gradient(90deg, rgba(107,138,255,.2), rgba(107,138,255,.55), rgba(107,138,255,.2)); border-radius: 2px; pointer-events: none; }
.holiday-timeline__ops { display: flex; flex-direction: column; align-items: flex-end; justify-content: flex-start; gap: 6px; padding-top: 2px; }
.holiday-node { position: relative; z-index: 1; flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 12px; border-radius: 10px; cursor: pointer; min-width: 108px; max-width: 168px; transition: all .15s; }
.holiday-node:hover { background: rgba(107,138,255,.08); }
.holiday-node--active { background: var(--accent, #6B8AFF); }
.holiday-node--active .holiday-node__name, .holiday-node--active .holiday-node__count, .holiday-node--active .holiday-node__month { color: var(--accent-contrast); }
.holiday-node__month { font-size: 11px; color: var(--text-3); line-height: 1.3; text-align: center; white-space: nowrap; }
.holiday-node__dot { width: 14px; height: 14px; border-radius: 50%; background: var(--card, #fff); border: 2px solid var(--accent, #6B8AFF); display: flex; align-items: center; justify-content: center; margin: 2px 0; }
.holiday-node__dot-inner { width: 6px; height: 6px; border-radius: 50%; background: var(--accent, #6B8AFF); }
.holiday-node--active .holiday-node__dot { border-color: var(--accent-contrast); background: var(--accent, #6B8AFF); }
.holiday-node--active .holiday-node__dot-inner { background: var(--accent-contrast); }
/* 未来假期：圆点荧光 */
.holiday-node--future .holiday-node__dot { border-color: var(--info); animation: holiday-pulse 2s ease-in-out infinite; }
.holiday-node--future .holiday-node__dot-inner { background: var(--info); }
.holiday-node--future .holiday-node__month { color: var(--info-ink); }
@keyframes holiday-pulse {
  0%, 100% { box-shadow: 0 0 3px 1px rgba(123,208,255,.35); }
  50% { box-shadow: 0 0 12px 4px rgba(123,208,255,.85); }
}
.holiday-node__name { font-size: 13px; font-weight: 600; color: var(--text-1); }
.holiday-node__count { font-size: 11px; color: var(--text-2); }
/* 当前时间点标记 */
.now-mark { position: relative; z-index: 1; flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 12px; min-width: 56px; }
.now-mark__line { width: 3px; height: 34px; background: linear-gradient(180deg, var(--marker-now-from), var(--marker-now-to)); border-radius: 2px; margin: 2px 0; box-shadow: 0 0 8px 2px var(--marker-now-glow); }
.now-mark__label { font-size: 12px; font-weight: 700; color: var(--marker-now-ink); animation: now-blink 1.6s ease-in-out infinite; }
@keyframes now-blink { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
.holiday-custom-list { display: flex; flex-direction: column; gap: 4px; }
.holiday-custom-item { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-1); }
.holiday-custom-item__del { color: var(--danger-ink, #c0392b); cursor: pointer; font-size: 14px; }
.holiday-dur-preview { font-size: 13px; color: var(--text-1); }
.holiday-dur-preview--empty { color: var(--text-3); font-size: 12px; }
.leave-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
.leave-card { background: var(--card, #fff); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-lg, 12px); padding: 14px 16px; cursor: pointer; transition: box-shadow .2s, border-color .15s; }
.leave-card:hover { box-shadow: var(--sh-sm); border-color: var(--line-2, #e5e3de); }
.leave-card__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.leave-card__class { font-size: 16px; font-weight: 700; color: var(--text-1); }
.leave-card__holiday { font-size: 12px; color: var(--accent-ink); background: rgba(107,138,255,.12); border-radius: 999px; padding: 2px 10px; }
.leave-card__stats { display: flex; gap: 10px; margin: 10px 0; }
.leave-card__stat { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); border-radius: 999px; padding: 2px 8px; }
.leave-card__stat--away { color: var(--warn-ink); background: var(--warn-soft); }
.leave-card__stat--stay { color: var(--accent-ink); background: var(--accent-soft); }
.leave-card__members { display: flex; flex-wrap: wrap; gap: 6px; }
.leave-card__member { font-size: 12px; border-radius: 999px; padding: 2px 8px; }
.leave-card__member--away { color: var(--text-2); background: var(--card-2, #f6f5f2); }
.leave-card__member--stay { color: var(--accent-ink); background: var(--accent-soft); }
.leave-card__more { font-size: 12px; color: var(--text-3); }
.detail-list { display: flex; flex-direction: column; gap: 10px; }
.detail-item { border: 1px solid var(--line, #e5e3de); border-radius: var(--r-md, 10px); padding: 12px; }
.detail-item__head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.detail-item__body { display: flex; flex-direction: column; gap: 4px; }
.detail-row { font-size: 13px; color: var(--text-1); line-height: 1.5; }
.detail-row__k { display: inline-block; width: 64px; color: var(--text-3); font-size: 12px; }
.detail-arrived--yes { color: var(--success-ink, #0b7a51); font-weight: 600; }
.detail-arrived--no { color: var(--danger-ink, #c0392b); font-weight: 600; }
.detail-item__ops { display: flex; justify-content: flex-end; gap: 4px; margin-top: 8px; }
.batch-option__meta { float: right; color: var(--text-3); font-size: 12px; margin-left: 12px; }
</style>
