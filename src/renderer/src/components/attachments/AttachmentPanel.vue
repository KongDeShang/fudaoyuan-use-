/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <section
    class="att-panel"
    :class="{ 'att-panel--compact': compact }"
    :aria-busy="uploading"
    tabindex="0"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop.prevent="onDrop"
    @paste.prevent="onPaste"
  >
    <header class="att-head">
      <div class="att-head__main">
        <h3 class="att-title">
          材料
          <span v-if="items.length" class="att-count">{{ items.length }}</span>
        </h3>
        <span class="att-completeness" :class="{ 'is-missing': missing.length }">
          {{ missing.length ? `完整度 ${presentRequired}/${requiredTotal}` : '材料已齐' }}
        </span>
      </div>
      <div class="att-head__actions">
        <el-button
          v-if="deletedItems.length"
          link
          size="small"
          @click="deletedOpen = !deletedOpen"
        >
          <el-icon><RefreshLeft /></el-icon>
          最近删除 {{ deletedItems.length }}
        </el-button>
        <el-button
          v-if="!readonly"
          type="primary"
          size="small"
          :loading="uploading"
          :disabled="!ownerId"
          @click="pickFiles"
        >
          <el-icon><Upload /></el-icon>
          上传材料
        </el-button>
        <input
          v-if="!readonly"
          ref="fileInput"
          class="att-hidden-input"
          type="file"
          multiple
          :accept="accept"
          @change="onFilesPicked"
        >
      </div>
    </header>

    <p v-if="!ownerId" class="att-hint">先保存这条记录，再添加材料。</p>
    <p v-else-if="missing.length" class="att-hint att-hint--warn">
      还缺：{{ missing.map(c => c.label).join('、') }}。可以稍后补，不影响保存。
    </p>

    <div class="att-categories" role="tablist" aria-label="材料分类">
      <button
        v-for="c in policy.categories"
        :key="c.value"
        type="button"
        class="att-category"
        :class="{ 'is-active': selectedCategory === c.value }"
        role="tab"
        :aria-selected="selectedCategory === c.value"
        @click="selectedCategory = c.value"
      >
        {{ c.label }}
      </button>
    </div>

    <div v-if="dragging" class="att-drop">松开即可上传到“{{ selectedCategoryLabel }}”</div>

    <div
      v-if="!items.length"
      class="att-empty"
    >
      <el-icon><Paperclip /></el-icon>
      <span>还没有材料。点右上角上传，或把照片/文件拖进来。</span>
    </div>

    <div v-else class="att-grid">
      <article        v-for="it in items"
        :key="it.id"
        class="att-card"
        :class="{ 'is-missing': !isPresent(it) }"
      >
        <button
          type="button"
          class="att-thumb"
          :aria-label="`查看 ${it.name}`"
          @click="previewOrOpen(it)"
        >
          <img
            v-if="isImageExt(it.ext) && thumbs[it.id]"
            :src="thumbs[it.id]"
            :alt="it.name"
            loading="lazy"
          >
          <span v-else class="att-file-icon">
            <el-icon :size="28"><Document /></el-icon>
            <span>{{ extLabel(it.ext) }}</span>
          </span>
        </button>
        <div class="att-card__body">
          <div class="att-name" :title="it.name">{{ it.name }}</div>
          <div class="att-meta">
            <span>{{ categoryLabel(ownerType, it.category) }}</span>
            <span>·</span>
            <span>{{ formatBytes(it.bytes) }}</span>
            <span v-if="it.sensitive" class="att-private">
              <el-icon><Lock /></el-icon> 隐私
            </span>
          </div>
          <div v-if="!isPresent(it)" class="att-missing">文件不在本机</div>
          <div class="att-card__actions">
            <el-button link size="small" @click="open(it)">打开</el-button>
            <el-button v-if="isPresent(it)" link size="small" @click="reveal(it)">定位</el-button>
            <template v-if="!readonly">
              <el-button link size="small" @click="toggleSensitive(it)">
                {{ it.sensitive ? '取消隐私' : '标为隐私' }}
              </el-button>
              <el-button link size="small" type="danger" @click="askRemove(it)">删除</el-button>
            </template>
          </div>
        </div>
      </article>
    </div>

    <div v-if="deletedOpen" class="att-deleted">
      <div class="att-deleted__head">
        <span>最近删除（本记录）</span>
        <span class="att-deleted__hint">30 天内可恢复</span>
      </div>
      <div v-for="it in deletedItems" :key="it.id" class="att-deleted__row">
        <span class="att-name" :title="it.name">{{ it.name }}</span>
        <span class="att-meta">{{ formatBytes(it.bytes) }}</span>
        <el-button v-if="!readonly" link size="small" type="primary" @click="restoreItem(it)">恢复</el-button>
      </div>
    </div>

    <el-alert
      v-if="error"
      class="att-error"
      type="error"
      :title="error"
      :closable="true"
      show-icon
      @close="clearError"
    />

    <el-dialog v-model="previewOpen" :title="previewName" width="min(880px, 92vw)" append-to-body>
      <img v-if="previewUrl" :src="previewUrl" :alt="previewName" class="att-preview">
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Document, Lock, Paperclip, RefreshLeft, Upload } from '@element-plus/icons-vue'
import { useAppStore } from '../../stores/appStore'
import { useAttachments } from '../../utils/attachments/useAttachments'
import { categoryLabel, extLabel, isImageExt } from '../../utils/attachments/policy'
import { formatBytes } from '../../utils/formatBytes'
import { confirmDanger } from '../../utils/confirmDanger'
import { canWriteRecords } from '../../features/accessControl'

