<template>
  <div class="chat-welcome">
    <div class="chat-welcome__title">{{ welcomeGreeting }}</div>
    <div class="chat-welcome__desc">直接问本机数据：学生、成绩、考勤、谈话、预警、待办。</div>
    <div v-if="welcomeExamples.length && !proactiveItems.length" class="chat-welcome__examples" aria-label="试试这样问">
      <button v-for="q in welcomeExamples" :key="q.text" type="button" class="chat-welcome__example" @click="$emit('ask', q.text)">{{ q.label || q.text }}</button>
    </div>
    <div v-if="proactiveItems.length" class="chat-welcome__proactive" aria-label="今天值得关注">
      <div class="chat-welcome__proactive-head">今天值得关注</div>
      <div v-for="item in proactiveItems" :key="item.id" class="chat-welcome__proactive-item">
        <button type="button" class="chat-welcome__proactive-main" @click="$emit('ask', item.ask)">
          <span class="chat-welcome__proactive-title">{{ item.title }}</span>
          <span class="chat-welcome__proactive-detail">{{ item.detail }}</span>
        </button>
        <button type="button" class="chat-welcome__proactive-dismiss" @click="$emit('dismiss', item.id)">不再提醒</button>
      </div>
    </div>
    <button v-if="lastSession" type="button" class="chat-welcome__last" @click="$emit('open-session')">上次聊到：{{ lastSession.title }}</button>
    <div v-if="memoryHint" class="chat-welcome__memory">
      <span>我记得你常关注「{{ memoryHint.value }}」</span>
      <button type="button" class="chat-welcome__memory-link" @click="$emit('use-memory')">接着问</button>
      <button type="button" class="chat-welcome__memory-link is-quiet" @click="$emit('clear-memory')">不用记了</button>
    </div>
    <div class="chat-welcome__status">
      <span>{{ noModel ? '规则引擎在线' : llmTag.text }}</span>
      <span class="chat-welcome__status-sep">·</span>
      <router-link :to="{ path: '/settings', query: { tab: 'ai', section: 'sec-models' } }">模型与设置</router-link>
      <router-link to="/help">使用指南</router-link>
    </div>
    <div v-if="noModel" class="chat-welcome__model-note">
      <span class="chat-welcome__model-icon" aria-hidden="true"><el-icon><InfoFilled /></el-icon></span>
      <div class="chat-welcome__model-body">
        <div class="chat-welcome__model-title">不装模型也能用</div>
        <div class="chat-welcome__model-line"><b>规则引擎</b>：学生查询、统计、预警问答直接回答</div>
        <div class="chat-welcome__model-line"><b>装本地模型</b>：增加复杂分析、自然语言改数据</div>
      </div>
      <router-link class="chat-welcome__model-cta" :to="{ path: '/settings', query: { tab: 'ai', section: 'sec-models' } }">
        下载本地模型 →
      </router-link>
    </div>
  </div>
</template>

<script setup>
defineProps({
  welcomeGreeting: { type: String, default: '' },
  welcomeExamples: { type: Array, default: () => [] },
  proactiveItems: { type: Array, default: () => [] },
  lastSession: { type: Object, default: null },
  memoryHint: { type: Object, default: null },
  noModel: { type: Boolean, default: false },
  llmTag: { type: Object, default: () => ({ text: '' }) }
})
defineEmits(['ask', 'dismiss', 'open-session', 'use-memory', 'clear-memory'])
</script>

<style scoped>
.chat-welcome {
  animation: welcome-fade-in 0.24s var(--ease) both;
  /* P-5：空态统一限宽居中，宽屏不再把标题/示例/提醒挤成一团 */
  width: min(720px, 100%);
  margin: 0 auto;
  padding-inline: 8px;
  box-sizing: border-box;
}
@keyframes welcome-fade-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
.chat-welcome__title { font-size: 24px; font-weight: 650; color: var(--text-1); margin-bottom: 8px; }
.chat-welcome__desc { font-size: 14px; color: var(--text-3); line-height: 1.65; margin-bottom: 18px; }
.chat-welcome__examples { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 14px; margin: -4px 0 16px; }
.chat-welcome__example { padding: 2px 0; border: 0; border-bottom: 1px solid transparent; background: transparent; color: var(--text-2); font: inherit; font-size: 12.5px; cursor: pointer; }
.chat-welcome__example:hover { color: var(--accent-ink); border-bottom-color: var(--accent-line); }
.chat-welcome__example:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.chat-welcome__last { display: inline-block; margin: -6px 0 12px; padding: 0; border: 0; background: transparent; font-size: 14px; color: var(--accent); cursor: pointer; }
.chat-welcome__last:hover { text-decoration: underline; }
.chat-welcome__memory { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; padding: 6px 10px; border-radius: var(--r-sm); background: var(--accent-soft); font-size: 12px; color: var(--text-2); }
.chat-welcome__memory-link { border: 0; background: transparent; padding: 0; font-size: 12px; color: var(--accent); cursor: pointer; }
.chat-welcome__memory-link:hover { text-decoration: underline; }
.chat-welcome__memory-link.is-quiet { color: var(--text-mute); }
.chat-welcome__proactive { width: min(560px, 100%); margin: 6px auto 18px; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--r-md, 12px); background: var(--card-2); text-align: left; }
.chat-welcome__proactive-head { margin-bottom: 6px; font-size: 12px; font-weight: 600; color: var(--text-2); }
.chat-welcome__proactive-item { display: flex; align-items: flex-start; gap: 8px; padding: 5px 0; }
.chat-welcome__proactive-item + .chat-welcome__proactive-item { border-top: 1px dashed var(--line); }
.chat-welcome__proactive-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding: 0; border: 0; background: transparent; text-align: left; cursor: pointer; }
.chat-welcome__proactive-title { font-size: 12px; font-weight: 600; color: var(--text-1); }
.chat-welcome__proactive-detail { font-size: 12px; color: var(--text-3); line-height: 1.5; }
.chat-welcome__proactive-main:hover .chat-welcome__proactive-title { color: var(--accent); }
.chat-welcome__proactive-dismiss { flex-shrink: 0; padding: 0; border: 0; background: transparent; color: var(--text-mute); font-size: 12px; cursor: pointer; }
.chat-welcome__status { display: inline-flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; font-size: 12px; color: var(--text-3); }
.chat-welcome__status a { color: var(--accent); text-decoration: none; }
.chat-welcome__status a:hover { text-decoration: underline; }
.chat-welcome__status-sep { color: var(--line-2); }
.chat-welcome__model-note {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: min(560px, 100%);
  margin: 0 auto 16px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md, 12px);
  background: var(--card-2);
  text-align: left;
}
.chat-welcome__model-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent-ink);
}
.chat-welcome__model-body { flex: 1; min-width: 0; }
.chat-welcome__model-title { margin-bottom: 4px; font-size: 13px; font-weight: 600; color: var(--text-1); }
.chat-welcome__model-line { font-size: 12.5px; line-height: 1.6; color: var(--text-3); }
.chat-welcome__model-line b { color: var(--text-2); font-weight: 600; }
.chat-welcome__model-cta {
  flex-shrink: 0;
  align-self: center;
  padding: 4px 8px;
  border-radius: var(--r-sm);
  color: var(--accent-ink);
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
}
.chat-welcome__model-cta:hover { background: var(--accent-soft); }
.chat-welcome__model-cta:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
