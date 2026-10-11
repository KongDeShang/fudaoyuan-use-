<template>
  <!-- 推理过程（第 3 期收尾 + 2.3.1）：Agent 的答案是多步得来的，
       「它到底查了什么」决定这段话可不可信。默认展开时间线 ——
       用户要的是「看到思考过程」，不是找半天才找到一行折叠文字。
       2.3.1：步骤**逐条渐显**（revealed 递增驱动），打字机写答案的同时
       思考过程一条条冒出来 —— 观感是"它真的在一步步想"，而不是整块一次性出现。 -->
  <details v-if="items.length" open class="agent-trace">
    <summary class="agent-trace__head">
      <span class="agent-trace__badge">思考过程</span>
      <!-- 这段过程是**谁产的**（阶段 2）：Agent 的 transcript 是本地模型一步步想的；
           规则层那些足迹是本机算法跑的。两者读起来像、来源完全不同，必须标出来。 -->
      <span class="agent-trace__source" :class="`agent-trace__source--${source}`">
        {{ source === 'model' ? '本地模型' : '本机规则' }}
      </span>
      <span class="agent-trace__count">{{ items.length }} 步</span>
      <span class="agent-trace__arrow" />
    </summary>
    <ol class="agent-trace__list">
      <li
        v-for="(it, i) in items"
        :key="i"
        class="agent-trace__item"
        :class="[
          `agent-trace__item--${it.kind}`,
          { 'is-fail': it.kind === 'observation' && it.ok === false },
          { 'is-revealed': i < revealed }
        ]"
      >
        <span class="agent-trace__node">
          <el-icon v-if="it.kind === 'thought'"><MagicStick /></el-icon>
          <el-icon v-else-if="it.kind === 'action'"><SetUp /></el-icon>
          <el-icon v-else-if="it.kind === 'notice'"><InfoFilled /></el-icon>
          <el-icon v-else><CircleCheck /></el-icon>
        </span>
        <span class="agent-trace__body">
          <span class="agent-trace__label">{{ it.label }}</span>
          <span class="agent-trace__text">{{ it.text }}</span>
        </span>
      </li>
    </ol>
  </details>
</template>

<script setup>
/**
 * 推理过程面板（第 3 期收尾 + 2.3.1 渐显）。
 *
 * 单独抽成一个组件而不是写在 AiChatPanel 里，有两个实打实的好处：
 *   · 它只认一个 prop（transcript），可以**不带任何 mock** 挂起来测 ——
 *     而 AiChatPanel 要拖进路由、store、element-plus 一大串；
 *   · 整形只在这个实例里算一次（computed），不必在父组件里为模板的两次渲染做缓存。
 *
 * 渐显节奏：每步 STEP_GAP 毫秒揭示一条（面板随打字机一起"长出来"）。
 * 系统开了"减少动态效果"时全部立即显示 —— 动画是可读性的点缀，不是内容本身。
 */
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { formatAgentTrace, TRACE_STEP_MS } from '../../utils/ai/agentTrace'

const props = defineProps({
  /** 过程记录：Agent 的 transcript，或规则层构建器写的真实足迹（两者同构） */
  trace: { type: Array, default: () => [] },
  /** 这段过程是谁产的：'model' = 本地模型多步思考，'rule' = 本机规则引擎（默认） */
  source: { type: String, default: 'rule' }
})

const items = computed(() => formatAgentTrace(props.trace))

/** 已经"揭示"到第几条（0 = 一条都还没出现） */
const revealed = ref(0)
/** 渐显间隔与数据层共享（TRACE_STEP_MS）：打字机按同一节奏等思考过程出完才开打 */
const STEP_GAP = TRACE_STEP_MS
let timer = null

onMounted(() => {
  const total = items.value.length
  if (!total) return
  // 立即显示第一步 —— 思考过程从"第一条"就开始，不是等半天才冒出来
  revealed.value = 1
  // 减少动态效果：全部一次性给出，尊重系统设置
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    revealed.value = total
    return
  }
  timer = setInterval(() => {
    revealed.value += 1
    if (revealed.value >= total) {
      clearInterval(timer)
      timer = null
    }
  }, STEP_GAP)
})

onUnmounted(() => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
})
</script>

<style scoped>
/* 时间线样式：蓝白基调，节点发光，步骤用连接线串起来 ——
   让「思考过程」像一条看得见的链路，而不是折叠起来的一行灰字。 */