const props = defineProps({
  ownerType: { type: String, required: true },
  ownerId: { type: String, default: '' },
  compact: { type: Boolean, default: false },
  readonly: { type: Boolean, default: false }
})

// 普通学生浏览身份整站只读：材料只可查看/打开，不能上传、删除或恢复
const readonly = computed(() => props.readonly || !canWriteRecords({ collection: props.ownerType }))

const store = useAppStore()
const {
  policy, items, deletedItems, missing, uploading, error,
  uploadFiles, remove, restore, setSensitive, open, reveal, read, isPresent, refreshPresent
} = useAttachments(store, props.ownerType, props.ownerId)

const fileInput = ref(null)
const selectedCategory = ref(policy.value.categories[0]?.value || 'other')
const deletedOpen = ref(false)
const previewOpen = ref(false)
const previewUrl = ref('')
const previewName = ref('')
const thumbs = reactive({})
const dragging = ref(false)
let disposed = false

const selectedCategoryLabel = computed(() => categoryLabel(props.ownerType, selectedCategory.value))

const requiredTotal = computed(() => policy.value.required.length)
const presentRequired = computed(() => requiredTotal.value - missing.value.length)

const accept = computed(() => {
  const exts = ['pdf', 'txt', 'md', 'csv', 'rtf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
    'wps', 'et', 'dps', 'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'zip', 'rar', '7z']
  return exts.map(e => '.' + e).join(',')
})

watch(() => props.ownerType, () => {
  selectedCategory.value = policy.value.categories[0]?.value || 'other'
})

function pickFiles() {
  fileInput.value?.click()
}

async function onFilesPicked(e) {
  const files = Array.from(e.target.files || [])
  e.target.value = ''
  await upload(files)
}

async function onDrop(e) {
  dragging.value = false
  if (readonly.value) return
  await upload(Array.from(e.dataTransfer?.files || []))
}

async function onPaste(e) {
  if (readonly.value) return
  const files = Array.from(e.clipboardData?.files || [])
  if (files.length) await upload(files)
}

async function upload(files) {
  if (readonly.value || !files.length) return
  const r = await uploadFiles(files, selectedCategory.value)
  if (r.failed.length) {
    ElMessage.warning(`有 ${r.failed.length} 个材料没有上传成功，详情见下方`)
  } else if (r.added) {
    ElMessage.success(`已添加 ${r.added} 个材料`)
  }
}

async function askRemove(it) {
  if (!await confirmDanger(
    `将删除材料「${it.name}」。它会进入本记录的“最近删除”，30 天内可以恢复；记录删除不受影响。`,
    '确认删除材料'
  )) return
  await remove(it)
}

async function restoreItem(it) {
  await restore(it)
  ElMessage.success('材料已恢复')
}

function clearError() {
  error.value = ''
}

function toggleSensitive(it) {
  setSensitive(it, !it.sensitive)
}

async function previewOrOpen(it) {
  if (isImageExt(it.ext)) {
    const r = await read(it)
    if (!r) return
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
    const type = it.ext === 'png' ? 'image/png' : it.ext === 'gif' ? 'image/gif' : it.ext === 'webp' ? 'image/webp' : 'image/jpeg'
    previewUrl.value = URL.createObjectURL(new Blob([r.data], { type }))
    previewName.value = it.name
    previewOpen.value = true
    return
  }
  await open(it)
}

async function loadThumb(it) {
  if (thumbs[it.id] || !isImageExt(it.ext)) return
  const r = await read(it)
  if (!r || disposed) return
  const type = it.ext === 'png' ? 'image/png' : it.ext === 'gif' ? 'image/gif' : it.ext === 'webp' ? 'image/webp' : 'image/jpeg'
  thumbs[it.id] = URL.createObjectURL(new Blob([r.data], { type }))
}

function loadThumbs() {
  for (const it of items.value) void loadThumb(it)
}

watch(items, loadThumbs, { deep: true })

onMounted(async () => {
  await refreshPresent()
  loadThumbs()
})
onBeforeUnmount(() => {
  disposed = true
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  for (const url of Object.values(thumbs)) URL.revokeObjectURL(url)
})
</script>

<style scoped>
.att-panel { display: flex; flex-direction: column; gap: 10px; outline: none; }
.att-panel:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.att-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.att-head__main { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.att-head__actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.att-title { margin: 0; font-size: 14px; font-weight: 700; color: var(--text-1); display: flex; gap: 6px; align-items: baseline; }
.att-count { font-size: 12px; font-weight: 500; color: var(--text-3); }
.att-completeness { font-size: 12px; color: var(--text-3); }
.att-completeness.is-missing { color: var(--warn); }
.att-hint { margin: 0; font-size: 12px; color: var(--text-3); line-height: 1.5; }
.att-hint--warn { color: var(--warn); }
.att-categories { display: flex; gap: 6px; flex-wrap: nowrap; overflow-x: auto; padding-bottom: 2px; }
.att-drop { border: 1px dashed var(--accent); border-radius: var(--r-sm, 8px); padding: 10px; text-align: center; color: var(--accent); font-size: 12px; background: var(--accent-soft, rgba(79,124,255,.08)); }
.att-category {
  border: 1px solid var(--line); background: var(--card-2, transparent); color: var(--text-2);
  border-radius: 999px; padding: 4px 10px; font-size: 12px; cursor: pointer; white-space: nowrap;
  transition: background .12s ease, color .12s ease, border-color .12s ease;
}
.att-category.is-active { background: var(--accent-soft, rgba(79,124,255,.12)); color: var(--accent); border-color: color-mix(in srgb, var(--accent) 35%, transparent); }
.att-empty { display: flex; align-items: center; gap: 8px; min-height: 76px; padding: 12px; border: 1px dashed var(--line); border-radius: var(--r-sm, 8px); color: var(--text-3); font-size: 13px; }
.att-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.att-card { display: flex; flex-direction: column; min-width: 0; border: 1px solid var(--line); border-radius: var(--r-sm, 8px); overflow: hidden; background: var(--card); }
.att-card.is-missing { border-color: color-mix(in srgb, var(--warn) 45%, var(--line)); }
.att-thumb { display: flex; align-items: center; justify-content: center; width: 100%; height: 98px; padding: 0; border: 0; background: var(--card-2); cursor: pointer; overflow: hidden; }
.att-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.att-file-icon { display: flex; flex-direction: column; align-items: center; gap: 4px; color: var(--text-3); font-size: 11px; }
.att-card__body { padding: 8px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.att-name { font-size: 12px; color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.att-meta { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; font-size: 11px; color: var(--text-3); }
.att-private { color: var(--accent); display: inline-flex; align-items: center; gap: 2px; }
.att-missing { font-size: 11px; color: var(--warn); }
.att-card__actions { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 2px; }
.att-card__actions :deep(.el-button) { padding: 0 2px; height: auto; }
.att-deleted { border: 1px solid var(--line); border-radius: var(--r-sm, 8px); padding: 8px; background: var(--card-2, transparent); }
.att-deleted__head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-2); margin-bottom: 6px; }
.att-deleted__hint { color: var(--text-3); }
.att-deleted__row { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 4px 0; border-top: 1px solid var(--line); font-size: 12px; }
.att-deleted__row .att-name { flex: 1; }
.att-error { margin-top: 2px; }
.att-hidden-input { display: none; }
.att-preview { display: block; max-width: 100%; max-height: 70vh; margin: 0 auto; object-fit: contain; }
.att-panel--compact .att-grid { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }
.att-panel--compact .att-thumb { height: 82px; }
</style>
