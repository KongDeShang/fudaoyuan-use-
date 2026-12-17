/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="policy-view">
    <div class="page-header">
      <h2 class="page-title">政策智库</h2>
      <div v-if="canEdit" class="header-actions">
        <el-button type="primary" @click="importRef?.open()">
          <el-icon><UploadFilled /></el-icon> 导入文件
        </el-button>
        <el-button @click="openAdd">
          <el-icon><Plus /></el-icon> 手动新增
        </el-button>
      </div>
    </div>

    <!-- 分类卡片：既是统计也是筛选。
         份数/现行数都是**全库**的数，不随口中的关键词变 —— 否则搜一个词之后，
         卡片上写着「3 份」，看着像库里真的只有三份，而实际是匹配到三份。 -->
    <div v-if="store.policy.length" class="policy-cards">
      <div
        v-for="c in cards"
        :key="c.value"
        class="policy-card"
        :class="{ 'policy-card--on': ui.filterCategory === c.value }"
        role="button"
        tabindex="0"
        :aria-pressed="ui.filterCategory === c.value"
        :aria-label="`${c.label}：${c.total} 份，其中标为现行的 ${c.current} 份`"
        v-activate
        @click="toggleCategory(c.value)"
      >
        <div class="policy-card__name">{{ c.label }}</div>
        <div class="policy-card__count">{{ c.total }} 份</div>
        <div class="policy-card__current">现行 {{ c.current }}</div>
      </div>
    </div>

    <div v-if="store.policy.length" class="policy-tools">
      <el-input
        v-model="ui.term"
        class="policy-tools__input"
        placeholder="搜标题、文号、单位、标签、正文"
        aria-label="关键词检索"
        clearable
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-select v-model="ui.status" placeholder="状态" aria-label="状态" clearable size="default" style="width: 130px">
        <el-option v-for="s in POLICY_STATUSES" :key="s" :label="s" :value="s" />
        <el-option label="未标注" :value="STATUS_UNMARKED" />
      </el-select>
      <span class="policy-tools__count">
        {{ hasFilter ? `筛选出 ${counts.total} 条` : `共 ${counts.total} 条` }}
        <template v-if="counts.current">· 现行 {{ counts.current }}</template>
        <template v-if="counts.repealed">· 已废止 {{ counts.repealed }}</template>
        <!-- 「未标注」这一档必须露出来：7A 之前建的记录都是未标注的，
             不说的话，用户看到「共 20 条 · 现行 12」，剩下 8 条去哪了只能靠猜 -->
        <template v-if="counts.unmarked">· 未标注 {{ counts.unmarked }}</template>
      </span>
      <el-button v-if="hasFilter" link @click="clearFilters">清除筛选</el-button>
    </div>

    <el-card v-if="groups.length" shadow="hover">
      <div class="policy-list">
        <div v-for="g in groups" :key="g.key" class="policy-group">
          <div class="policy-item">
            <div class="policy-item__info">
              <!-- 标题就是详情入口。整行可点看着更省事，但行里有「编辑」「删除」
                   两个按钮，把整行做成按钮会变成按钮套按钮 —— 键盘和读屏都读不清。
                   所以只把标题本身做成可达的入口。 -->
              <div class="policy-item__title">
                <span
                  class="policy-item__open"
                  role="button"
                  tabindex="0"
                  :aria-label="`查看详情：${g.primary.title}`"
                  v-activate
                  @click="openDetail(g.primary)"
                >{{ g.primary.title }}</span>
              </div>
              <div class="policy-item__meta">
                <span v-if="g.primary.category">{{ g.primary.category }}</span>
                <span v-if="g.primary.issuer">{{ g.primary.issuer }}</span>
                <span v-if="g.primary.docNo">{{ g.primary.docNo }}</span>
                <span v-if="g.primary.effectiveDate">生效 {{ g.primary.effectiveDate }}</span>
              </div>
              <!-- 状态只在**用户标过**的时候出现。旧记录没有这个字段，
                   给它补一个「现行」等于替用户下了一个他没下过的判断。 -->
              <div v-if="g.primary.status || tagListOf(g.primary).length" class="policy-item__tags">
                <el-tag v-if="g.primary.status" size="small" :type="g.primary.status === '已废止' ? 'info' : 'success'">
                  {{ g.primary.status }}
                </el-tag>
                <el-tag v-for="t in tagListOf(g.primary)" :key="t" size="small" effect="plain">{{ t }}</el-tag>
              </div>
              <div v-if="g.primary.summary" class="policy-item__summary">{{ g.primary.summary }}</div>

              <!-- 附件：能打开就打开它；文件不在了要**说出来**，因为备份是纯 JSON、
                   附件不在备份包里，换台电脑或恢复备份之后就会是这个样子。 -->
              <div v-if="g.primary.file" class="policy-item__file">
                <template v-if="filePresent(g.primary.file)">
                  <el-icon><Paperclip /></el-icon>
                  <el-button link size="small" @click="openAttach(g.primary)">{{ g.primary.file.name }}</el-button>
                  <span class="policy-item__file-size">{{ sizeText(g.primary.file.size) }}</span>
                </template>
                <template v-else>
                  <el-icon><WarningFilled /></el-icon>
                  <span class="policy-item__file-missing">
                    附件「{{ g.primary.file.name }}」不在这台电脑上（附件不随备份导出）
                  </span>
                </template>
              </div>

              <!-- 有文件却没正文：说清楚为什么搜不到它，别让用户以为软件坏了 -->
              <div v-if="g.primary.file && !hasSearchableText(g.primary)" class="policy-item__note">
                {{ g.primary.parsed?.note || '还没有提取到正文，政策问答引用不到这一条' }}
              </div>

              <!-- 同标题多版本。**折叠不等于没有**：这一行必须把「还有别的版本」
                   说出来，包括"没标过现行"这种状态 —— 静默折叠掉废止版本，
                   用户会以为库里只有这一份。 -->
              <div v-if="g.versions.length > 1" class="policy-item__versions">
                <el-tag size="small" effect="plain">{{ versionSummary(g) }}</el-tag>
                <el-button link size="small" @click="toggleGroup(g.key)">
                  {{ isOpen(g.key) ? '收起历史版本' : `展开另外 ${g.versions.length - 1} 个版本` }}
                </el-button>
                <span v-if="versionWarning(g)" class="policy-item__warn">{{ versionWarning(g) }}</span>
              </div>
            </div>
            <div class="policy-item__date">{{ g.primary.date }}</div>
            <div class="policy-item__actions">
              <el-button link size="small" @click="openDetail(g.primary)">详情</el-button>
              <template v-if="canEdit">
                <el-button link size="small" @click="openEdit(g.primary)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDelete(g.primary)">删除</el-button>
              </template>
            </div>
          </div>

          <div v-if="g.versions.length > 1 && isOpen(g.key)" class="policy-versions">
            <div v-for="v in othersOf(g)" :key="v.id" class="policy-version">
              <span class="policy-version__date">{{ v.date || '未填日期' }}</span>
              <el-tag v-if="v.status" size="small" :type="v.status === '已废止' ? 'info' : 'success'">{{ v.status }}</el-tag>
              <span v-else class="policy-version__unmarked">未标注</span>
              <span class="policy-version__docno">{{ v.docNo || '无文号' }}</span>
              <el-button link size="small" @click="openDetail(v)">详情</el-button>
              <template v-if="canEdit">
                <el-button link size="small" @click="openEdit(v)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDelete(v)">删除</el-button>
              </template>
            </div>
          </div>
        </div>
      </div>
    </el-card>

    <!-- 两种"空"必须分开：库里一条都没有，和筛完之后一条都不剩。
         都显示「暂无政策文件」的话，用户会以为自己的文件没了。 -->
    <el-card v-if="!store.policy.length || !groups.length" shadow="hover">
      <EmptyState
        v-if="!store.policy.length"
        icon="Document"
        title="暂无政策文件"
        :description="canEdit ? '把政策文件拖进来，自动提取正文并存进本机' : '当前为浏览模式，暂无公开的政策文件'"
      >
        <template v-if="canEdit" #action><el-button type="primary" @click="importRef?.open()">导入政策文件</el-button></template>
      </EmptyState>
      <EmptyState
        v-else
        icon="Search"
        title="没有匹配的政策"
        :description="`库里共 ${store.policy.length} 条，当前条件（${filterDesc}）一条都没对上`"
      >
        <template #action><el-button @click="clearFilters">清除筛选</el-button></template>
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
    <PolicyDetailDrawer
      v-model="detailOpen"
      :record="detailRecord"
      :file-present="detailFilePresent"
      :focus-page="detailFocus.page"
      :focus-clause="detailFocus.clause"
      :readonly="!canEdit"
      @replaced="refreshFiles"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { useViewState } from '../utils/useViewState'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import PolicyImportDialog from '../components/policy/PolicyImportDialog.vue'
