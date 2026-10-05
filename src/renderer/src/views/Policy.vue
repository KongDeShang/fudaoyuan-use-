<template>
  <div class="policy-view">
    <div class="page-header">
      <h2 class="page-title">政策智库</h2>
      <div class="header-actions">
        <el-select v-model="filterCategory" placeholder="分类" aria-label="分类" clearable size="small" style="width: 120px">
          <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="importRef?.open()">
          <el-icon><UploadFilled /></el-icon> 导入文件
        </el-button>
        <el-button @click="openAdd">
          <el-icon><Plus /></el-icon> 手动新增
        </el-button>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="policy-list">
        <div v-for="record in filteredRecords" :key="record.id" class="policy-item">
          <div class="policy-item__info">
            <div class="policy-item__title">{{ record.title }}</div>
            <div class="policy-item__meta">
              <span v-if="record.category">{{ record.category }}</span>
              <span v-if="record.issuer">{{ record.issuer }}</span>
              <span v-if="record.docNo">{{ record.docNo }}</span>
              <span v-if="record.effectiveDate">生效 {{ record.effectiveDate }}</span>
            </div>
            <!-- 状态只在**用户标过**的时候出现。旧记录没有这个字段，
                 给它补一个「现行」等于替用户下了一个他没下过的判断。 -->
            <div v-if="record.status || tagListOf(record).length" class="policy-item__tags">
              <el-tag v-if="record.status" size="small" :type="record.status === '已废止' ? 'info' : 'success'">
                {{ record.status }}
              </el-tag>
              <el-tag v-for="t in tagListOf(record)" :key="t" size="small" effect="plain">{{ t }}</el-tag>
            </div>
            <div v-if="record.summary" class="policy-item__summary">{{ record.summary }}</div>

            <!-- 附件：能打开就打开它；文件不在了要**说出来**，因为备份是纯 JSON、
                 附件不在备份包里，换台电脑或恢复备份之后就会是这个样子。 -->
            <div v-if="record.file" class="policy-item__file">
              <template v-if="filePresent(record.file)">
                <el-icon><Paperclip /></el-icon>
                <el-button link size="small" @click="openAttach(record)">{{ record.file.name }}</el-button>
                <span class="policy-item__file-size">{{ sizeText(record.file.size) }}</span>
              </template>
              <template v-else>
                <el-icon><WarningFilled /></el-icon>
                <span class="policy-item__file-missing">
                  附件「{{ record.file.name }}」不在这台电脑上（附件不随备份导出）
                </span>
              </template>
            </div>

            <!-- 有文件却没正文：说清楚为什么搜不到它，别让用户以为软件坏了 -->
            <div v-if="record.file && !hasSearchableText(record)" class="policy-item__note">
              {{ record.parsed?.note || '还没有提取到正文，政策问答引用不到这一条' }}
            </div>
          </div>
          <div class="policy-item__date">{{ record.date }}</div>
          <div class="policy-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Document" title="暂无政策文件" description="把政策文件拖进来，自动提取正文并存进本机">
        <template #action><el-button type="primary" @click="importRef?.open()">导入政策文件</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑政策' : '新增政策'"
      :fields="formFields"
      :model-value="formData"
      @submit="onSubmit"
    />
    <PolicyImportDialog ref="importRef" @saved="onImported" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import PolicyImportDialog from '../components/policy/PolicyImportDialog.vue'
import { readableIpcError } from '../utils/ipcError'
import { openPolicyFile, deletePolicyFile, listPolicyFiles } from '../utils/ebridge'
import {
  POLICY_CATEGORIES, POLICY_STATUSES, DEFAULT_POLICY_STATUS,
  splitTags, hasSearchableText, sizeText
} from '../utils/policy'

const store = useAppStore()
const filterCategory = ref('')
const importRef = ref(null)

const categories = POLICY_CATEGORIES

/** 本机现有的附件落盘名。用来认出「记录说有附件、文件却不在」的那些记录。 */
const presentFiles = ref(new Set())
/** 有没有**真的读成功过**一次清单 —— 见 filePresent */
const filesKnown = ref(false)

async function refreshFiles() {
  try {
    const list = await listPolicyFiles()
    presentFiles.value = new Set(Array.isArray(list) ? list : [])
    filesKnown.value = true
  } catch (err) {
    // 读不到就当"不确定"，而不是当"文件丢了"（见 filePresent）
    console.error('[政策] 读取附件清单失败', err)
    filesKnown.value = false
  }
}

/**
 * 文件在不在。
 *
 * **没读到过清单时不判定"不在"** —— "还没读/读失败"和"这台电脑上确实没有"
 * 是两件事，前者亮一整屏警告就是在撒谎。读不到时按"在"处理，只有在清单
 * 真的读到手、而这一条不在里面时，才说它丢了。
 */
