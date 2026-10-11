/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    width="580px"
    :show-close="false"
    class="command-palette"
    :modal="true"
    append-to-body
  >
    <div class="cmd__box">
      <div class="cmd__search">
        <el-icon class="cmd__search-icon"><Search /></el-icon>
        <el-input
          ref="inputRef"
          v-model="query"
          placeholder="搜索页面 / 学生 / 谈话 / 任务 / 科目 / 政策，或输入操作命令…"
          clearable
          @input="resetIndex"
          @keydown="onInputKeydown"
        />
      </div>

      <div class="cmd__body">
        <template v-if="!query">
          <div class="cmd__group">
            <div class="cmd__group-label">常用操作</div>
            <div
              v-for="(item, i) in commandItems"
              :key="item.label"
              class="cmd__item"
              :class="{ 'is-active': activeIndex === i }"
              @mousedown.prevent="runCommand(item)"
            >
              <el-icon class="cmd__item-icon"><component :is="item.icon" /></el-icon>
              <span class="cmd__item-label">{{ item.label }}</span>
              <span class="cmd__item-hint">{{ item.hint }}</span>
            </div>
          </div>
          <div class="cmd__empty cmd__hint">输入关键词搜索，或选一条操作；↑ ↓ 选择，回车执行，Esc 关闭</div>
        </template>

        <template v-else>
          <template v-if="groups.length">
            <div v-for="g in groups" :key="g.label" class="cmd__group">
              <div class="cmd__group-label">{{ g.label }}</div>
              <div
                v-for="(item, j) in g.items"
                :key="g.label + j"
                class="cmd__item"
                :class="{ 'is-active': activeIndex === item._idx }"
                @mousedown.prevent="runItem(item)"
              >
                <el-icon class="cmd__item-icon"><component :is="item.icon" /></el-icon>
                <span class="cmd__item-label">{{ item.label }}</span>
                <span class="cmd__item-hint">{{ item.hint }}</span>
              </div>
            </div>
          </template>

          <div v-if="!groups.length" class="cmd__empty">没有匹配结果</div>
        </template>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
/**
 * 全局命令面板（Ctrl+K）—— P3 升级：操作命令 + 全局内容搜索。
 *
 * 原来只搜页面和学生；现在还能：
 *   · 操作命令（新建任务 / 记谈话 / 生成示例数据 / 清除示例数据 / 导出备份 / 打开 AI）
 *   · 内容搜索（谈话记录内容、任务标题、成绩科目、政策文件标题）
 * 零输入状态直接给出常用操作；输入后按「操作 → 页面 → 学生 → 内容」分组展示，
 * activeIndex 跨组移动，回车执行。
 */
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { getMenus } from '../domains/registry'
import { visibleByTier } from '../features/useFeature'
import { pinyinMatch } from '../utils/pinyin'
import { generateDemoData, clearDemoData } from '../utils/demo'
import { exportBackupFlow } from '../utils/backupFlow'
import { ElMessageBox, ElMessage } from 'element-plus'

const emit = defineEmits(['open-student', 'help'])

const router = useRouter()
const store = useAppStore()

const visible = ref(false)
const query = ref('')
const activeIndex = ref(0)
const inputRef = ref(null)

// ===== 操作命令（零输入也可用） =====
const commandItems = [
  { label: '新建任务', hint: '打开工作任务', icon: 'Plus', action: () => router.push('/tasks') },
  { label: '记一次谈话', hint: '打开谈心谈话', icon: 'ChatDotRound', action: () => router.push('/talks') },
  { label: '生成示例数据', hint: '240 名学生 · 8 个班', icon: 'MagicStick', action: genDemo },
  { label: '清除示例数据', hint: '清空并恢复初始', icon: 'Delete', action: clearDemo },
  { label: '导出备份', hint: '全部数据到本地文件', icon: 'Download', action: doExport },
  { label: '打开 AI 助手', hint: '智能问答 / 查询 / 写入', icon: 'ChatLineSquare', action: () => router.push('/ai') },
  { label: '快捷键帮助', hint: '全局快捷键一览', icon: 'HelpFilled', action: () => emit('help') }
]

