/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
<!-- ClassArchiveDialog：班级花名册包导出弹窗（B-3 从 Students.vue 拆出）。
     纯展示 + v-model 双向状态；「开始导出」与「取消」都回抛给父级，落包逻辑留在原页。 -->
<script setup>
import { computed } from 'vue'
import { ARCHIVE_RECORD_OPTIONS } from '../../utils/classArchiveSheets'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  classValue: { type: String, default: '' },
  includeSensitive: { type: Boolean, default: false },
  recordKeys: { type: Array, default: () => [] },
  classOptions: { type: Array, default: () => [] },
  busy: { type: Boolean, default: false },
  progress: { type: Number, default: 0 },
  stage: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'update:classValue', 'update:includeSensitive', 'update:recordKeys', 'start'])

const classProxy = computed({
  get: () => props.classValue,
  set: (v) => emit('update:classValue', v)
})
const sensitiveProxy = computed({
  get: () => props.includeSensitive,
  set: (v) => emit('update:includeSensitive', v)
})
const keysProxy = computed({
  get: () => props.recordKeys,
  set: (v) => emit('update:recordKeys', v)
})

function close() { emit('update:modelValue', false) }
function onStart() { emit('start') }
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    @update:model-value="(v) => emit('update:modelValue', v)"
    title="导出班级花名册包"
    width="520px"
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
    :show-close="!busy"
  >
    <p class="archive-lead">
      生成一个班的花名册、记录表、学生照片和说明文件。照片按“学号-姓名”命名，
      文件只保存在你选择的本地位置。
    </p>
    <el-form label-width="92px" class="archive-form">
      <el-form-item label="班级">
        <el-select v-model="classProxy" placeholder="选择班级" style="width: 100%" :disabled="busy">
          <el-option
            v-for="c in classOptions"
            :key="c.className"
            :label="`${c.className} · ${c.total} 人 · ${c.photoCount} 张照片`"
            :value="c.className"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="敏感内容">
        <el-checkbox v-model="sensitiveProxy" :disabled="busy">
          包含身份证号、家庭住址、家长联系方式
        </el-checkbox>
        <div class="archive-tip">
          默认不导出；勾选后请按学校数据管理规定保管。个人记录是否包含由下方“记录内容”单独控制。
        </div>
      </el-form-item>
      <el-form-item label="记录内容">
        <el-checkbox-group v-model="keysProxy" class="archive-records">
          <el-checkbox
            v-for="option in ARCHIVE_RECORD_OPTIONS"
            :key="option.key"
            :value="option.key"
            :disabled="busy"
          >
            {{ option.label }}
          </el-checkbox>
        </el-checkbox-group>
        <div class="archive-tip">
          七类记录默认全部包含；取消勾选可主动排除，无法可靠归属到本班的数据不会进入档案包。
        </div>
      </el-form-item>
    </el-form>

    <div v-if="busy" class="archive-progress" aria-live="polite">
      <el-progress :percentage="progress" :stroke-width="8" />
      <span>{{ stage }}</span>
    </div>

    <template #footer>
      <el-button :disabled="busy" @click="close">取消</el-button>
      <el-button
        type="primary"
        :loading="busy"
        :disabled="!classValue || !classOptions.length"
        @click="onStart"
      >
        开始导出
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.archive-lead {
  margin: 0 0 16px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
}
.archive-form :deep(.el-form-item:last-child) { margin-bottom: 0; }
.archive-tip {
  width: 100%;
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
.archive-records {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 14px;
  width: 100%;
}
.archive-progress {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 18px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--bg-sunken);
}
.archive-progress > span {
  font-size: 12.5px;
  color: var(--text-3);
}
</style>
