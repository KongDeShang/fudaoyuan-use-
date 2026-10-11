/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="search-box" :class="{ 'search-box--focused': focused }">
    <el-icon class="search-box__icon" aria-hidden="true"><Search /></el-icon>
    <!-- placeholder 不算可访问名（输进去就没了，读屏也不保证播报）—— 另给 aria-label。
         默认沿用 placeholder 的文案：屏幕上看得到什么字，读屏就念什么字。 -->
    <input
      ref="inputRef"
      v-model="modelValue"
      class="search-box__input"
      :placeholder="placeholder"
      :aria-label="ariaLabel || placeholder"
      @focus="focused = true"
      @blur="focused = false"
      @input="$emit('update:modelValue', modelValue)"
      @keydown.escape="clear"
    />
    <!-- 这个按钮只在有内容时出现，扫描器扫空搜索框时看不到它；但它确实是
         一个"只有叉号没有名字"的按钮 —— 读屏只会念"按钮"。 -->
    <button v-if="modelValue" class="search-box__clear" type="button" aria-label="清空搜索" title="清空" @click="clear">
      <el-icon aria-hidden="true"><Close /></el-icon>
    </button>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '搜索…' },
  /** 可访问名。留空就用 placeholder —— 只有极少数地方需要在占位文案之外补一句更准的话 */
  ariaLabel: { type: String, default: '' }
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