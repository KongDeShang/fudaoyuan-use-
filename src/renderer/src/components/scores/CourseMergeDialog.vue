<template>
  <el-dialog
    :model-value="modelValue"
    title="合并重复课程"
    width="520px"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <p class="merge-tip">
      将「{{ source?.name || '' }}」的成绩和课表关联合并到另一门课程。原课程会归档，操作可撤销。
    </p>
    <el-select v-model="targetId" filterable placeholder="选择目标课程" style="width: 100%">
      <el-option v-for="c in options" :key="c.id" :label="`${c.name}${c.code ? `（${c.code}）` : ''}`" :value="c.id" />
    </el-select>
    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :disabled="!targetId" @click="$emit('confirm', targetId)">预览影响</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
defineOptions({ name: 'CourseMergeDialog' })
import { computed, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  source: { type: Object, default: null },
  courses: { type: Array, default: () => [] }
})
defineEmits(['update:modelValue', 'confirm'])
const targetId = ref('')
const options = computed(() => props.courses.filter(c => c.id !== props.source?.id && c.term === props.source?.term))
watch(() => props.modelValue, open => { if (open) targetId.value = '' })
</script>

<style scoped>
.merge-tip { margin: 0 0 14px; color: var(--text-2); font-size: 13px; line-height: 1.65; }
</style>