function filePresent(file) {
  if (!file || !file.storedName) return false
  if (!filesKnown.value) return true
  return presentFiles.value.has(file.storedName)
}

onMounted(refreshFiles)

const tagListOf = (record) => splitTags(record.tags)

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'policy',
  idPrefix: 'pol',
  defaults: {
    title: '', category: '学生管理', issuer: '', docNo: '', date: '',
    effectiveDate: '', status: DEFAULT_POLICY_STATUS, tags: '', sourceUrl: '',
    summary: '', content: '', notes: ''
  },
  onAfterDelete: async (record) => {
    // 记录没了，附件留着就是永远不会被引用的垃圾 —— 而且它在「数据与存储」里
    // 还占着一份体积，用户再也找不到是谁占的。删除确认里已经写明了这一点。
    if (!record?.file?.storedName) return
    try {
      const res = await deletePolicyFile({ storedName: record.file.storedName })
      if (res && res.removed === false) {
        ElMessage.info('记录已删除；附件早就不在本机了')
      }
      refreshFiles()
    } catch (err) {
      console.error('[政策] 删除附件失败', err)
      ElMessage.warning('记录已删除，但附件删除失败：' + readableIpcError(err))
    }
  },
  // 附件会被一起删掉这件事必须在**按下确认之前**说清楚。
  // （弹窗里换行不会渲染成一个空行，所以写成一句话，不写 \n。）
  confirmText: (record) => {
    const base = `确定删除「${record.title}」？此操作不可恢复。`
    return record?.file ? `${base}它的附件「${record.file.name}」会一起删掉。` : base
  }
})

/**
 * 库里已经用过的标签，编辑弹窗里当候选（不另存一份标签字典）。
 *
 * **必须定义在 formFields 之前**：下面那个数组字面量会立刻读它，
 * 落在后面就是一个 TDZ 的 ReferenceError —— 整页直接打不开，
 * 而报错信息（"Cannot access 'knownTags' before initialization"）看着像语法问题。
 */
const knownTags = computed(() => {
  const seen = new Set()
  for (const p of store.policy || []) for (const t of splitTags(p && p.tags)) seen.add(t)
  return [...seen].sort((a, b) => a.localeCompare(b, 'zh'))
})

const formFields = [
  // 标题与发布日期必填：列表按发布日期倒序，日期为空的记录会飘到末尾、
  // 显示成一张没头没尾的卡片；标题为空更没法辨认是哪一条。
  { key: 'title', label: '标题', type: 'input', placeholder: '政策标题', required: true },
  { key: 'category', label: '分类', type: 'select', options: categories },
  { key: 'status', label: '状态', type: 'select', options: POLICY_STATUSES, placeholder: '未标注' },
  { key: 'issuer', label: '发布单位', type: 'input', placeholder: '发布单位' },
  { key: 'docNo', label: '文号', type: 'input', placeholder: '文件编号' },
  { key: 'date', label: '发布日期', type: 'date', required: true },
  { key: 'effectiveDate', label: '生效日期', type: 'date', placeholder: '与发布日期不同时才填' },
  { key: 'tags', label: '标签', type: 'tags', options: knownTags },
  { key: 'sourceUrl', label: '来源链接', type: 'input', placeholder: '原文出处网址（可空）' },
  { key: 'summary', label: '摘要', type: 'textarea', rows: 2, placeholder: '政策摘要' },
  { key: 'content', label: '正文', type: 'textarea', rows: 4, placeholder: '手动摘录的正文（导入文件时会自动提取，这里不必再贴一遍）' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredRecords = computed(() => {
  let list = [...store.policy]
  if (filterCategory.value) list = list.filter(p => p.category === filterCategory.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function onImported() {
  refreshFiles()
}

async function openAttach(record) {
  try {
    await openPolicyFile({ storedName: record.file.storedName })
  } catch (err) {
    ElMessage.error('打开失败：' + readableIpcError(err))
    refreshFiles()
  }
}
</script>

<style scoped>
.policy-view { max-width: 1200px; margin: 0 auto; }
.header-actions { display: flex; align-items: center; gap: 8px; }
.policy-list { display: flex; flex-direction: column; gap: 8px; }
.policy-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.policy-item:hover { background: var(--card-2, #fafafa); }
.policy-item__info { flex: 1; min-width: 0; }
.policy-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.policy-item__meta { font-size: 12px; color: var(--text-3); margin-top: 4px; display: flex; gap: 12px; flex-wrap: wrap; }
.policy-item__tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
.policy-item__summary { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.policy-item__file { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 12px; color: var(--text-2); }
.policy-item__file-size { color: var(--text-3); }
.policy-item__file-missing { color: var(--el-color-warning, #e6a23c); }
.policy-item__note { font-size: 12px; color: var(--text-3); margin-top: 4px; line-height: 1.5; }
.policy-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.policy-item__actions { display: flex; gap: 4px; }
</style>
