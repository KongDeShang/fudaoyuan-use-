/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dropdown trigger="click" @command="onCommand">
    <el-button size="small" text aria-label="常用筛选视图">
      常用视图
      <el-icon class="preset-caret"><ArrowDown /></el-icon>
    </el-button>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item
          v-for="p in presets"
          :key="p.id"
          :command="'apply:' + p.id"
        >{{ p.name }}</el-dropdown-item>
        <el-dropdown-item v-if="!presets.length" disabled>还没有保存的视图</el-dropdown-item>
        <el-dropdown-item divided command="save">保存当前筛选…</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup>
import { ElMessage, ElMessageBox } from 'element-plus'
import { useFilterPresets } from '../../utils/useFilterPresets'

const props = defineProps({
  scope: { type: String, required: true },
  ui: { type: Object, required: true },
  keys: { type: Array, required: true }
})
const emit = defineEmits(['applied'])
const { presets, save, apply } = useFilterPresets(props.scope, props.ui, props.keys)

async function saveCurrent() {
  try {
    const { value } = await ElMessageBox.prompt(
      '只保存这份筛选条件，不保存页面临时展开状态。',
      '保存常用视图',
      {
        inputPlaceholder: '例如：本学期 · 不及格',
        confirmButtonText: '保存',
        cancelButtonText: '取消',
        inputValidator: v => (String(v || '').trim() ? true : '请给这个视图起个名字')
      }
    )
    const r = save(value)
    if (!r.ok) ElMessage.warning(r.reason)
    else ElMessage.success('已保存，可从「常用视图」直接切回')
  } catch (_) { /* 取消 */ }
}

function onCommand(command) {
  if (command === 'save') return saveCurrent()
  if (String(command).startsWith('apply:')) {
    const id = String(command).slice(6)
    const preset = presets.value.find(p => p.id === id)
    if (preset && apply(preset)) emit('applied', preset)
  }
}
</script>

<style scoped>
.preset-caret { margin-left: 2px; font-size: 11px; }
</style>
