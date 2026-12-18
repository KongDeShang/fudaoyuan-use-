/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="logs-view">
    <div class="page-header">
      <h2 class="page-title">操作日志</h2>
      <div class="header-actions">
        <el-button size="small" :disabled="!hasRollbackable" @click="undoLastAiWrite">
          <el-icon><RefreshLeft /></el-icon> 撤销最近一步 AI 写入
        </el-button>
        <el-button size="small" @click="clearLogs">
          <el-icon><Delete /></el-icon> 清空
        </el-button>
      </div>
    </div>

    <!-- 统计卡：给的是"最近发生了什么"的第一眼，不是重复列表 -->
    <div class="log-stats">
      <div v-for="s in stats" :key="s.label" class="log-stat">
        <span class="log-stat__value">{{ s.value }}</span>
        <span class="log-stat__label">{{ s.label }}</span>
      </div>
    </div>

    <el-card shadow="hover" class="log-card">
      <div class="log-filters">
        <el-input
          v-model="keyword"
          placeholder="搜索学生、模块、改了什么"
          aria-label="搜索日志"
          clearable
          size="small"
          class="log-filters__search"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <!-- 模块下拉的选项**由数据算出来**，不是写死的枚举：枚举一定会过期，
             而过期的表现是"筛不到"。同理下面操作类型。 -->
        <el-select v-model="filterModule" placeholder="模块" aria-label="按模块筛选" clearable size="small" class="log-filters__select">
          <el-option v-for="m in moduleOptions" :key="m" :label="m" :value="m" />
        </el-select>
        <el-select v-model="filterAction" placeholder="操作类型" aria-label="按操作类型筛选" clearable size="small" class="log-filters__select">
          <el-option v-for="a in actionOptions" :key="a" :label="a" :value="a" />
        </el-select>
        <el-select v-model="filterRange" aria-label="按时间筛选" size="small" class="log-filters__select">
          <el-option v-for="r in RANGES" :key="r.value" :label="r.label" :value="r.value" />
        </el-select>
        <span v-if="filteredLogs.length !== logs.length" class="log-filters__count">
          {{ filteredLogs.length }} / {{ logs.length }} 条
        </span>
      </div>

      <div v-if="filteredLogs.length" class="log-list">
        <!-- 2.1 虚拟滚动：日志可上万条，只渲染可视行（动态行高，展开详情后自动重测） -->
        <VirtualList
          ref="vlistRef"
          :items="filteredLogs"
          :key-of="keyOf"
          :item-height="46"
          :fixed-height="false"
          :overscan="8"
        >
          <template #default="{ item: log, index }">
            <div class="log-item">
              <div
                class="log-item__row"
                :class="{ 'log-item__row--flat': !canSeeDetail }"
                v-activate
                :aria-expanded="expandedId === log.id"
                @click="canSeeDetail && toggle(log.id, index)"
              >
                <span class="log-item__time">{{ formatTime(log.timestamp) }}</span>
                <StatusBadge :label="log.action" :variant="actionVariant(log.action)" />
                <span class="log-item__module">{{ log.module || '—' }}</span>
                <span class="log-item__detail">
                  {{ log.detail || log.target || '（无描述）' }}
                  <span v-if="log.count > 1" class="log-item__count">共 {{ log.count }} 条</span>
                  <!-- 这一行上挂着快照（删除）或台账（导入）时标出来：
                       不然"哪条能撤"要一行行点开看 -->
                  <span
                    v-if="log.undoDelete || log.undoImport || log.mergeUndo || log.undoBatchDelete || log.undoBatchEntry"
                    class="log-item__undo"
                    :class="{ 'log-item__undo--done': log.restoredAt }"
                  >{{ log.restoredAt ? '已撤销' : '可撤销' }}</span>
                </span>
                <span v-if="canSeeDetail" class="log-item__chevron" :class="{ 'is-open': expandedId === log.id }">
                  <el-icon><ArrowDown /></el-icon>
                </span>
              </div>

              <div v-if="canSeeDetail && expandedId === log.id" class="log-detail">
                <div class="log-detail__meta">
                  <span>操作者：{{ log.actor || '未记录' }}</span>
                  <span>来源：{{ SOURCE_LABELS[log.source] || log.source || '手动' }}</span>
                  <span>{{ formatFullTime(log.timestamp) }}</span>
                </div>

                <table v-if="log.diff && log.diff.length" class="log-diff">
                  <thead>
                    <tr><th>字段</th><th>改前</th><th>改后</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="d in log.diff" :key="d.field">
                      <td class="log-diff__field">{{ d.label || d.field }}</td>
                      <td class="log-diff__old">{{ display(d.old) }}</td>
                      <td class="log-diff__new">{{ display(d.new) }}</td>
                    </tr>
                  </tbody>
                </table>
                <div v-else class="log-detail__note">这条日志没有字段级差异（新增或删除整条记录）。</div>

                <!-- 撤销删除（B9）：删除时留下的快照，把记录原样放回原来的位置 -->
                <div v-if="log.undoDelete" class="log-undo">
                  <span v-if="log.restoredAt" class="log-undo__done">
                    已撤销：这条记录已经放回原处（{{ formatFullTime(log.restoredAt) }}）。
                  </span>
                  <template v-else>
                    <span class="log-undo__text">
                      这条删除留了快照，可以把「{{ log.target || '这条记录' }}」连同当时的全部字段原样放回去。
                    </span>
                    <el-button size="small" type="primary" plain @click.stop="undoDelete(log)">撤销删除</el-button>
                  </template>
                </div>

                <div v-else-if="log.undoBatchDelete" class="log-undo">
                  <span v-if="log.restoredAt" class="log-undo__done">
                    已撤销批量删除：记录已按原位置放回（{{ formatFullTime(log.restoredAt) }}）。
                  </span>
                  <template v-else>
                    <span class="log-undo__text">
                      这次批量删除留了每条记录的快照，可以整体撤销。
                    </span>
                    <el-button size="small" type="primary" plain @click.stop="undoBatchDelete(log)">撤销批量删除</el-button>
                  </template>
                </div>

                <div v-else-if="log.undoBatchEntry" class="log-undo">
                  <span v-if="log.restoredAt" class="log-undo__done">
                    已撤销批量登记：这批生成的记录已移除（{{ formatFullTime(log.restoredAt) }}）。
                  </span>
                  <template v-else>
                    <span class="log-undo__text">
                      这次批量登记生成了 {{ log.undoBatchEntry.recordIds.length }} 条记录，可以整体撤销。
                    </span>
                    <el-button size="small" type="primary" plain @click.stop="undoBatchEntry(log)">撤销批量登记</el-button>
                  </template>
                </div>

                <div v-else-if="log.mergeUndo" class="log-undo">
                  <span v-if="log.restoredAt" class="log-undo__done">
                    已撤销合并：重复档案与关联记录已还原（{{ formatFullTime(log.restoredAt) }}）。
                  </span>
                  <template v-else>
                    <span class="log-undo__text">
                      这次合并保留了重复档案、主档案与关联记录的快照，可以整体撤销 ——
                      重复档案会放回原位置。
                    </span>
                    <el-button size="small" type="primary" plain @click.stop="undoMerge(log)">撤销合并</el-button>
                  </template>
                </div>

                <!-- 撤销导入（D2）/ 撤销批量修改（批次 3）：同一个台账形状，两种说法 -->
                <div v-else-if="log.undoImport" class="log-undo">
                  <span v-if="log.restoredAt" class="log-undo__done">
                    {{ isBatchUndo(log)
                      ? `已撤销：这批记录都还原成修改前的样子（${formatFullTime(log.restoredAt)}）。`
                      : `已撤销：这次导入的新增与覆盖都已回退（${formatFullTime(log.restoredAt)}）。` }}
                  </span>
                  <template v-else-if="isBatchUndo(log)">
                    <span class="log-undo__text">
                      {{ log.undoImport.kind === 'multi'
                        ? `${log.undoImport.label || '这次操作'}留了跨集合台账，可以整体撤销。`
                        : `这次批量修改留了台账，可以整体撤销 —— 被改过的那 ${log.count || 0} 条会逐条还原成修改前的样子。` }}
                    </span>
                    <el-button size="small" type="primary" plain @click.stop="undoImport(log)">撤销这次修改</el-button>
                  </template>
                  <template v-else>
                    <span class="log-undo__text">
                      这次导入留了台账，可以整体回退 —— 新加的那些记录删掉，
                      被这份名单覆盖过的字段还原成导入前的样子。
                    </span>
                    <el-button size="small" type="primary" plain @click.stop="undoImport(log)">撤销导入</el-button>
                    <el-button v-if="log.undoImport.kind === 'class-package'" size="small" plain @click.stop="exportClassReport(log)">导出导入报告</el-button>
                  </template>
                </div>
              </div>
            </div>
          </template>
        </VirtualList>
      </div>

      <!-- 空态要分清"一条都没有"和"筛没了"：都显示"暂无操作日志"会让人以为记录丢了 -->
      <EmptyState
        v-else-if="!logs.length"
        icon="Notebook"
        title="暂无操作日志"
        description="新增、修改、删除记录后会自动记在这里"
      />
      <EmptyState
        v-else
        icon="Search"
        title="没有符合条件的日志"
        :description="`共 ${logs.length} 条日志，换个筛选条件试试`"
      />

      <div class="log-footnote">
        日志按设置的保留天数自动清理（当前 {{ retentionDays }} 天）。
        <template v-if="!canSeeDetail">字段级明细是标准版功能。</template>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { RefreshLeft, Delete, Search, ArrowDown } from '@element-plus/icons-vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import VirtualList from '../components/data-display/VirtualList.vue'
