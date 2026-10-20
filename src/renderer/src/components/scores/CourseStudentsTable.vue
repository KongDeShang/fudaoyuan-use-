<template>
  <el-table
    :data="rows"
    stripe
    style="width: 100%"
    max-height="520"
    row-key="name"
    :empty-text="emptyText"
  >
    <el-table-column prop="studentNo" label="学号" width="112" show-overflow-tooltip />
    <el-table-column label="学生" min-width="150">
      <template #default="{ row }">
        <button type="button" class="course-student" @click="$emit('open-student', row)">
          <AvatarChip :name="row.name" :gender="genderOf(row.name)" size="small" />
        </button>
      </template>
    </el-table-column>
    <el-table-column prop="className" label="班级" min-width="118" show-overflow-tooltip />
    <el-table-column prop="usualScore" label="平时" width="76" align="right">
      <template #default="{ row }">{{ row.usualScore === '' ? '—' : row.usualScore }}</template>
    </el-table-column>
    <el-table-column prop="finalScore" label="期末" width="76" align="right">
      <template #default="{ row }">{{ row.finalScore === '' ? '—' : row.finalScore }}</template>
    </el-table-column>
    <el-table-column label="总评" width="92" align="right">
      <template #default="{ row }">
        <b v-if="row.score !== ''">{{ row.score }}<span class="course-score__full">/{{ row.fullScore }}</span></b>
        <span v-else class="course-score__none">—</span>
      </template>
    </el-table-column>
    <el-table-column label="状态" width="88">
      <template #default="{ row }">
        <el-tag :type="statusType(row.status)" size="small" effect="plain">{{ row.status }}</el-tag>
      </template>
    </el-table-column>
    <el-table-column prop="attempts" label="考试" width="64" align="right" />
    <el-table-column label="" width="76" align="right">
      <template #default="{ row }">
        <el-button link size="small" @click="$emit('edit-grade', row)">
          {{ row.score === '' ? '录入' : '修改' }}
        </el-button>
      </template>
    </el-table-column>
  </el-table>
</template>

<script setup>
defineOptions({ name: 'CourseStudentsTable' })
import AvatarChip from '../input/AvatarChip.vue'
import { useAppStore } from '../../stores/appStore'

defineProps({
  rows: { type: Array, default: () => [] },
  emptyText: { type: String, default: '暂无学生' }
})
defineEmits(['open-student', 'edit-grade'])

const store = useAppStore()
function genderOf(name) { return store.genderOf(name) }
function statusType(status) {
  if (status === '正常') return 'success'
  if (status === '不及格') return 'danger'
  return 'info'
}
</script>

<style scoped>
.course-student {
  border: 0; padding: 0; background: transparent; cursor: pointer; text-align: left;
}
.course-student:hover { opacity: .78; }
.course-score__full { font-size: 10px; font-weight: 400; color: var(--text-3); margin-left: 1px; }
.course-score__none { color: var(--text-3); }
</style>
