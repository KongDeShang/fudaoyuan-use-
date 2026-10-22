/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-button v-if="sheet" :type="type" :size="size" @click="open">
    <el-icon><Upload /></el-icon>
    {{ label }}
  </el-button>
  <ImportDialog
    v-if="sheet"
    ref="dialogRef"
    v-model="visible"
    :collection="collection"
    @done="onDone"
  />
</template>

<script setup>
import { computed, ref } from 'vue'
import { Upload } from '@element-plus/icons-vue'
import { getSheet } from '../../utils/dataSheets'
import ImportDialog from '../import/ImportDialog.vue'

const props = defineProps({
  collection: { type: String, required: true },
  label: { type: String, default: '导入' },
  type: { type: String, default: '' },
  size: { type: String, default: '' }
})
const emit = defineEmits(['done'])

const visible = ref(false)
const dialogRef = ref(null)
const sheet = computed(() => getSheet(props.collection))

function open() {
  if (sheet.value) visible.value = true
}
function onDone(payload) {
  emit('done', payload)
}

defineExpose({ open })
</script>
