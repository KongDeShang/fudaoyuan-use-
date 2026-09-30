<template>
  <div class="avatar-chip" :class="[`avatar-chip--${size}`, genderClass]">
    <div class="avatar-chip__avatar" :style="{ background: avatarBg }">
      {{ initials }}
    </div>
    <div v-if="showInfo" class="avatar-chip__info">
      <div class="avatar-chip__name">{{ name }}</div>
      <div v-if="sub" class="avatar-chip__sub">{{ sub }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  gender: { type: String, default: '' },
  sub: { type: String, default: '' },
  size: { type: String, default: 'default' }, // small, default, large
  showInfo: { type: Boolean, default: true }
})

const initials = computed(() => {
  if (!props.name) return '?'
  return props.name.slice(-2)
})

const genderClass = computed(() => {
  if (props.gender === '男') return 'avatar-chip--male'
  if (props.gender === '女') return 'avatar-chip--female'
  return ''
})

const avatarBg = computed(() => {
  if (props.gender === '男') return 'linear-gradient(135deg, #6B8AFF, #8BA3FF)'
  if (props.gender === '女') return 'linear-gradient(135deg, #F87171, #FCA5A5)'
  return 'var(--accent-soft, rgba(107,138,255,0.15))'
})
</script>

<style scoped>
.avatar-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.avatar-chip__avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  flex-shrink: 0;
  transition: transform var(--dur-fast);
}
.avatar-chip:hover .avatar-chip__avatar { transform: scale(1.08); }
.avatar-chip--small .avatar-chip__avatar { width: 24px; height: 24px; font-size: 10px; }
.avatar-chip--large .avatar-chip__avatar { width: 40px; height: 40px; font-size: 14px; }

.avatar-chip__name {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
}
.avatar-chip__sub {
  font-size: 12px;
  color: var(--text-3);
}
</style>