import { AI_WRITE_ACTION } from '../utils/ai/writeOps'
import { rollbackAiWrites } from '../utils/ai/writeConfirm'
import { LOG_ACTIONS, LOG_RETENTION_DEFAULT } from '../utils/operationLog'
import { formatClassPackageReportText, undoClassPackageImport } from '../utils/cadre/classPackageImport'
import { exportJSON } from '../utils/exportSheets'
import { useFeature } from '../features/useFeature'
import { confirmDanger } from '../utils/confirmDanger'
import { formatBeijingShort, formatBeijingDateTime } from '@shared/beijingTime.mjs'

const store = useAppStore()
const route = useRoute()

/**
 * 档位：`logs.audit` 基础版是 'basic'（只有"谁改了哪条"，没有字段级明细），
 * 标准版起是 'full'。这里**只问一次**，明细面板与来源列按它显示或不显示 ——
 * 判断本身在 features/featureFlags.js，不在这里再写一遍。
 */
const { level: auditLevel } = useFeature('logs.audit')
const canSeeDetail = computed(() => auditLevel.value === 'full')

const SOURCE_LABELS = {
  manual: '手动',
  'ai-write': 'AI 写入',
  import: '导入',
  system: '系统',
  demo: '演示数据'
}

const RANGES = [
  { value: 'all', label: '全部时间', days: null },
  { value: 'today', label: '今天', days: 0 },
  { value: '7d', label: '近 7 天', days: 7 },
  { value: '30d', label: '近 30 天', days: 30 }
]

