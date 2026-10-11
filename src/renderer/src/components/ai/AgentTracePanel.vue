<template>
  <!-- 推理过程（第 3 期收尾）：Agent 的答案是多步得来的，把「查了什么、拿到什么」
       摆出来是**信任**的一部分，不只是调试信息。默认折叠 —— 先看结论，想看依据再展开。 -->
  <details v-if="items.length" class="agent-trace">
    <summary>推理过程（{{ items.length }} 条）</summary>
    <ol class="agent-trace__list">
      <li
        v-for="(it, i) in items"
        :key="i"
        class="agent-trace__item"
        :class="[`agent-trace__item--${it.kind}`, { 'is-fail': it.kind === 'observation' && it.ok === false }]"
      >
        <span class="agent-trace__label">{{ it.label }}</span>
        <span class="agent-trace__text">{{ it.text }}</span>
      </li>
    </ol>
  </details>
</template>

<script setup>
/**
 * 推理过程面板（第 3 期收尾）。
 *
 * 单独抽成一个组件而不是写在 AiChatPanel 里，有两个实打实的好处：
 *   · 它只认一个 prop（transcript），可以**不带任何 mock** 挂起来测 ——
 *     而 AiChatPanel 要拖进路由、store、element-plus 一大串；
 *   · 整形只在这个实例里算一次（computed），不必在父组件里为模板的两次渲染做缓存。
 */
import { computed } from 'vue'
import { formatAgentTrace } from '../../utils/ai/agentTrace'

const props = defineProps({
  /** agentLoop 留下的过程记录（见 agentLoop.js 的 transcript） */
  trace: { type: Array, default: () => [] }
})

const items = computed(() => formatAgentTrace(props.trace))
</script>

<style scoped>
/* 配色只区分「模型的想法 / 调了工具 / 工具返回」，失败的那条给一点红 ——
   不是错误提示，而是提醒读的人「这一步没拿到东西」。 */
.agent-trace {
  margin-top: 6px; font-size: 12px; color: var(--text-3);
}
.agent-trace > summary {
  cursor: pointer; color: var(--text-3); user-select: none;
}
.agent-trace__list {
  margin: 4px 0 0; padding-left: 18px; display: grid; gap: 2px;
}
.agent-trace__item { line-height: 1.5; }
.agent-trace__label {
  display: inline-block; min-width: 30px; margin-right: 4px;
  color: var(--text-mute);
}
.agent-trace__text { word-break: break-word; }
.agent-trace__item--thought .agent-trace__text { font-style: italic; }
.agent-trace__item--action .agent-trace__text { color: var(--text-2); }
.agent-trace__item--notice .agent-trace__text { color: #b45309; }
.agent-trace__item.is-fail .agent-trace__text { color: #b91c1c; }
</style>