.agent-trace {
  margin-top: 8px;
  font-size: 12px;
  border-radius: 10px;
  background: linear-gradient(160deg, rgba(239, 246, 255, 0.85), rgba(240, 253, 250, 0.6));
  border: 1px solid rgba(79, 140, 255, 0.16);
  padding: 8px 10px;
}
.agent-trace__head {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
  list-style: none;
}
.agent-trace__head::-webkit-details-marker {
  display: none;
}
/* 来源标签：比「思考过程」更低调一档 —— 它是定语，不是标题。
   模型那一支给一点紫色，和规则那一支一眼分得开。 */
.agent-trace__source {
  font-size: 11px;
  padding: 0 6px;
  border-radius: 999px;
  color: #64748b;
  background: rgba(100, 116, 139, 0.12);
}
.agent-trace__source--model {
  color: #7c3aed;
  background: rgba(124, 58, 237, 0.12);
}
.agent-trace__badge {
  font-size: 11px;
  font-weight: 700;
  color: #2563eb;
  background: rgba(79, 140, 255, 0.14);
  padding: 1px 8px;
  border-radius: 999px;
}
.agent-trace__count {
  font-size: 11px;
  color: #64748b;
}
.agent-trace__arrow {
  margin-left: auto;
  width: 8px;
  height: 8px;
  border-right: 2px solid #94a3b8;
  border-bottom: 2px solid #94a3b8;
  transform: rotate(45deg) translateY(-2px);
  transition: transform 0.2s ease;
}
.agent-trace[open] .agent-trace__arrow {
  transform: rotate(-135deg) translateY(-2px);
}
.agent-trace__list {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;
  position: relative;
}
/* 连接线（时间线主干） */
.agent-trace__list::before {
  content: '';
  position: absolute;
  left: 7px;
  top: 6px;
  bottom: 6px;
  width: 2px;
  background: linear-gradient(180deg, rgba(79, 140, 255, 0.45), rgba(34, 211, 238, 0.2));
  border-radius: 2px;
}
.agent-trace__item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  line-height: 1.5;
  padding-left: 2px;
}
/* 渐显（2.3.1）：新步骤从半透明 + 轻微下沉里浮上来 ——
   时间线是一条"正在长出来"的链路，不是渲染完的一块 */
.agent-trace__item {
  opacity: 0;
  transform: translateY(5px);
  transition: opacity 0.28s var(--ease, ease), transform 0.28s var(--ease, ease);
}
.agent-trace__item.is-revealed {
  opacity: 1;
  transform: translateY(0);
}
@media (prefers-reduced-motion: reduce) {
  .agent-trace__item {
    opacity: 1;
    transform: none;
    transition: none;
  }
}
.agent-trace__node {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border-radius: 50%;
  background: #fff;
  color: #4f8cff;
  font-size: 10px;
  box-shadow: 0 0 0 2px rgba(79, 140, 255, 0.2), 0 0 8px rgba(79, 140, 255, 0.35);
}
.agent-trace__item--action .agent-trace__node {
  color: #22d3ee;
  box-shadow: 0 0 0 2px rgba(34, 211, 238, 0.22), 0 0 8px rgba(34, 211, 238, 0.3);
}
.agent-trace__item--notice .agent-trace__node {
  color: #b45309;
  box-shadow: 0 0 0 2px rgba(180, 83, 9, 0.18), 0 0 8px rgba(180, 83, 9, 0.2);
}
.agent-trace__item.is-fail .agent-trace__node {
  color: #dc2626;
  box-shadow: 0 0 0 2px rgba(220, 38, 38, 0.2), 0 0 8px rgba(220, 38, 38, 0.25);
}
.agent-trace__body {
  display: flex;
  gap: 6px;
  min-width: 0;
}
.agent-trace__label {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
}
.agent-trace__text {
  word-break: break-word;
  color: #334155;
}
.agent-trace__item--thought .agent-trace__text {
  font-style: italic;
  color: #2563eb;
}
.agent-trace__item--action .agent-trace__text {
  color: #0f766e;
}
.agent-trace__item--notice .agent-trace__text {
  color: #b45309;
}
.agent-trace__item.is-fail .agent-trace__text {
  color: #b91c1c;
}
</style>
