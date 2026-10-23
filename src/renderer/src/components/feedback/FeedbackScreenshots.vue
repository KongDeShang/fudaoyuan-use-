/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div
    class="feedback-shots"
    :class="{ 'is-disabled': disabled }"
    @dragover.prevent
    @drop.prevent="onDropScreenshots"
  >
    <div class="feedback-shots__head">
      <span>截图（选填）</span>
      <span>{{ shots.length }} / {{ max }}</span>
    </div>
    <div class="feedback-shots__grid">
      <figure v-for="(src, i) in shots" :key="i" class="feedback-shot">
        <img :src="src" :alt="`截图 ${i + 1}`" />
        <button
          v-if="!disabled"
          type="button"
          class="feedback-shot__remove"
          :aria-label="`移除截图 ${i + 1}`"
          @click="removeScreenshot(i)"
        >×</button>
      </figure>
      <button
        v-if="!disabled && shots.length < max"
        type="button"
        class="feedback-shot-add"
        @click="pickScreenshots"
      >
        <el-icon><Plus /></el-icon>
        <span>添加截图</span>
      </button>
    </div>
    <input
      ref="shotsInput"
      class="feedback-shots__input"
      type="file"
      accept="image/*"
      multiple
      :disabled="disabled"
      @change="onScreenshotInput"
    />
    <p>最多 {{ max }} 张、单张 3MB；不要截到学生姓名、学号、成绩或谈话内容。</p>
  </div>
</template>

<script setup>
/**
 * 反馈截图选择器（v3.1.1）。
 *
 * 设置页「关于-反馈」和错误反馈弹窗共用这一份：选图/拖拽/粘贴、压缩、上限、
 * 预览、删除都在这里；父组件只拿 data URL 数组，再交给反馈包。
 *
 * 邮件直发不带图 —— 这是通道限制，不是这个组件的限制；UI 上由使用方提示。
 */
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { MAX_SCREENSHOTS, canAddScreenshot } from '../../utils/feedback'

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  max: { type: Number, default: MAX_SCREENSHOTS },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

const shotsInput = ref(null)
const shots = computed(() => Array.isArray(props.modelValue) ? props.modelValue : [])

function update(next) {
  emit('update:modelValue', next)
}

function pickScreenshots() {
  if (props.disabled) return
  shotsInput.value?.click()
}

function onScreenshotInput(event) {
  const files = [...(event.target?.files || [])]
  if (event.target) event.target.value = ''
  void addScreenshots(files)
}

function onDropScreenshots(event) {
  if (props.disabled) return
  const files = [...(event.dataTransfer?.files || [])]
  void addScreenshots(files)
}

function removeScreenshot(index) {
  if (props.disabled) return
  update(shots.value.filter((_, i) => i !== index))
}

async function addScreenshots(files) {
  if (props.disabled) return
  const next = [...shots.value]
  for (const file of files) {
    const check = canAddScreenshot(file, next)
    if (!check.ok) {
      ElMessage.warning(check.error)
      continue
    }
    try {
      next.push(await compressScreenshot(file))
    } catch (error) {
      ElMessage.error(`截图读取失败：${error?.message || error}`)
    }
  }
  if (next.length !== shots.value.length) update(next)
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片格式无法识别'))
    img.src = src
  })
}

/**
 * 小图原样保留；大图压到最长边 1600px / JPEG 0.85。
 * 反馈包里图片是 base64，不压的话 5 张手机截图就能把包撑到几十 MB。
 * canvas 不可用（测试环境）时直接回退原图，不能让“附截图”变成必失败。
 */
async function compressScreenshot(file) {
  const original = await readAsDataUrl(file)
  if (file.size <= 600 * 1024) return original
  if (typeof document === 'undefined' || typeof Image === 'undefined') return original
  try {
    const img = await loadImage(original)
    const maxEdge = 1600
    const edge = Math.max(img.naturalWidth || img.width || 1, img.naturalHeight || img.height || 1)
    const scale = Math.min(1, maxEdge / edge)
    if (scale >= 1) return original
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale))
    canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale))
    const context = canvas.getContext('2d')
    if (!context) return original
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch (_) {
    return original
  }
}
</script>

<style scoped>
.feedback-shots {
  padding: 12px;
  border: 1px dashed var(--line);
  border-radius: var(--r-md);
  background: var(--card);
}
.feedback-shots.is-disabled { opacity: .6; }
.feedback-shots__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--weight-md);
}
.feedback-shots__head span:last-child { color: var(--text-mute); font-weight: var(--weight-rg); }
.feedback-shots__grid { display: flex; flex-wrap: wrap; gap: 8px; }
.feedback-shot {
  position: relative;
  width: 88px;
  height: 66px;
  margin: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  overflow: hidden;
  background: var(--card-2);
}
.feedback-shot img { display: block; width: 100%; height: 100%; object-fit: cover; }
.feedback-shot__remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, .55);
  color: var(--el-color-white);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.feedback-shot-add {
  width: 88px;
  height: 66px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px dashed var(--line);
  border-radius: var(--r-sm);
  background: var(--card-2);
  color: var(--text-3);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.feedback-shot-add:hover { border-color: var(--accent); color: var(--accent); }
.feedback-shots__input { display: none; }
.feedback-shots p { margin: 8px 0 0; color: var(--text-mute); font-size: 11.5px; line-height: 1.5; }
</style>
