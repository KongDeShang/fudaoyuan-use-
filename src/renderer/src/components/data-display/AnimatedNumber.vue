<template>
  <span ref="el">{{ displayValue }}</span>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import { prefersReducedMotion } from '../../utils/motion'

const props = defineProps({
  value: { type: [Number, String], default: 0 },
  duration: { type: Number, default: 600 },
  format: { type: Function, default: (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') }
})

const el = ref(null)
const displayValue = ref(props.format(props.value))

function animate(from, to) {
  if (prefersReducedMotion() || !el.value) {
    displayValue.value = props.format(to)
    return
  }

  const start = performance.now()
  const diff = to - from

  function frame(now) {
    const elapsed = now - start
    const progress = Math.min(elapsed / props.duration, 1)
    const eased = 1 - Math.pow(1 - progress, 3)
    const current = from + diff * eased
    displayValue.value = props.format(current)
    if (progress < 1) requestAnimationFrame(frame)
  }

  requestAnimationFrame(frame)
}

watch(() => props.value, (newVal, oldVal) => {
  animate(Number(oldVal) || 0, Number(newVal) || 0)
})

onMounted(() => {
  animate(0, Number(props.value) || 0)
})
</script>