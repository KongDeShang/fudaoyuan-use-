<template>
  <el-dialog
    :model-value="modelValue"
    :title="title"
    width="500px"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="impact-lines">
      <p v-for="line in lines" :key="line">{{ line }}</p>
    </div>
    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" @click="$emit('confirm')">{{ confirmText }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
defineOptions({ name: 'CourseImpactDialog' })
defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '确认修改课程' },
  lines: { type: Array, default: () => [] },
  confirmText: { type: String, default: '确认' }
})
defineEmits(['update:modelValue', 'confirm'])
</script>

<style scoped>
.impact-lines { display: flex; flex-direction: column; gap: 8px; color: var(--text-2); font-size: 13px; }
.impact-lines p { margin: 0; }
</style>