const keyword = ref('')
const filterModule = ref(typeof route.query.module === 'string' ? route.query.module : '')
const filterAction = ref('')
const filterRange = ref('all')
const expandedId = ref('')

/** 2.1 虚拟滚动：列表实例与行 key */
const vlistRef = ref(null)
const keyOf = (log) => log.id

const logs = computed(() => (Array.isArray(store.logs) ? store.logs : []))
const retentionDays = computed(() => Number(store.settings?.logsRetentionDays) || LOG_RETENTION_DEFAULT)

/** 模式与筛选项按"新的在前"排（addLog 是这样存的，导入的旧数据不一定） */
const sorted = computed(() =>
  [...logs.value].sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
)

const moduleOptions = computed(() => unique(sorted.value.map(l => l.module).filter(Boolean)))
const actionOptions = computed(() => {
  const seen = unique(sorted.value.map(l => l.action).filter(Boolean))
  // 动作词表里的常见项也列出来（哪怕最近没出现过），用户按"删除"筛时
  // 不该因为"最近没人删过"而下拉里空空如也。
  // AI_WRITE_ACTION 单列：它不在这张通用词表里（那张表在 operationLog.js，
  // 不该反向依赖 AI 写入模块），但用户一样会想按它筛。
  return unique([...LOG_ACTIONS, AI_WRITE_ACTION, ...seen])
})

function unique(arr) {
  return [...new Set(arr)]
}

/** 时间范围的起点（本地零点）。'today' 用今天零点而不是"减去 0 天"，语义一样但更直白 */
function rangeStart(value) {
  const r = RANGES.find(x => x.value === value)
  if (!r || r.days == null) return null
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - r.days)
  return d.getTime()
}

