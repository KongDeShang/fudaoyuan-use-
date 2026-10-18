/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="photo-upload">
    <div class="photo-upload__preview" :class="{ 'photo-upload__preview--empty': !showPhoto }">
      <img v-if="showPhoto" :src="modelValue" alt="照片预览" @error="broken = true" />
      <el-icon v-else :size="22"><Picture /></el-icon>
    </div>

    <div class="photo-upload__actions">
      <el-button size="small" @click="choose">{{ modelValue ? '更换照片' : '上传照片' }}</el-button>
      <el-button v-if="modelValue" size="small" link type="danger" @click="remove">移除</el-button>
      <div class="photo-upload__hint">自动裁剪为正方形，压缩后保存在本地</div>
    </div>

    <input
      ref="fileRef"
      type="file"
      accept="image/*"
      style="display: none"
      @change="onFileChange"
    />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { compressImage } from '../../utils/image'

// <Picture /> 走全局注册（main.js 注册了全部 EP 图标），不在这里 import：
// 项目里所有视图都是这个写法，混两种风格迟早有人删掉"看着没用到"的那份。

const props = defineProps({
  modelValue: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue'])

const fileRef = ref(null)

// 存着的照片可能已经坏了（备份 JSON 被手改过、旧记录里的截断 base64）——
// 那时预览位置会变成浏览器的碎图图标，不如直接回到"未上传"的样子
const broken = ref(false)
watch(() => props.modelValue, () => { broken.value = false })
const showPhoto = computed(() => !!props.modelValue && !broken.value)

function choose() {
  fileRef.value?.click()
}

async function onFileChange(event) {
  const file = event.target.files?.[0]
  // 同一个文件连选两次不会再触发 change，用完必须清空
  event.target.value = ''
  if (!file) return

  try {
    const dataUrl = await compressImage(file)
    emit('update:modelValue', dataUrl)
  } catch (error) {
    ElMessage.error(`${error.message || '照片处理失败'}，请换一张再试`)
  }
}

function remove() {
  emit('update:modelValue', '')
}
</script>

<style scoped>
.photo-upload {
  display: flex;
  align-items: center;
  gap: 12px;
}

.photo-upload__preview {
  width: 72px;
  height: 72px;
  border-radius: var(--r-sm, 10px);
  overflow: hidden;
  border: 1px solid var(--line);
  background: var(--card-2, #fafafa);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.photo-upload__preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.photo-upload__preview--empty {
  color: var(--text-mute);
}

.photo-upload__actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.photo-upload__hint {
  font-size: 12px;
  color: var(--text-mute);
}
</style>
