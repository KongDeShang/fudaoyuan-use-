/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="docs-view">
    <div class="page-header">
      <h2 class="page-title">资料库</h2>
      <div class="header-actions">
        <el-button
          v-if="electron"
          type="primary"
          size="small"
          :loading="uploading"
          @click="pickFile"
        >
          <el-icon><Upload /></el-icon> 添加文件
        </el-button>
        <el-button v-if="electron" size="small" :disabled="loading" @click="load">
          <el-icon><Refresh /></el-icon> 刷新
        </el-button>
      </div>
    </div>

    <!-- 网页预览里整页不可用。**不能画成"资料库是空的"** —— 那会让用户在浏览器里
         反复点"添加文件"而什么都不会发生（这条通道本来就不存在）。 -->
    <el-card v-if="!electron" shadow="hover">
      <EmptyState
        icon="Monitor"
        title="资料库只在桌面端可用"
        description="网页预览里没有本机文件系统。装好客户端后，可以在这里存政策文件、通知与模板。"
      />
    </el-card>

    <template v-else>
      <!-- 两件必须写在界面上、又是"看不出来"的事：
             ① 文件存在本机数据目录，**不进备份**（备份导出的是数据，不含这些文件）；
             ② 只收哪些类型 —— 收哪几类由主进程的白名单说了算，这里不抄第二份。 -->
      <div class="docs-note">
        <el-icon><InfoFilled /></el-icon>
        <span>
          文件存在本机数据目录的 <code>documents</code> 里，<b>不随备份导出</b>；
          只收办公文档、图片、纯文本与压缩包，其他类型会被拒绝。随程序安装的固定资产为只读，
          不进入本机数据，也不参与备份或班内同步。
        </span>
      </div>

      <el-card shadow="hover">
        <div v-if="files.length" class="doc-list">
          <div
            v-for="f in files"
            :key="f.id || f.name"
            class="doc-item"
            :class="{ 'doc-item--bundled': f.readonly }"
          >
            <div class="doc-item__icon">
              <el-icon :size="20" color="var(--accent)"><Document /></el-icon>
            </div>
            <div class="doc-item__info">
              <div class="doc-item__name" :title="f.title || f.name">
                <span class="doc-item__title">{{ f.title || f.name }}</span>
                <span v-if="f.readonly" class="doc-item__badge">随程序安装</span>
              </div>
              <div v-if="f.description" class="doc-item__description">{{ f.description }}</div>
              <div class="doc-item__meta">
                <template v-if="f.readonly">只读 · </template>{{ sizeText(f.size) }}
                <template v-if="!f.readonly"> · {{ timeText(f.mtime) }}</template>
              </div>
            </div>
            <div class="doc-item__actions">
              <el-button link size="small" @click="openFile(f)">打开</el-button>
              <el-button v-if="!f.readonly" link size="small" type="danger" @click="confirmDelete(f)">删除</el-button>
            </div>
          </div>
        </div>
        <EmptyState
          v-else
          icon="Folder"
          title="资料库还是空的"
          description="把常用的政策文件、模板、通知放进来，随时点开。"
        >
          <template #action>
            <el-button type="primary" @click="pickFile">添加文件</el-button>
          </template>
        </EmptyState>
      </el-card>

      <!-- 隐藏的文件输入：主进程不再接收"任意路径"（那条分支是执行链的一环，
           已删），走的是"把选中的文件内容递过去"。accept 故意不写死扩展名 ——
           白名单只有主进程那一份，这里再抄一个子集会立刻分家：
           要么拒绝了一份界面允许的，要么放行了一份主进程会拒的。 -->
      <input
        ref="fileInput"
        type="file"
        class="docs-file-input"
        aria-hidden="true"
        tabindex="-1"
        @change="onPicked"
      />
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import EmptyState from '../components/feedback/EmptyState.vue'
import { isElectron, addDocFile, openDocFile, deleteDocFile, readAllDocs, openBundledDoc } from '../utils/ebridge'
import { readableIpcError } from '../utils/ipcError'
import { relativeTime } from '../utils/dates'

/**
 * 资料库（本机文件柜）。
 *
 * 这一页是 main/docsIpc.js 那个子系统的入口 —— 在那之前，主进程四个通道
 * （addFile/open/delete/readAll）**渲染层一个调用方都没有**：功能全在，
 * 界面上却是死的。要么接上、要么删掉，这里选了接上（理由见交付说明）。
 *
 * 主进程侧的规矩（白名单、体积上限、路径越界复核）一条都不在这里重复实现：
 * 界面只负责"选文件 → 递内容 → 按主进程说的结果如实提示"。**拒绝原因直接
 * 用主进程写的那句**（"不支持的文件类型：.exe"），不在这里另编一套话术 ——
 * 两份话术迟早分家，而分家的方向恰好是界面说"可以"、后台其实拒了。
 */

