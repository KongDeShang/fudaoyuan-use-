<template>
  <div class="search-box" :class="{ 'search-box--focused': focused }">
    <el-icon class="search-box__icon"><Search /></el-icon>
    <input
      ref="inputRef"
      v-model="modelValue"
      class="search-box__input"
      :placeholder="placeholder"
      @focus="focused = true"
      @blur="focused = false"
      @input="$emit('update:modelValue', modelValue)"
      @keydown.escape="clear"
    />
    <button v-if="modelValue" class="search-box__clear" @click="clear">
      <el-icon><Close /></el-icon>
    </button>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '搜索…' }
})

const emit = defineEmits(['update:modelValue'])
const inputRef = ref(null)
const focused = ref(false)
const modelValue = ref(props.modelValue)

watch(() => props.modelValue, (v) => { modelValue.value = v })

function clear() {
  modelValue.value = ''
  emit('update:modelValue', '')
  inputRef.value?.focus()
}

function focus() {
  inputRef.value?.focus()
}

defineExpose({ focus })
</script>

<style scoped>
.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.search-box__icon {
  position: absolute;
  left: 12px;
  color: var(--text-mute);
  pointer-events: none;
  z-index: 1;
}

.search-box__input {
  width: 100%;
  padding: 8px 36px 8px 36px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 8px);
  background: var(--bg, #f5f5f5);
  color: var(--text-1);
  font-size: 14px;
  outline: none;
  transition: border-color var(--dur-fast);
  font-family: var(--font-sans);
}
.search-box__input::placeholder { color: var(--text-mute); }
.search-box--focused .search-box__input { border-color: var(--accent); }

.search-box__clear {
  position: absolute;
  right: 8px;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-mute);
  padding: 4px;
  display: flex;
  align-items: center;
}
.search-box__clear:hover { color: var(--text-2); }
</style>