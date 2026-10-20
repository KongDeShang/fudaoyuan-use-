<template>
  <el-dialog
    :model-value="modelValue"
    :title="`${row?.name || ''} · ${course?.name || ''}`"
    width="520px"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <el-form label-position="top">
      <template v-if="course?.gradeMode === 'components'">
        <div class="grade-grid">
          <el-form-item label="平时成绩">
            <el-input-number v-model="form.usualScore" :min="0" :max="fullScore" :step="1" controls-position="right" />
          </el-form-item>
          <el-form-item label="期末成绩">
            <el-input-number v-model="form.finalScore" :min="0" :max="fullScore" :step="1" controls-position="right" />
          </el-form-item>
        </div>
        <div class="grade-auto">
          <span>自动总评</span>
          <b>{{ autoScore == null ? '待补分' : autoScore }}</b>
          <span>平时 {{ course.usualWeight }}% + 期末 {{ course.finalWeight }}%</span>
        </div>
        <el-form-item label="最终总评">
          <el-radio-group v-model="form.scoreMode">
            <el-radio-button value="auto">自动计算</el-radio-button>
            <el-radio-button value="manual">手工修正</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="form.scoreMode === 'manual'" label="手工总评">
          <el-input-number v-model="form.score" :min="0" :max="fullScore" :step="1" controls-position="right" />
        </el-form-item>
      </template>
      <el-form-item v-else label="总评成绩">
        <el-input-number v-model="form.score" :min="0" :max="fullScore" :step="1" controls-position="right" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" @click="submit">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
defineOptions({ name: 'CourseGradeEditor' })
import { computed, reactive, watch } from 'vue'
import { computeCourseTotal } from '../../utils/courseModel'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  course: { type: Object, default: null },
  row: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'save'])
const form = reactive({ usualScore: '', finalScore: '', score: '', scoreMode: 'auto' })
const fullScore = computed(() => Number(props.course?.fullScore) || 100)
const autoScore = computed(() => computeCourseTotal({
  gradeMode: 'components',
  usualWeight: props.course?.usualWeight,
  finalWeight: props.course?.finalWeight,
  usualScore: form.usualScore,
  finalScore: form.finalScore
}))

watch(() => props.modelValue, open => {
  if (!open) return
  const record = props.row?.record || {}
  form.usualScore = record.usualScore === '' || record.usualScore == null ? '' : Number(record.usualScore)
  form.finalScore = record.finalScore === '' || record.finalScore == null ? '' : Number(record.finalScore)
  form.score = props.row?.score === '' || props.row?.score == null ? '' : Number(props.row.score)
  form.scoreMode = record.scoreMode === 'manual' ? 'manual' : 'auto'
}, { immediate: true })

function submit() {
  emit('save', { ...form })
}
</script>

<style scoped>
.grade-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.grade-auto {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 12px; margin-bottom: 18px; border-radius: 10px;
  background: var(--card-2); color: var(--text-3); font-size: 12px;
}
.grade-auto b { color: var(--text-1); font-size: 18px; }
</style>
