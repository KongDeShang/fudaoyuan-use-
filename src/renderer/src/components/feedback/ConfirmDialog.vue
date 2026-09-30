<template>
  <el-dialog
    v-model="visible"
    :title="title"
    :width="width"
    :close-on-click-modal="false"
    @close="onCancel"
  >
    <div class="confirm-body">
      <el-icon v-if="icon" :size="24" :color="iconColor" class="confirm-icon">
        <component :is="icon" />
      </el-icon>
      <div>
        <div class="confirm-message">{{ message }}</div>
        <div v-if="description" class="confirm-desc">{{ description }}</div>
      </div>
    </div>
    <template #footer>
      <el-button @click="onCancel">{{ cancelText }}</el-button>
      <el-button :type="confirmType" :loading="loading" @click="onConfirm">{{ confirmText }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  title: { type: String, default: '确认操作' },
  message: { type: String, required: true },
  description: { type: String, default: '' },
  icon: { type: [String, Object], default: 'Warning' },
  iconColor: { type: String, default: 'var(--warn)' },
  confirmText: { type: String, default: '确定' },
  cancelText: { type: String, default: '取消' },
  confirmType: { type: String, default: 'primary' },
  width: { type: String, default: '400px' }
})

const emit = defineEmits(['confirm', 'cancel'])
const visible = ref(false)
const loading = ref(false)

function open() { visible.value = true }
function close() { visible.value = false }

async function onConfirm() {
  loading.value = true
  try {
    emit('confirm')
    close()
  } finally {
    loading.value = false
  }
}

function onCancel() {
  emit('cancel')
  close()
}

defineExpose({ open, close })
</script>

<style scoped>
.confirm-body {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.confirm-icon { flex-shrink: 0; margin-top: 2px; }
.confirm-message { font-size: 15px; color: var(--text-1); line-height: 1.5; }
.confirm-desc { font-size: 13px; color: var(--text-3); margin-top: 8px; }
</style>