async function genDemo() {
  try {
    await ElMessageBox.confirm(
      '将清空现有数据并生成 240 名学生、8 个班级的演示数据，确定继续吗？',
      '生成示例数据',
      { type: 'warning', confirmButtonText: '确定生成', cancelButtonText: '取消' }
    )
    const result = generateDemoData(store, { studentCount: 240 })
    const v = result.validation || {}
    const stats = v.stats || {}
    ElMessage.success(`已生成 ${result.students} 名学生（8 个班级）、${result.scores} 条成绩`)
    if (v.problems && v.problems.length) {
      ElMessage.warning(`自检发现 ${v.problems.length} 处异常，详见控制台`)
    } else {
      ElMessage.success(`宿舍满员率 ${stats.dormFullRate ?? '-'}% · 混宿 ${stats.mixedDorms ?? 0} 间`)
    }
    close()
  } catch (_) {}
}

/**
 * 清除示例数据 —— **只删示例数据**。
 *
 * 这里原先与 Home.vue 是同一份错误实现：`store.destroyStorage({ clearAll: true })`。
 * 一个叫"清除示例数据"的命令把**整个库**清空，而确认框写的是"删除全部示例数据"。
 * Home.vue 当时改成了按 `source:'demo'` 标记逐条删，命令面板这条**漏改了** ——
 * 同名的功能有两个入口、只修了一个，是这个项目反复出现的那类缺陷。
 *
 * 另外 `clearAll: true` 会执行 `localStorage.clear()`，而**试用记录
 * （edu-workbench:trial）就存在 localStorage 里** —— 所以旧实现顺带把试用期
 * 也重置了。改用 clearDemoData 后这个副作用一并消失（试用记录属于授权状态，
 * 不该被"清示例数据"碰到）。
 *
 * 标记由 generateDemoData 打，见 utils/demo.js 的 clearDemoData。
 */
async function clearDemo() {
  try {
    await ElMessageBox.confirm(
      '将删除所有标记为「示例」的记录（学生档案及其关联记录），你自己录入的数据不会受影响。确定继续吗？',
      '清除示例数据',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
    close()
    const { total } = clearDemoData(store)
    if (!total) {
      ElMessage.info('没有找到示例数据（可能已经清理过了）')
      return
    }
    ElMessage.success(`已清除 ${total} 条示例记录`)
  } catch (_) {}
}

async function doExport() {
  close()
  await exportBackupFlow(store)
}

// ===== 页面 =====
const allPages = computed(() => {
  const out = []
  for (const group of getMenus({ allow: visibleByTier })) {
    for (const item of group.items || []) {
      out.push({ ...item, group: group.name })
    }
  }
  return out
})

// ===== 内容搜索（谈话 / 任务 / 科目 / 政策） =====
const contentResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  const out = []
  for (const t of store.talks || []) {
    const hay = [t.topic, t.content, t.assessment].filter(Boolean).join(' ')
    if (hay.toLowerCase().includes(q)) {
      out.push({ type: 'content', group: '谈话记录', label: t.topic || '谈话记录', hint: (hay || '').slice(0, 26), to: '/talks' })
      if (out.length >= 12) return out
    }
  }
  for (const t of store.tasks || []) {
    if ((t.title || '').toLowerCase().includes(q)) {
      out.push({ type: 'content', group: '任务标题', label: t.title, hint: '工作任务', to: '/tasks' })
      if (out.length >= 12) return out
    }
  }
  for (const s of store.scores || []) {
    if ((s.subject || '').toLowerCase().includes(q)) {
      out.push({ type: 'content', group: '成绩科目', label: s.subject, hint: s.studentName || '成绩', to: '/scores' })
      if (out.length >= 12) return out
    }
  }
  for (const p of store.policy || []) {
    if ((p.title || '').toLowerCase().includes(q)) {
      out.push({ type: 'content', group: '政策文件', label: p.title, hint: '政策智库', to: '/policy' })
      if (out.length >= 12) return out
    }
  }
  return out
})

const pageResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  return allPages.value.filter(item =>
    item.label.toLowerCase().includes(q) ||
    pinyinMatch(q, item.label)
  )
})

const studentResults = computed(() => {
  const q = query.value.trim()
  if (!q) return []
  return (store.students || []).filter(s =>
    (s.name || '').includes(q) ||
    (s.studentNo || '').toLowerCase().includes(q.toLowerCase()) ||
    pinyinMatch(q, s.name || '')
  ).slice(0, 12)
})

const commandResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  return commandItems.filter(item =>
    item.label.toLowerCase().includes(q) ||
    item.hint.toLowerCase().includes(q) ||
    pinyinMatch(q, item.label)
  )
})

