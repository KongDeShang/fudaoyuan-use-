<template>
  <el-drawer
    :model-value="modelValue"
    :title="title || '记录材料'"
    size="min(560px, 92vw)"
    append-to-body
    class="rmd"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div v-if="ownerId" class="rmd">
      <div class="rmd-head">
        <div class="rmd-title">{{ title || '记录材料' }}</div>
        <div v-for="line in meta" :key="line" class="rmd-meta">{{ line }}</div>
      </div>
      <AttachmentPanel :owner-type="ownerType" :owner-id="ownerId" />
    </div>
    <el-empty v-else description="记录还没有保存，暂无材料" />
  </el-drawer>
</template>

<script setup>
import AttachmentPanel from './AttachmentPanel.vue'

defineProps({
  modelValue: { type: Boolean, default: false },
  ownerType: { type: String, required: true },
  ownerId: { type: String, default: '' },
  title: { type: String, default: '' },
  meta: { type: Array, default: () => [] }
})
defineEmits(['update:modelValue'])
</script>

<style scoped>
.rmd { display: flex; flex-direction: column; gap: 14px; }
.rmd-head { padding-bottom: 10px; border-bottom: 1px solid var(--line); }
.rmd-title { font-size: 15px; font-weight: 700; color: var(--text-1); }
.rmd-meta { margin-top: 4px; font-size: 12px; color: var(--text-3); line-height: 1.5; }
</style>
