<template>
  <el-dialog
    :model-value="modelValue"
    title="批量录入课程成绩"
    width="620px"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <p class="bulk-tip">
      每行一条：{{ mode === 'components' ? '学号或姓名、平时成绩、期末成绩' : '学号或姓名、总评成绩' }}。
      支持从 Excel 直接复制。
    </p>
    <el-input v-model="text" type="textarea" :rows="9" placeholder="2024001, 86, 92" />
    <div v-if="parsed.errors.length" class="bulk-errors">
      <p v-for="e in parsed.errors" :key="`${e.line}-${e.message}`">第 {{ e.line }} 行：{{ e.message }}</p>
    </div>
    <div class="bulk-preview">
      <span>可写入 {{ parsed.rows.length }} 行</span>
      <span v-if="parsed.errors.length">{{ parsed.errors.length }} 行格式有误</span>
    </div>
    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :disabled="!parsed.rows.length" @click="submit">写入 {{ parsed.rows.length }} 行</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
defineOptions({ name: 'CourseBulkEntry' })
import { computed, ref, watch } from 'vue'
import { parseBulkGradeText } from '../../utils/courseGradeCalc'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  course: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'apply'])
const text = ref('')
const mode = computed(() => props.course?.gradeMode === 'components' ? 'components' : 'total')
const parsed = computed(() => parseBulkGradeText(text.value, {
  mode: mode.value,
  fullScore: Number(props.course?.fullScore) || 100
}))
watch(() => props.modelValue, open => { if (open) text.value = '' })
function submit() { emit('apply', parsed.value.rows) }
</script>

<style scoped>
.bulk-tip { margin: 0 0 10px; color: var(--text-2); font-size: 13px; }
.bulk-errors { margin-top: 10px; color: var(--danger-ink); font-size: 12px; }
.bulk-errors p { margin: 3px 0; }
.bulk-preview { display: flex; gap: 16px; margin-top: 10px; color: var(--text-3); font-size: 12px; }
</style>