import PolicyDetailDrawer from '../components/policy/PolicyDetailDrawer.vue'
import { readableIpcError } from '../utils/ipcError'
import { openPolicyFile, deletePolicyFile, listPolicyFiles } from '../utils/ebridge'
import { canWriteRecords } from '../features/accessControl'
import {
  POLICY_CATEGORIES, POLICY_STATUSES, DEFAULT_POLICY_STATUS,
  CATEGORY_ANY, STATUS_UNMARKED,
  splitTags, hasSearchableText, sizeText,
  categoryStats, statusCounts, matchCategory, matchStatus,
  searchRecords, groupByTitle, versionSummary, versionWarning
} from '../utils/policy'

const store = useAppStore()
// 普通学生浏览身份只读：除综测本人材料外不显示任何新增/导入/编辑/删除入口
const canEdit = computed(() => canWriteRecords({ collection: 'policy' }))
const importRef = ref(null)

const categories = POLICY_CATEGORIES

/**
 * 筛选与展开状态放在页面之外（useViewState）—— 本页不在 keep-alive 名单里，
 * 用局部 ref 的话，去别的页看一眼回来，搜索词、选中分类、展开的版本全丢。
 * 检索/版本归组的逻辑本身在 utils/policy.js，这里只管渲染。
 */
const ui = useViewState('policy', {
  filterCategory: CATEGORY_ANY,
  term: '',
  status: '',
  expanded: []
})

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