const filteredLogs = computed(() => {
  const start = rangeStart(filterRange.value)
  const kw = keyword.value.trim().toLowerCase()
  return sorted.value.filter((l) => {
    if (filterModule.value && l.module !== filterModule.value) return false
    if (filterAction.value && l.action !== filterAction.value) return false
    if (start != null) {
      const t = new Date(l.timestamp).getTime()
      // 时间戳坏掉的条目在按时间筛时**排除**（用户要的就是时间范围），
      // 但在"全部时间"下照常显示 —— 与 pruneLogs 的保留策略相反，因为
      // 那里删数据要保守，这里只是筛出来看。
      if (Number.isNaN(t) || t < start) return false
    }
    if (!kw) return true
    return searchText(l).includes(kw)
  })
})

/** 一条日志的可搜文本：把 diff 的字段名与新旧值也带上，"找那次把班级改掉的"才搜得到 */
function searchText(l) {
  const parts = [l.module, l.action, l.target, l.detail, l.actor]
  for (const d of (l.diff || [])) parts.push(d.label, d.field, String(d.old), String(d.new))
  return parts.filter(Boolean).join(' ').toLowerCase()
}

const stats = computed(() => {
  const dayStart = rangeStart('today')
  const weekStart = rangeStart('7d')
  let today = 0
  let week = 0
  for (const l of logs.value) {
    const t = new Date(l.timestamp).getTime()
    if (Number.isNaN(t)) continue
    if (t >= dayStart) today += 1
    if (t >= weekStart) week += 1
  }
  return [
    { label: '今日操作', value: today },
    { label: '近 7 天', value: week },
    { label: '全部记录', value: logs.value.length }
  ]
})

/** 还有没有"撤销得动"的 AI 写入：撤销按钮据此可用 */
const hasRollbackable = computed(() =>
  logs.value.some(l => l && l.origin === 'ai-write' && l.undo)
)

function toggle(id, index) {
  expandedId.value = expandedId.value === id ? '' : id
  // 展开/折叠改变行高：通知虚拟列表重测该行（动态行高模式）
  if (index !== undefined && index >= 0) {
    requestAnimationFrame(() => vlistRef.value?.invalidate(index))
  }
}

/**
 * 撤销一条删除（B9）。
 *
 * useCrud 删除时会把记录快照随日志一起存下来（`undoDelete`），这里把它放回去 ——
 * 位置也尽量还原（`restoreDeleted` 按删除时的下标插回）。**不需要二次确认**：
 * 撤销本身是非破坏性的，最多是"又回到列表里，再删一次就行"。
 *
 * 不加确认框的另一个理由：这条路径失败的方式是"记录已经不在了/集合名认不出来"，
 * 那是要**如实报出来**的原因（`restoreDeleted` 的 reason），不是让用户在
 * 一个说了等于没说的"确定要撤销吗"上再点一次。
 */
function undoDelete(log) {
  const r = store.restoreDeleted(log.id)
  if (!r || !r.ok) {
    ElMessage.warning((r && r.reason) || '撤销失败')
    return
  }
  ElMessage.success(`已恢复「${log.target || '记录'}」`)
}

/**
 * 撤销一次导入（D2）**或一次批量修改**。
 *
 * 两者的台账形状是同一个（`{ addedIds, updated: [{ id, before }] }`，见
 * `utils/batchUpdate.js` 的文件头），所以回退的代码只有一条路：批量修改
 * 把 `addedIds` 留空，`undoImportMerge` 就只做"还原被覆盖的字段"那一半。
 * 这里只负责把话说对 —— 一次批量改动不该被说成"导入"，用户没导入任何东西。
 *
 * 同样是"不需要二次确认"：回退本身是非破坏性的（真按错了，再改一次就是），
 * 而失败的原因（记录已经被删掉/改过）是要如实报出来的，不是让用户在
 * "确定要撤销吗"上再点一次。回退细节都在 `store.restoreImport`。
 */
function undoBatchDelete(log) {
  const r = store.restoreBatchDelete(log.id)
  if (!r || !r.ok) {
    ElMessage.warning((r && r.reason) || '撤销批量删除失败')
    return
  }
  ElMessage.success(`已恢复 ${r.restored} 条记录`)
}

function undoBatchEntry(log) {
  const r = store.restoreBatchEntry(log.id)
  if (!r || !r.ok) {
    ElMessage.warning((r && r.reason) || '撤销批量登记失败')
    return
  }
  ElMessage.success(`已撤销批量登记：移除 ${r.restored} 条记录`)
}

function undoMerge(log) {
  const r = store.restoreMerge(log.id)
  if (!r || !r.ok) {
    ElMessage.warning((r && r.reason) || '撤销合并失败')
    return
  }
  ElMessage.success(`已撤销合并：恢复 ${r.restoredStudents} 份档案、${r.restoredRecords} 条关联记录`)
}

