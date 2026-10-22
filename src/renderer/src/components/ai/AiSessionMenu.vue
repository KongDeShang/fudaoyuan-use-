/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!--
    「会话」菜单：新建 / 切换 / 搜索 / 删除。

    ── 为什么是一个弹出层，而不是左侧一栏 ─────────────────────────
    这个会话有**两个**界面（整页的 `/ai`，和右下角 440px 的抽屉）。左侧一栏在
    整页里好看，塞进抽屉就只剩 200px 给正文；而两套布局意味着两处都要单独调。
    弹出层只有一个实现，两边挂同一个按钮，宽度由自己定（不受容器宽窄影响）。

    ── 一个容易被当成"没做"的点 ──────────────────────────────────
    这里是**当前会话**的名字与条数，不是"全部会话合并后的总条数"。列表里每一行
    的条数只算它自己 —— 用户看到「3 条」点进去就该是 3 条。
  -->
  <el-popover
    :width="width"
    :placement="placement"
    trigger="click"
    popper-class="ai-sessions__pop"
  >
    <template #reference>
      <el-button size="small" plain :disabled="busy" :title="activeTitle">
        <el-icon><ChatLineSquare /></el-icon> 会话
        <span v-if="sessionList.length" class="ai-sessions__badge">{{ sessionList.length }}</span>
      </el-button>
    </template>

    <div class="ai-sessions">
      <div class="ai-sessions__head">
        <el-input
          v-model="keyword"
          size="small"
          placeholder="搜索会话内容…"
          clearable
          aria-label="搜索会话"
        />
        <!-- 新建在提问进行中禁用：切走再切回来会把正在打字的那一条丢掉（见 newSession） -->
        <el-button size="small" type="primary" :disabled="busy" @click="onNew">
          <el-icon><Plus /></el-icon> 新建
        </el-button>
      </div>

      <div v-if="!list.length" class="ai-sessions__empty">
        {{ keyword.trim() ? '没有匹配的会话' : '还没有对话记录' }}
      </div>

      <ul v-else class="ai-sessions__list">
        <li
          v-for="s in list"
          :key="s.id"
          class="ai-sessions__item"
          :class="{ 'is-active': s.id === activeSessionId }"
        >
          <button type="button" class="ai-sessions__pick" @click="onOpen(s.id)">
            <span class="ai-sessions__title">{{ s.title }}</span>
            <span class="ai-sessions__meta">
              {{ rel(s.updatedAt) }} · {{ s.count }} 条
              <!-- 「丢过字」必须说出来。不说的话用户只会觉得"我明明问过这句"，
                   而这是唯一能解释"为什么翻不到那句话"的地方。 -->
              <span v-if="s.truncated" class="ai-sessions__warn"> · 更早的已丢弃</span>
            </span>
          </button>
          <el-button
            class="ai-sessions__rename"
            link
            size="small"
            :disabled="busy"
            :aria-label="`重命名会话：${s.title}`"
            @click.stop="onRename(s)"
          >
            <el-icon><EditPen /></el-icon>
          </el-button>
          <el-button
            class="ai-sessions__del"
            link
            size="small"
            :disabled="busy"
            :aria-label="`删除会话：${s.title}`"
            @click.stop="onDelete(s)"
          >
            <el-icon><Delete /></el-icon>
          </el-button>
        </li>
      </ul>

      <!-- 上限也是**写在界面上**的（不静默）：到 20 个之后再新建，最早那个会被丢掉，
           而用户不会收到任何提示 —— 那正是"我明明存过"的来源 -->
      <div v-if="sessionList.length >= MAX_SESSIONS" class="ai-sessions__cap">
        最多保留 {{ MAX_SESSIONS }} 个会话，超出后最久没用的会被丢弃。
      </div>

      <div class="ai-sessions__memory">
        <div class="ai-sessions__memory-text">
          <span class="ai-sessions__memory-title">AI 记忆</span>
          <span class="ai-sessions__memory-desc">{{ memorySummary }}</span>
        </div>
        <el-button size="small" plain :disabled="!memoryCount" @click="onClearMemory">
          清空全部记忆
        </el-button>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
/**
 * 会话列表。挂给**两个界面共用**（`views/Ai.vue` 的页头、`AiDock.vue` 的抽屉头），
 * 所以它自己不持任何状态 —— 状态全在 utils/ai/chatSession.js 里那一份。
 */
