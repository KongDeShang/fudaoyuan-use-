/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div
    v-if="hasEvidence(msg) && isEvidenceOpen(msg)"
    class="ans-evidence"
    role="region"
    aria-label="证据与执行过程"
  >
    <section v-if="msg.sources && msg.sources.length" class="ans-evidence__section">
      <div class="ans-evidence__title">依据</div>
      <div v-for="s in msg.sources" :key="s.label" class="ans-sources__group">
        <div class="ans-sources__item">{{ s.label }} · {{ s.count }} 条</div>
        <ul v-if="s.items && s.items.length" class="ans-sources__snippets">
          <li v-for="(t, i) in s.items" :key="i">{{ t }}</li>
        </ul>
      </div>
    </section>
    <section v-if="msg.trace && msg.trace.length" class="ans-evidence__section">
      <div class="ans-evidence__title">执行过程</div>
      <AgentTracePanel :trace="displayTrace(msg)" :source="msg.traceSource || 'rule'" />
    </section>
    <section v-if="panelRefs(msg).length" class="ans-evidence__section">
      <div class="ans-evidence__title">相关页面</div>
      <div class="ans-evidence__links">
        <template v-for="r in panelRefs(msg)" :key="refKey(r)">
          <a v-if="r.studentId" v-activate class="ans-evidence__link" @click="goRef(r)">{{ r.label }}</a>
          <router-link
            v-else
            v-activate
            :to="r.query ? { path: r.route, query: r.query } : r.route"
            class="ans-evidence__link"
          >{{ r.label }}</router-link>
        </template>
      </div>
    </section>
  </div>
</template>

<script setup>
// 推理过程面板（第 3 期收尾）：已抽成独立组件 —— 它只认一个 prop，
// 于是能**不带任何 mock** 挂起来测（AiChatPanel 自己要拖进路由/store/element-plus 一大串）
import AgentTracePanel from './AgentTracePanel.vue'

/**
 * 证据与执行过程折叠面板（从 AiMessageList 抽出的 ans-evidence 块，
 * 含 依据 / 执行过程 / 相关页面 三节）。
 *
 * 只负责把这一块画出来：
 *  · props 只有 msg（消息）与 ctx（helper 通道），组件不持有、也不复制任何状态；
 *  · 模板用到的全部 helper 由父组件装进 ctx 传下来，这里摊开成本地名字 ——
 *    模板与抽出来之前**逐字一致**，调用时仍回到父组件的状态
 *    （证据展开、路由、页面引用都还住在 AiChatPanel 里）。
 * 状态变化怎么传回来：这些函数读的是父组件的 ref/reactive，本组件的渲染
 * effect 会跟着它们建立依赖，所以父组件状态一变，这里照常重渲染。
 */
const props = defineProps({
  msg: { type: Object, required: true },
  ctx: { type: Object, required: true }
})

// ctx 里的帮手摊开成本地名字（模板逐字不动）
const {
  hasEvidence, isEvidenceOpen, displayTrace, panelRefs, refKey, goRef
} = props.ctx
</script>

<style scoped>
.ans-evidence {
  margin: 2px 0 8px;
  padding: 8px 10px;
  max-height: 360px;
  overflow-y: auto;
  background: var(--card-2);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.ans-evidence__section + .ans-evidence__section {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line-2);
}
.ans-evidence__title {
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.ans-evidence__links { display: flex; flex-wrap: wrap; gap: 4px 10px; }
.ans-evidence__link {
  font-size: 12px;
  color: var(--accent);
  text-decoration: none;
  cursor: pointer;
}
.ans-evidence__link:hover { text-decoration: underline; }
/* 依据 pop 的样式（点来源触发器时浮出的分组小卡）：触发器已经不在当前
   模板里，这两条随依据的样式一起放进本组件 —— 它是证据块的一部分，
   单独留在父组件反而像"这一版还能点依据看 pop"。 */
.ans-sources-pop__body {
  display: flex; flex-direction: column; gap: 8px;
  max-height: 360px; overflow-y: auto;
}
.ans-sources-pop__title { font-size: 12px; color: var(--text-2); }
.ans-sources__group { display: flex; flex-direction: column; gap: 2px; }
.ans-sources__item { font-size: 12px; color: var(--text-3); }
.ans-sources__snippets { margin: 0; padding-left: 14px; }
.ans-sources__snippets li { font-size: 12px; color: var(--text-mute); line-height: 1.5; overflow-wrap: break-word; }
</style>