function undoImport(log) {
  // M-13：班级交接包走自己的整批撤销（带「导入后被改过」的未回滚清单）；
  // 找不到导入报告时退回现有台账回退（幂等）。
  if (log && log.undoImport && log.undoImport.kind === 'class-package') {
    const done = undoClassPackageImport(store, log.importBatchId || log.undoImport.batchId || '')
    if (done && done.ok) {
      if (done.unrestored?.length) {
        ElMessage.warning(`部分记录导入后被修改过，未自动回滚 ${done.unrestored.length} 条`)
      } else {
        ElMessage.success('已撤销这次班级包导入')
      }
      return
    }
    // 没有报告可查时，退回旧台账路径，保持「日志页可撤销」可用。
  }
  const r = store.restoreImport(log.id)
  if (!r || !r.ok) {
    ElMessage.warning((r && r.reason) || '撤销失败')
    return
  }
  ElMessage.success(isBatchUndo(log)
    ? (log.undoImport.kind === 'multi'
        ? `已撤销${log.undoImport.label || '跨集合操作'}：删掉新增 ${r.removed} 条、还原 ${r.restored} 条`
        : `已撤销这次批量修改：${r.restored} 条已还原成改前的样子`)
    : `已撤销这次导入：删掉新增 ${r.removed} 条、还原 ${r.restored} 条`
      + (r.customFieldsRemoved ? `，回收 ${r.customFieldsRemoved} 个新字段` : '')
      + (r.customFieldsKept ? `，${r.customFieldsKept} 个字段仍有数据已保留` : ''))
}

/** M-13：导出这次班级包导入的报告（JSON，复用现有 exportJSON）。 */
function exportClassReport(log) {
  // 先确认这次导入报告还能在历史里找到；找不到就导出日志里能拿到的摘要。
  const history = Array.isArray(store.settings?.classPackageImports) ? store.settings.classPackageImports : []
  const batchId = String(log.importBatchId || log.undoImport?.batchId || '')
  const report = [...history].reverse().find(item => item && item.batchId === batchId)
  if (report) {
    exportJSON(`班级交接包导入报告-${report.className || report.packageId || '班级'}`, report)
    return
  }
  const summary = {
    batchId,
    label: log.undoImport?.label || '',
    detail: log.detail || '',
    text: formatClassPackageReportText({
      batchId,
      importedAt: log.timestamp || '',
      exportedBy: log.undoImport?.label || '',
      modules: [],
      counts: {}
    })
  }
  exportJSON(`班级交接包导入报告-${batchId || '班级'}`, summary)
}

/** 这条台账是"批量修改"留下的，还是"导入"留下的 */
function isBatchUndo(log) {
  return !!(log && log.undoImport && ['batch', 'multi'].includes(log.undoImport.kind))
}

function actionVariant(action) {
  if (action === '删除' || action === '批量删除') return 'danger'
  if (action === '添加') return 'success'
  if (action === '编辑') return 'warning'
  return 'info'
}

/** 列表里只要日期 + 时分；年份在跨年场景才有意义，而日志默认只留半年（一律北京时间） */
function formatTime(ts) {
  const text = formatBeijingShort(ts)
  return text || String(ts || '')
}

function formatFullTime(ts) {
  const text = formatBeijingDateTime(ts, { seconds: true })
  return text || String(ts || '')
}

/** 空值显示成「（空）」：留白会让人以为是漏了一行 */
function display(v) {
  if (v === '' || v === undefined || v === null) return '（空）'
  if (v === true) return '是'
  if (v === false) return '否'
  return String(v)
}

/**
 * 撤销最近一步 AI 写入。
 *
 * 确认卡上的「撤销这条」只对**卡片还在会话里**的写入有效 —— 会话被清空之后，
 * 那条写入就只剩日志里这一条痕迹了。日志页这一个入口是它唯一的退路。
 */
