<template>
  <div class="attendance-view">
    <div class="page-header">
      <h2 class="page-title">考勤管理</h2>
      <div class="header-actions">
        <el-date-picker v-model="selectedDate" type="date" value-format="YYYY-MM-DD" size="small" />
        <el-button type="primary" @click="markAllPresent">
          <el-icon><Check /></el-icon> 全员到校
        </el-button>
        <el-button @click="saveAttendance">
          <el-icon><DocumentChecked /></el-icon> 保存
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <div class="attend-stats">
      <div class="attend-stat attend-stat--present">
        <span class="attend-stat__value">{{ presentCount }}</span>
        <span class="attend-stat__label">到校</span>
      </div>
      <div class="attend-stat attend-stat--late">
        <span class="attend-stat__value">{{ lateCount }}</span>
        <span class="attend-stat__label">迟到</span>
      </div>
      <div class="attend-stat attend-stat--leave">
        <span class="attend-stat__value">{{ leaveCount }}</span>
        <span class="attend-stat__label">请假</span>
      </div>
      <div class="attend-stat attend-stat--absent">
        <span class="attend-stat__value">{{ absentCount }}</span>
        <span class="attend-stat__label">缺勤</span>
      </div>
    </div>

    <!-- 点名表 -->
    <el-card shadow="hover">
      <div v-if="studentsWithStatus.length" class="roll-call">
        <div
          v-for="item in studentsWithStatus"
          :key="item.studentId"
          class="roll-item"
          :class="`roll-item--${item.status}`"
        >
          <AvatarChip :name="item.studentName" size="small" />
          <span class="roll-name">{{ item.studentName }}</span>
          <div class="roll-status-btns">
            <el-button
              v-for="s in statusOptions"
              :key="s.value"
              :type="item.status === s.value ? s.type : 'default'"
              size="small"
              @click="setStatus(item, s.value)"
            >
              {{ s.label }}
            </el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Clock" title="暂无学生数据" description="请先在学生档案中添加学生" />
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage } from 'element-plus'
import { today, uid } from '../utils/dates'
import AvatarChip from '../components/input/AvatarChip.vue'
import EmptyState from '../components/feedback/EmptyState.vue'

const store = useAppStore()

const selectedDate = ref(today())
const statusOptions = [
  { label: '到校', value: '到校', type: 'success' },
  { label: '迟到', value: '迟到', type: 'warning' },
  { label: '请假', value: '请假', type: 'info' },
  { label: '缺勤', value: '缺勤', type: 'danger' }
]

// 使用 ref 而非 computed，避免用户编辑被重算丢弃
const studentsWithStatus = ref([])

function rebuildList() {
  studentsWithStatus.value = store.students
    .filter(s => s.status === '在读')
    .map(student => {
      const existing = store.attendance.find(
        a => a.studentId === student.id && a.date === selectedDate.value
      )
      return {
        studentId: student.id,
        studentName: student.name,
        status: existing?.status || '到校',
        existingId: existing?.id || null
      }
    })
    .sort((a, b) => a.studentName.localeCompare(b.studentName))
}

// 日期或学生列表变化时重建（仅未保存时提示）
const hasUnsavedChanges = ref(false)
watch(selectedDate, (newDate, oldDate) => {
  if (hasUnsavedChanges.value && oldDate) {
    if (!confirm('当前考勤未保存，切换日期将丢失修改。继续？')) {
      selectedDate.value = oldDate
      return
    }
  }
  hasUnsavedChanges.value = false
  rebuildList()
})

// 首次构建
rebuildList()

function setStatus(item, status) {
  item.status = status
  hasUnsavedChanges.value = true
}

const presentCount = computed(() => studentsWithStatus.value.filter(i => i.status === '到校').length)
const lateCount = computed(() => studentsWithStatus.value.filter(i => i.status === '迟到').length)
const leaveCount = computed(() => studentsWithStatus.value.filter(i => i.status === '请假').length)
const absentCount = computed(() => studentsWithStatus.value.filter(i => i.status === '缺勤').length)

function markAllPresent() {
  for (const item of studentsWithStatus.value) {
    item.status = '到校'
  }
  hasUnsavedChanges.value = true
  ElMessage.success('已标记全员到校')
}

function saveAttendance() {
  for (const item of studentsWithStatus.value) {
    if (item.existingId) {
      const idx = store.attendance.findIndex(a => a.id === item.existingId)
      if (idx >= 0) store.attendance[idx].status = item.status
    } else if (item.status !== '到校') {
      store.attendance.push({
        id: uid('att'),
        date: selectedDate.value,
        studentId: item.studentId,
        studentName: item.studentName,
        status: item.status,
        notes: '',
        createdAt: today()
      })
    }
  }
  store.markDirty('attendance')
  hasUnsavedChanges.value = false
  ElMessage.success('考勤已保存')
}
</script>

<style scoped>
.attendance-view { max-width: 1200px; margin: 0 auto; }
.attend-stats { display: flex; gap: 24px; margin-bottom: 16px; }
.attend-stat { display: flex; align-items: baseline; gap: 6px; }
.attend-stat__value { font-size: 24px; font-weight: 700; }
.attend-stat__label { font-size: 13px; color: var(--text-3); }
.attend-stat--present .attend-stat__value { color: var(--success-ink, #0b7a51); }
.attend-stat--late .attend-stat__value { color: var(--warn-ink, #8a5d0a); }
.attend-stat--leave .attend-stat__value { color: var(--info-ink, #3d5f9c); }
.attend-stat--absent .attend-stat__value { color: var(--danger-ink, #b33431); }
.roll-call { display: flex; flex-direction: column; gap: 2px; }
.roll-item {
  display: flex; align-items: center; gap: 12px; padding: 10px 14px;
  border-radius: var(--r-sm, 8px); transition: background var(--dur-fast);
}
.roll-item:nth-child(even) { background: var(--card-2, #fafafa); }
.roll-item:hover { background: var(--accent-soft, rgba(107,138,255,0.05)); }
.roll-name { font-size: 14px; font-weight: 500; color: var(--text-1); min-width: 60px; }
.roll-status-btns {
  display: flex; gap: 2px; margin-left: auto;
  background: var(--card-2, #fafafa); border-radius: var(--r-xs, 6px); padding: 2px;
}
.roll-status-btns .el-button { border-radius: 4px; }
</style>