import { ref, computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import {
  activeSessionId, activeTitle, sessionList, searchSessions, busy,
  newSession, openSession, deleteSession, renameSession
} from '../../utils/ai/chatSession'
import { MAX_SESSIONS } from '../../utils/ai/conversation'
import { readMemory, writeMemory, clearMemory } from '../../utils/ai/memory'
import { relativeTime } from '../../utils/dates'

/**
 * ── 浮层往哪边展开，是个容器问题 ────────────────────────────────
 * 整页（900px）里这个按钮在最右边，浮层**右对齐**挂上去、往左展开，正好落在页内。
 * 440px 的抽屉里不能这么挂：按钮的右边缘减去 320（浮层宽）已经越过抽屉左边界 ——
 * 抽屉里那排工具不止它一个（导出/清空/模型徽标都在它右边），它会随着
 * "导出/清空 有没有显示"左右移动，于是浮层有时伸出抽屉、有时不伸。
 * 表现是"浮层跨在抽屉边缘上"，量 rect 才看得出来（截图里只是"稍微偏左"）。
 * 所以抽屉里把按钮挪到标题旁边，浮层改成**左对齐**、往右展开 —— 440px 装得下 280。
 */
const props = defineProps({
  /** 窄容器（抽屉）：更小的宽度，并按 placement 往右展开 */
  compact: { type: Boolean, default: false },
  /** 浮层相对按钮的展开方向。窄容器传 'bottom-start' */
  placement: { type: String, default: 'bottom-end' }
})

const width = computed(() => (props.compact ? 280 : 320))

const keyword = ref('')
const store = useAppStore()

/** 有搜索词就走搜索，否则用现成的列表（同一份数据，不另存一份状态） */
const list = computed(() => (keyword.value.trim() ? searchSessions(keyword.value) : sessionList.value))
const aiMemory = computed(() => readMemory(store.settings))
const memoryCount = computed(() => aiMemory.value.items.length)
const memorySummary = computed(() => (
  memoryCount.value
    ? `已记住 ${memoryCount.value} 条常用线索`
    : '还没有记住内容'
))

const rel = (t) => relativeTime(t)

function onNew() {
  newSession()
  keyword.value = ''
  ElMessage.success('已新建会话')
}

function onOpen(id) {
  openSession(id)
  keyword.value = ''
}

function writeMemoryBack(next) {
  store.settings = writeMemory(store.settings, next)
  store.markDirty('settings')
}

async function onRename(s) {
  try {
    const { value } = await ElMessageBox.prompt('给这个会话起个名字。', '重命名会话', {
      inputValue: s.title,
      inputValidator: v => (String(v || '').trim() ? true : '名字不能为空'),
      confirmButtonText: '保存',
      cancelButtonText: '取消'
    })
    if (renameSession(s.id, value)) ElMessage.success('会话已重命名')
  } catch (_) { /* 取消 */ }
}

async function onDelete(s) {
  try {
    await ElMessageBox.confirm(
      `确定删除这个会话吗？删除后无法恢复。\n\n「${s.title}」`,
      '删除会话',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 取消
  }
  deleteSession(s.id)
  ElMessage.success('会话已删除')
}

async function onClearMemory() {
  try {
    await ElMessageBox.confirm(
      '清空之后，助手不再记得你常问的班级与关注的学生（这不会动任何学生数据）。',
      '清空 AI 记忆',
      { type: 'warning', confirmButtonText: '清空', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  writeMemoryBack(clearMemory())
  ElMessage.success('已清空 AI 记忆')
}
</script>

<style scoped>
.ai-sessions__badge {
  margin-left: 4px; padding: 0 5px; border-radius: 999px;
  font-size: 11px; background: var(--accent-soft); color: var(--accent);
}
.ai-sessions__head { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
.ai-sessions__empty { padding: 12px 4px; font-size: 13px; color: var(--text-3); text-align: center; }

.ai-sessions__list {
  list-style: none; margin: 0; padding: 0;
  max-height: 320px; overflow-y: auto;
}
.ai-sessions__item {
  display: flex; align-items: center; gap: 4px;
  border-radius: var(--r-sm); padding-right: 2px;
}
.ai-sessions__item:hover { background: var(--card-2, #fafafa); }
/* 当前这一条要一眼认得出 —— 否则"我现在在哪个会话里"只能靠正文去猜 */
.ai-sessions__item.is-active { background: var(--accent-soft); }

/* 整行可点：标题和副行都是这条会话的开关，删按钮另有自己的点击面 */
.ai-sessions__pick {
  flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;
  padding: 7px 8px; border: none; background: none; cursor: pointer; text-align: left;
  font: inherit; color: inherit; border-radius: var(--r-sm);
}
.ai-sessions__title {
  font-size: 13px; color: var(--text-1); font-weight: 500;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ai-sessions__item.is-active .ai-sessions__title { color: var(--accent); }
.ai-sessions__meta { font-size: 11px; color: var(--text-mute); }
/* 「更早的已丢弃」用警示色：它是一条**信息丢了**的说明，不该混在灰色元信息里被略过 */
.ai-sessions__warn { color: var(--warn-ink); }

/* 平时淡一档、悬停才清楚：删不是每次都要用的动作，但不能没有 */
.ai-sessions__del { color: var(--text-mute); }
.ai-sessions__item:hover .ai-sessions__del { color: var(--danger, #f56c6c); }

.ai-sessions__cap {
  margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--line);
  font-size: 11px; color: var(--text-3); line-height: 1.5;
}
.ai-sessions__memory {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line);
}
.ai-sessions__memory-text {
  display: flex; flex-direction: column; gap: 2px; min-width: 0;
}
.ai-sessions__memory-title { font-size: 12px; color: var(--text-1); font-weight: 500; }
.ai-sessions__memory-desc { font-size: 11px; color: var(--text-3); white-space: nowrap; }
</style>