/**
 * 详情抽屉。
 *
 * `detailRecord` 存的是库里那条记录**本身**（不是副本）—— 抽屉里的「替换文件」
 * 「现在提取」都是就地改记录 + markDirty，与列表里的编辑走的是同一条路；
 * 存副本的话，改完要么丢了、要么要在两处之间同步。
 */
const detailOpen = ref(false)
const detailRecord = ref(null)
/** AI 的出处说引自第几页/第几条（7D）。普通打开时是空的。 */
const detailFocus = ref({ page: null, clause: '' })
const detailFilePresent = computed(() =>
  detailRecord.value ? filePresent(detailRecord.value.file) : false)

function openDetail(record, opts = {}) {
  detailRecord.value = record || null
  const n = Number(opts.page)
  detailFocus.value = {
    page: Number.isFinite(n) && n > 0 ? n : null,
    clause: typeof opts.clause === 'string' ? opts.clause : ''
  }
  detailOpen.value = !!record
}

const route = useRoute()
const router = useRouter()

/**
 * AI 答案里的出处点进来（批次七 · 7D）：`?policy=<id>&policyPage=<n>&policyClause=<第×条>`。
 *
 * 走的是本仓库已有的那条路子（Students.vue 的 `?profile=` / `?class=`）：目标页在
 * `watch(..., { immediate: true })` 里消费 query，**消费完立刻 replace 清掉**。
 * 不清的话会出两种怪事：从抽屉里点开原文、切页再切回来又弹一次；按浏览器后退
 * 会一直弹。query 里留着它，等于把"打开这一条"这件事记成了一条历史。
 *
 * 记录找不到（AI 答完之后被删了）时**要说出来**：静默什么都不发生，用户只会
 * 以为那个链接坏了 —— 而它确实就是坏了，只是原因需要说清楚。
 */
watch(() => route.query.policy, (id) => {
  if (!id) return
  const record = (store.policy || []).find(r => String(r.id) === String(id))
  if (record) {
    openDetail(record, { page: route.query.policyPage, clause: route.query.policyClause })
  } else {
    ElMessage.warning('这条出处指向的政策记录已经不在库里了（可能已被删除）')
  }
  router.replace({
    query: {
      ...route.query,
      policy: undefined, policyPage: undefined, policyClause: undefined
    }
  })
}, { immediate: true })