const electron = isElectron()
const fileInput = ref(null)
const files = ref([])
const loading = ref(false)
const uploading = ref(false)

/**
 * 单文件上限（MB）。**与 src/main/docsIpc.js 的 MAX_BYTES 是同一个数**，
 * 一致性由 tests/docsView.test.js 钉住（这条前端预检的意义只是"别把一个
 * 2GB 的文件先读进内存再被拒"——真正说了算的仍是主进程那一份）。
 */
const MAX_MB = 64

const sizeText = (n) => {
  const b = Number(n)
  if (!Number.isFinite(b) || b < 0) return '—'
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

/** 时间列：能算相对时间的给"3 天前"，算不出来的原样印 ISO 串（不要 NaN天前） */
const timeText = (mtime) => {
  const rel = relativeTime(mtime)
  return rel === '—' ? String(mtime || '').slice(0, 10) : rel
}

async function load() {
  if (!electron) return
  loading.value = true
  try {
    const list = await readAllDocs()
    // 最近放进去的排前面：刚存的文件会在第二屏等着，等于没存
    files.value = (Array.isArray(list) ? list : [])
      .filter(f => f && typeof f.name === 'string')
      .sort((a, b) => {
        if (!!a.readonly !== !!b.readonly) return a.readonly ? -1 : 1
        return String(b.mtime || '').localeCompare(String(a.mtime || ''))
      })
  } catch (err) {
    ElMessage.error('读取资料库失败：' + readableIpcError(err))
  } finally {
    loading.value = false
  }
}

function pickFile() {
  fileInput.value?.click()
}

/** 选中文件 → 读成字节 → 交给主进程落盘。失败一律照原话说出来。 */
async function onPicked(e) {
  const input = e.target
  const file = input?.files && input.files[0]
  // 同一个文件连选两次也要能触发 change，所以无论成败都要清空 input
  if (input) input.value = ''
  if (!file) return

  if (file.size > MAX_MB * 1024 * 1024) {
    ElMessage.error(`文件过大：上限 ${MAX_MB}MB（这个文件 ${sizeText(file.size)}）`)
    return
  }

  uploading.value = true
  try {
    const buf = await file.arrayBuffer()
    await addDocFile({ name: file.name, buffer: new Uint8Array(buf) })
    ElMessage.success(`已存入资料库：${file.name}`)
    await load()
  } catch (err) {
    // 主进程的拒绝原因是具名的（扩展名不在白名单、路径越界、体积超限…），
    // 剥掉 Electron 那层 invoke 外壳后原样显示
    ElMessage.error('存入失败：' + readableIpcError(err))
  } finally {
    uploading.value = false
  }
}

async function openFile(f) {
  try {
    if (f.source === 'bundled') await openBundledDoc({ id: f.id })
    else await openDocFile({ path: f.path })
  } catch (err) {
    ElMessage.error('打开失败：' + readableIpcError(err))
  }
}

async function confirmDelete(f) {
  try {
    await ElMessageBox.confirm(`确定删除「${f.name}」？此操作不可恢复。`, '删除文件', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch (_) {
    return // 用户取消
  }
  try {
    await deleteDocFile({ path: f.path })
    ElMessage.success('已删除')
    await load()
  } catch (err) {
    ElMessage.error('删除失败：' + readableIpcError(err))
  }
}

onMounted(load)
</script>

<style scoped>
.docs-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0 0 12px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--card-2, #fafafa);
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
.docs-note code {
  padding: 0 4px;
  border-radius: 4px;
  background: var(--line-2, #eee);
}

.doc-list {
  display: flex;
  flex-direction: column;
}
.doc-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--line-2, #f0f0f0);
}
.doc-item--bundled {
  margin-bottom: 6px;
  padding: 12px;
  border: 1px solid var(--accent-line, rgba(31,79,122,.18));
  border-radius: var(--r-sm, 10px);
  background: var(--accent-soft, rgba(31,79,122,.06));
}
.doc-item:last-child {
  border-bottom: none;
}
.doc-item__icon {
  flex: none;
}
.doc-item__info {
  flex: 1;
  min-width: 0;
}
.doc-item__name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--text-1);
}
.doc-item__title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-item__badge {
  flex: none;
  padding: 1px 7px;
  border: 1px solid var(--accent-line, rgba(31,79,122,.18));
  border-radius: 999px;
  color: var(--accent-ink);
  background: var(--card);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.6;
}
.doc-item__description {
  margin-top: 3px;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.55;
}
.doc-item__meta {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
}
.doc-item__actions {
  flex: none;
}

.docs-file-input {
  display: none;
}
</style>
