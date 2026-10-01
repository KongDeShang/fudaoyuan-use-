<template>
  <el-dialog
    v-model="visible"
    width="560px"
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
          placeholder="搜索页面或学生（支持拼音，如 “xs”）…"
          clearable
          @input="resetIndex"
          @keydown.up.prevent="move(-1)"
          @keydown.down.prevent="move(1)"
          @keydown.enter.prevent="activate"
          @keydown.esc.prevent="close"
        />
      </div>

      <div class="cmd__body">
        <template v-if="query">
          <div v-if="pageResults.length" class="cmd__group">
            <div class="cmd__group-label">页面</div>
            <div
              v-for="(item, i) in pageResults"
              :key="item.path"
              class="cmd__item"
              :class="{ 'is-active': activeIndex === i }"
              @mousedown.prevent="goPage(item)"
            >
              <el-icon class="cmd__item-icon"><component :is="item.icon" /></el-icon>
              <span class="cmd__item-label">{{ item.label }}</span>
              <span class="cmd__item-hint">{{ item.group }}</span>
            </div>
          </div>

          <div v-if="studentResults.length" class="cmd__group">
            <div class="cmd__group-label">学生档案</div>
            <div
              v-for="(s, j) in studentResults"
              :key="s.id"
              class="cmd__item"
              :class="{ 'is-active': activeIndex === pageResults.length + j }"
              @mousedown.prevent="openStudent(s)"
            >
              <AvatarChip :name="s.name" size="small" :show-info="false" />
              <span class="cmd__item-label">{{ s.name }}</span>
              <span class="cmd__item-hint">{{ [s.studentNo, s.class].filter(Boolean).join(' · ') }}</span>
            </div>
          </div>

          <div v-if="!pageResults.length && !studentResults.length" class="cmd__empty">没有匹配结果</div>
        </template>
        <div v-else class="cmd__empty cmd__hint">按 ↑ ↓ 选择，回车打开；Esc 关闭</div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
/**
 * 全局命令面板（Ctrl+K）。
 *
 * 给 30 个页面的导航和学生检索一个统一入口 —— 侧边栏滚动找页很累，
 * 记不住拼音也能搜。菜单项来自 domains/registry 的同一份 getMenus，
 * 学生结果点击后通过 open-student 事件交给父级打开全息档案抽屉，
 * 这构成"任何栏目 → 该生档案"的闭环。
 */
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { getMenus } from '../domains/registry'
import { pinyinMatch } from '../utils/pinyin'
import AvatarChip from './input/AvatarChip.vue'

const emit = defineEmits(['open-student'])

const router = useRouter()
const store = useAppStore()

const visible = ref(false)
const query = ref('')
const activeIndex = ref(0)
const inputRef = ref(null)

/** 菜单 → 扁平页面列表（带分组名）。 */
const allPages = computed(() => {
  const out = []
  for (const group of getMenus()) {
    for (const item of group.items || []) {
      out.push({ ...item, group: group.name })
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

const totalCount = computed(() => pageResults.value.length + studentResults.value.length)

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
  if (activeIndex.value < pageResults.value.length) goPage(pageResults.value[activeIndex.value])
  else openStudent(studentResults.value[activeIndex.value - pageResults.value.length])
}
function goPage(item) {
  router.push(item.path)
  close()
}
function openStudent(s) {
  emit('open-student', s.id)
  close()
}
function close() { visible.value = false }

function onKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault()
    visible.value = !visible.value
  }
}
window.addEventListener('keydown', onKeydown)

defineExpose({ open: () => { visible.value = true } })
</script>

<style scoped>
.cmd__box { padding: 4px 0; }
.cmd__search { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
.cmd__search-icon { font-size: 16px; color: var(--text-3); }
.cmd__search :deep(.el-input__wrapper) { box-shadow: none !important; }
.cmd__body { margin-top: 8px; max-height: 420px; overflow-y: auto; }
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
.cmd__item-label { flex: 1; font-size: 14px; color: var(--text-1); }
.cmd__item-hint { font-size: 12px; color: var(--text-3); }
.cmd__empty { padding: 16px; text-align: center; font-size: 13px; color: var(--text-3); }
.cmd__hint { color: var(--text-mute); }
</style>