/**
 * 模块页顶部的「政策依据」点进来（批次七 · 7E）：`?category=<分类>`。
 *
 * 落成这一页的分类筛选 —— 分类卡片会亮起来、列表按标题归组，同一份文件的多个版本
 * 里标着「现行」的那一条就是主行，这就是计划里说的「高亮现行版」。
 *
 * **分类不做校验**：记录里的分类是自由文本（7A 之前建的记录可能是任意写法），
 * 一个手改过的分类值照样应该能筛。真筛不出东西时，这一页本来就会说实话
 * （「库里共 N 条，当前条件（分类：X）一条都没对上」＋清除筛选），
 * 而模块页那边的入口只在这一类下真有文件时才出现（见 utils/policyRefs.js）。
 *
 * 同样消费即清：留着的话，用户之后从侧边栏再进政策库，会被这条旧 query 又按
 * 同一个分类筛一遍 —— 而这一次不是他点的。
 */
watch(() => route.query.category, (c) => {
  if (!c) return
  ui.filterCategory = String(c)
  router.replace({ query: { ...route.query, category: undefined } })
}, { immediate: true })

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'policy',
  idPrefix: 'pol',
  subject: '政策文件',
  describe: (r) => r.title,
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
  //
  // 「不可恢复」这句现在要拆成两半说：**记录**能从操作日志里撤回来
  // （删除时留了快照），但**附件文件**是真的没了 —— 把它混在一句
  // "此操作不可恢复"里，用户会以为记录也找不回来，反而不敢删。
  confirmText: (record) => {
    const base = `确定删除「${record.title}」？记录可从「操作日志」撤销。`
    return record?.file
      ? `${base}它的附件「${record.file.name}」会连文件一起删掉，附件删了就找不回来了。`
      : base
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
  // options 要传**数组**，不是那个 computed 本身。写成 knownTags 的话，
  // resolveOptions 拿到的是个 ComputedRef 对象，v-for 会去枚举它的内部字段
  // （Vue 3.5 的 ref 上有 dep/subs），Element Plus 拿去做键时抛
  // 「Converting circular structure to JSON」，紧接着弹崩溃提示 ——
  // 打开「手动新增」就中，而且报错离现场很远，看着像 Element Plus 的毛病。
  // 这里用函数形式而不是 knownTags.value：formFields 是个普通数组，只在
  // setup 里求值一次，写 .value 会永远停在"库里还没有标签"的那一份空列表上。
  { key: 'tags', label: '标签', type: 'tags', options: () => knownTags.value },
  { key: 'sourceUrl', label: '来源链接', type: 'input', placeholder: '原文出处网址（可空）' },
  { key: 'summary', label: '摘要', type: 'textarea', rows: 2, placeholder: '政策摘要' },
  { key: 'content', label: '正文', type: 'textarea', rows: 4, placeholder: '手动摘录的正文（导入文件时会自动提取，这里不必再贴一遍）' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

/** 分类卡片。「全部」用 CATEGORY_ANY 而不是空串，见 utils/policy.js 的说明。 */
const cards = computed(() => {
  const all = store.policy || []
  const s = statusCounts(all)
  return [
    { value: CATEGORY_ANY, label: '全部', total: s.total, current: s.current },
    ...categoryStats(all)
  ]
})

/** 先按关键词搜（含正文），再按分类、状态筛。三步的口径都在 utils/policy.js。 */
const filtered = computed(() => {
  const all = store.policy || []
  return searchRecords(all, ui.term)
    .filter(r => matchCategory(r, ui.filterCategory) && matchStatus(r, ui.status))
})

const counts = computed(() => statusCounts(filtered.value))
const groups = computed(() => groupByTitle(filtered.value))

const hasFilter = computed(() =>
  ui.filterCategory !== CATEGORY_ANY || !!String(ui.term || '').trim() || !!ui.status)

/** 空结果时告诉用户"是被什么条件筛掉的"，别只说"没有" */
const filterDesc = computed(() => {
  const parts = []
  if (String(ui.term || '').trim()) parts.push(`关键词「${String(ui.term).trim()}」`)
  if (ui.filterCategory !== CATEGORY_ANY) {
    const c = cards.value.find(x => x.value === ui.filterCategory)
    // 找不到对应卡片时（例如状态是上一次会话留下的），也要说得出人话
    parts.push(`分类「${c ? c.label : ui.filterCategory}」`)
  }
  if (ui.status) parts.push(`状态「${ui.status === STATUS_UNMARKED ? '未标注' : ui.status}」`)
  return parts.join(' + ') || '无'
})

function clearFilters() {
  ui.term = ''
  ui.status = ''
  ui.filterCategory = CATEGORY_ANY
}

/** 再点一次已选中的卡片 = 取消该分类（不然只剩下拉菜单能清） */
function toggleCategory(value) {
  ui.filterCategory = ui.filterCategory === value ? CATEGORY_ANY : value
}

const isOpen = (key) => ui.expanded.includes(key)
function toggleGroup(key) {
  const i = ui.expanded.indexOf(key)
  if (i >= 0) ui.expanded.splice(i, 1)
  else ui.expanded.push(key)
}

/** 展开区里显示的是**除了主行以外**的版本，否则同一条会在屏幕上出现两次 */
const othersOf = (g) => g.versions.filter(v => v !== g.primary)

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
.policy-view { max-width: var(--content-max-wide); margin: 0 auto; }
.header-actions { display: flex; align-items: center; gap: 8px; }

/* 分类卡片 */
.policy-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.policy-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-2);
  border-radius: 14px;
  padding: 14px 16px;
  cursor: pointer;
  transition: box-shadow var(--dur-fast), border-color var(--dur-fast);
}
.policy-card:hover {
  box-shadow: 0 2px 10px rgba(0, 0, 0, .06);
  border-color: var(--accent);
}
/* 键盘走到这里时要和鼠标悬停一样看得出来（卡片是 div，靠 tabindex 进 tab 序列） */
.policy-card:focus-visible {
  outline: 2px solid var(--el-color-primary, #409eff);
  outline-offset: 2px;
}
.policy-card--on { border-color: var(--accent); background: var(--card-2, #fafafa); }
.policy-card__name { font-size: 14px; font-weight: 600; color: var(--text-1); }
.policy-card__count { font-size: 20px; font-weight: 700; color: var(--text-1); margin-top: 6px; }
.policy-card__current { font-size: 12px; color: var(--text-3); margin-top: 2px; }

/* 检索条 */
.policy-tools { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.policy-tools__input { max-width: 360px; }
.policy-tools__count { font-size: 12px; color: var(--text-3); }

/* 记录列表 */
.policy-list { display: flex; flex-direction: column; gap: 8px; }
.policy-group { border-radius: var(--r-sm, 8px); }
.policy-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.policy-item:hover { background: var(--card-2, #fafafa); }
.policy-item__info { flex: 1; min-width: 0; }
.policy-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
/* 标题是详情入口：鼠标悬停要看得出可点，键盘走到要有框 */
.policy-item__open { cursor: pointer; border-radius: 4px; }
.policy-item__open:hover { color: var(--accent); text-decoration: underline; }
.policy-item__open:focus-visible { outline: 2px solid var(--el-color-primary, #409eff); outline-offset: 2px; }
.policy-item__meta { font-size: 12px; color: var(--text-3); margin-top: 4px; display: flex; gap: 12px; flex-wrap: wrap; }
.policy-item__tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
.policy-item__summary { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.policy-item__file { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 12px; color: var(--text-2); }
.policy-item__file-size { color: var(--text-3); }
.policy-item__file-missing { color: var(--el-color-warning, #e6a23c); }
.policy-item__note { font-size: 12px; color: var(--text-3); margin-top: 4px; line-height: 1.5; }
.policy-item__versions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.policy-item__warn { font-size: 12px; color: var(--el-color-warning, #e6a23c); }
.policy-item__date { font-size: 13px; color: var(--text-mute); min-width: 90px; }
.policy-item__actions { display: flex; gap: 4px; }

/* 历史版本 */
.policy-versions {
  margin: 0 12px 8px 12px;
  padding: 8px 12px;
  border-left: 2px solid var(--line-2);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.policy-version { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--text-2); }
.policy-version__date { min-width: 90px; color: var(--text-3); }
.policy-version__unmarked { color: var(--text-3); }
.policy-version__docno { flex: 1; min-width: 0; color: var(--text-3); }
</style>