async function undoLastAiWrite() {
  try {
    await ElMessageBox.confirm(
      '撤销最近一步 AI 写入？只回滚 AI 写的数据，你自己的手动修改不受影响。',
      '撤销 AI 写入',
      { type: 'warning', confirmButtonText: '撤销', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 取消
  }
  const r = rollbackAiWrites(1)
  // 成功时 rollbackAiWrites 自己已经提示过；失败要说清为什么（多半是"找不到记录"）
  if (!r.ok) ElMessage.warning(r.reason)
}

async function clearLogs() {
  const ok = await confirmDanger(
    '将清空本机全部操作日志，且无法撤销。日志是「删除记录撤销」的唯一凭据，清空后已删除的记录将无法再恢复；学生、谈话等业务数据不受影响。建议先做一次完整备份。',
    '清空操作日志',
    { confirmButtonText: '清空' }
  )
  if (!ok) return
  store.logs = []
  store.markDirty('logs')
  ElMessage.success('日志已清空')
}
</script>

<style scoped>
.logs-view { max-width: var(--content-max-wide); margin: 0 auto; }

.log-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 12px; }
.log-stat {
  display: flex; flex-direction: column; gap: 2px;
  padding: 12px 16px; border-radius: var(--r-sm);
  background: var(--card, #fff); border: 1px solid var(--line-2);
}
.log-stat__value { font-size: 22px; font-weight: 600; color: var(--text-1, #1f2329); font-variant-numeric: tabular-nums; }
.log-stat__label { font-size: 12px; color: var(--text-mute, #8a8f99); }

.log-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.log-filters__search { width: 240px; }
.log-filters__select { width: 128px; }
.log-filters__count { font-size: 12px; color: var(--text-mute, #8a8f99); margin-left: auto; }

.log-list {
  /* 2.1 虚拟滚动：容器需要有确定可视高度（内部 .vl-viewport 接管滚动） */
  height: calc(100vh - 300px);
  min-height: 320px;
  overflow: hidden;
}
.log-item { border-radius: var(--r-xs, 6px); }
.log-item__row {
  display: flex; align-items: center; gap: 12px; padding: 8px 12px;
  border-radius: var(--r-xs, 6px); cursor: pointer;
  transition: background var(--dur-fast, 0.15s);
}
.log-item__row:hover { background: var(--card-2, #fafafa); }
.log-item__row--flat { cursor: default; }
.log-item__time { font-size: 12px; color: var(--text-mute, #8a8f99); min-width: 92px; font-family: monospace; }
.log-item__module { font-size: 12px; color: var(--text-2, #4e5969); min-width: 72px; }
.log-item__detail { font-size: 13px; color: var(--text-2, #4e5969); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.log-item__count { margin-left: 6px; color: var(--text-mute, #8a8f99); font-size: 12px; }
/* 「可撤销」标记：给用户一个"这条能救回来"的线索，不用逐行点开找。
   已撤销的用灰色，避免和可撤的抢注意力。 */
.log-item__undo {
  margin-left: 6px; padding: 0 6px; font-size: 11px; line-height: 16px;
  border-radius: 8px; color: var(--accent, #2f6fed);
  background: color-mix(in srgb, var(--accent, #2f6fed) 10%, transparent);
}
.log-item__undo--done { color: var(--text-mute, #8a8f99); background: rgba(0, 0, 0, 0.05); }
.log-item__chevron { color: var(--text-mute, #8a8f99); transition: transform 0.15s ease; display: inline-flex; }
.log-item__chevron.is-open { transform: rotate(180deg); }

.log-detail {
  margin: 0 12px 8px 104px; padding: 10px 12px;
  border-radius: var(--r-xs, 6px); background: var(--card-2, #fafafa);
  border: 1px solid var(--line-2);
}
.log-detail__meta { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--text-mute, #8a8f99); margin-bottom: 8px; }
.log-detail__note { font-size: 12px; color: var(--text-mute, #8a8f99); }
.log-undo {
  display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--line-2);
}
.log-undo__text { font-size: 12px; color: var(--text-2, #4e5969); }
.log-undo__done { font-size: 12px; color: var(--text-mute, #8a8f99); }
.log-diff { width: 100%; border-collapse: collapse; font-size: 12px; }
.log-diff th {
  text-align: left; font-weight: 500; color: var(--text-mute, #8a8f99);
  padding: 4px 8px; border-bottom: 1px solid var(--line-2);
}
.log-diff td { padding: 4px 8px; vertical-align: top; color: var(--text-2, #4e5969); word-break: break-word; }
.log-diff__field { color: var(--text-1, #1f2329); white-space: nowrap; }
.log-diff__old { text-decoration: line-through; text-decoration-color: var(--line-strong); opacity: 0.75; }
.log-diff__new { color: var(--text-1, #1f2329); }

.log-footnote { margin-top: 12px; font-size: 12px; color: var(--text-mute, #8a8f99); }
</style>
