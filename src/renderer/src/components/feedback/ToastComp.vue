<template>
  <Teleport to="body">
    <div class="toast-container">
      <TransitionGroup name="toast">
        <div
          v-for="toast in toasts"
          :key="toast.id"
          class="toast"
          :class="`toast--${toast.type}`"
        >
          <el-icon class="toast__icon"><component :is="iconMap[toast.type]" /></el-icon>
          <span class="toast__message">{{ toast.message }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup>
import { ref } from 'vue'

const iconMap = {
  success: 'CircleCheck',
  warning: 'Warning',
  error: 'CircleClose',
  info: 'InfoFilled'
}

const toasts = ref([])
let nextId = 0

function addToast(message, type = 'info', duration = 3000) {
  const id = nextId++
  toasts.value.push({ id, message, type })
  setTimeout(() => {
    toasts.value = toasts.value.filter(t => t.id !== id)
  }, duration)
}

defineExpose({
  success: (msg) => addToast(msg, 'success'),
  warning: (msg) => addToast(msg, 'warning'),
  error: (msg) => addToast(msg, 'error'),
  info: (msg) => addToast(msg, 'info')
})
</script>

<style scoped>
.toast-container {
  position: fixed;
  top: 24px;
  right: 24px;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.toast {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  border-radius: var(--r-sm, 8px);
  background: var(--card);
  border: 1px solid var(--line);
  box-shadow: var(--sh-lg);
  font-size: 14px;
  color: var(--text-1);
  max-width: 360px;
}

.toast--success { border-left: 3px solid var(--ok); }
.toast--warning { border-left: 3px solid var(--warn); }
.toast--error { border-left: 3px solid var(--danger); }
.toast--info { border-left: 3px solid var(--info); }

.toast__icon { flex-shrink: 0; }
.toast--success .toast__icon { color: var(--ok); }
.toast--warning .toast__icon { color: var(--warn); }
.toast--error .toast__icon { color: var(--danger); }
.toast--info .toast__icon { color: var(--info); }

.toast-enter-active { transition: all 0.3s ease; }
.toast-leave-active { transition: all 0.2s ease; }
.toast-enter-from { opacity: 0; transform: translateX(100%); }
.toast-leave-to { opacity: 0; transform: translateX(100%); }
</style>