// 统一结果流：按「操作 → 页面 → 学生 → 内容」分组，activeIndex 全局
const flatResults = computed(() => [
  ...commandResults.value.map(x => ({ ...x, _idx: -1 })),
  ...pageResults.value.map(x => ({ ...x, _idx: -1, type: 'page', icon: x.icon || 'Grid' })),
  ...studentResults.value.map(x => ({ ...x, _idx: -1, type: 'student', icon: 'User' })),
  ...contentResults.value.map(x => ({ ...x, _idx: -1 }))
])
// 键盘导航的目标集合：空查询时模板渲染的是 commandItems（见 v-if="!query"），
// 键盘也必须走这一份 —— 否则 totalCount 恒为 0，move/activate 双双提前返回，
// 「第一项高亮着却按不动」。
const selectable = computed(() =>
  query.value.trim() ? flatResults.value : commandItems.value
)
const totalCount = computed(() => selectable.value.length)

const groups = computed(() => {
  const out = []
  let idx = 0
  const push = (label, items) => {
    if (!items.length) return
    const list = items.map(it => ({ ...it, _idx: idx++ }))
    out.push({ label, items: list })
  }
  if (commandResults.value.length) push('操作命令', commandResults.value)
  if (pageResults.value.length) push('页面', pageResults.value)
  if (studentResults.value.length) {
    push('学生档案', studentResults.value.map(s => ({
      type: 'student', id: s.id, label: s.name || '未命名',
      hint: [s.studentNo, s.class].filter(Boolean).join(' · ') || s.id,
      icon: 'User'
    })))
  }
  if (contentResults.value.length) push('内容', contentResults.value)
  return out
})

watch(visible, (v) => {
  if (v) { query.value = ''; activeIndex.value = 0; nextTick(() => inputRef.value?.focus()) }
})

function resetIndex() { activeIndex.value = 0 }
function move(dir) {
  if (!totalCount.value) return
  activeIndex.value = (activeIndex.value + dir + totalCount.value) % totalCount.value
}
function activate() {
  if (!totalCount.value) return
  runItem(selectable.value[activeIndex.value])
}
/** 输入框按键：中文输入法组合中的回车/方向键交给输入法，不当作面板操作 */
function onInputKeydown(e) {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
  else if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
  else if (e.key === 'Enter') { e.preventDefault(); activate() }
  else if (e.key === 'Escape') { e.preventDefault(); close() }
}
function runItem(item) {
  if (item.type === 'student') {
    emit('open-student', item.id)
    close()
    return
  }
  if (item.type === 'content') {
    router.push(item.to)
    close()
    return
  }
  if (item.action) { runCommand(item); return }
  router.push(item.path || item.to)
  close()
}
function runCommand(item) {
  if (item.action) { item.action(); return }
  router.push(item.path || item.to)
  close()
}
function close() { visible.value = false }

function onKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault()
    visible.value = !visible.value
  }
}

// 挂 window 的监听必须在卸载时摘掉。现在这个组件在 App.vue 里只挂一次、
// 整程都在，所以现实后果只是开发期热更新（HMR 换组件实例不换 window）留下
// 一个指向旧实例的闭包 —— 每热更一次，Ctrl+K 的响应就多切一次 `visible`，
// 表现是"快捷键时灵时不灵"。留着是为了别把这条当模板抄到别处去，
// 那种地方（按路由挂载的页面）叠起来是真事故。
onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

defineExpose({ open: () => { visible.value = true } })
</script>

<style scoped>
.cmd__box { padding: 4px 0; }
.cmd__search { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
.cmd__search-icon { font-size: 16px; color: var(--text-3); }
.cmd__search :deep(.el-input__wrapper) { box-shadow: none !important; }
.cmd__body { margin-top: 8px; max-height: 430px; overflow-y: auto; }
.cmd__group { margin-bottom: 8px; }
.cmd__group-label {
  font-size: 12px; color: var(--text-3);
  padding: 4px 8px;
}
.cmd__item {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border-radius: 8px;
  cursor: pointer;
}
.cmd__item.is-active { background: var(--accent-soft, rgba(107,138,255,0.12)); }
.cmd__item-icon { color: var(--text-3); font-size: 16px; }
.cmd__item-label { flex: 1; font-size: 14px; color: var(--text-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cmd__item-hint { font-size: 12px; color: var(--text-3); max-width: 220px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cmd__empty { padding: 16px; text-align: center; font-size: 13px; color: var(--text-3); }
.cmd__hint { color: var(--text-mute); }
</style>
