/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 首页的一横条 AI 输入框（K3）：提交后**就地打开右侧抽屉并发送**，
       首页数据不被顶掉 —— 复用"选中文本问 AI"的同一条通路（askSelected：
       先请抽屉打开再发问，避免滑出的 300ms 里露出空面板）。 -->
  <form class="ai-bar" @submit.prevent="submit">
    <el-icon class="ai-bar__icon" aria-hidden="true"><MagicStick /></el-icon>
    <input
      v-model="q"
      class="ai-bar__input"
      :placeholder="placeholder"
      aria-label="问 AI"
      maxlength="200"
    >
    <button class="ai-bar__send" type="submit" :disabled="!q.trim() || opening">
      {{ opening ? '打开中…' : '提问' }}
    </button>
    <router-link class="ai-bar__full" to="/ai">进入完整对话 →</router-link>
  </form>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'

const q = ref('')
const opening = ref(false)
const placeholder = '问 AI：谁这周还没谈过话？本月考勤异常？某个学生的情况？'

async function submit() {
  if (opening.value) return
  const text = q.value.trim()
  if (!text) return
  opening.value = true
  // 首页首屏会加载本组件，但 AI 会话引擎只应在第一次提问时加载。
  try {
    const { askSelected } = await import('../../utils/ai/chatSession')
    askSelected(text)
    q.value = ''
  } catch (e) {
    // 失败保留用户刚输入的问题，给出可重试提示；具体原因进控制台。
    ElMessage.error('AI 助手打开失败，请重试')
    console.warn('[首页 AI 条] 会话引擎加载失败：', e)
  } finally {
    opening.value = false
  }
}
</script>

<style scoped>
/* 样式只用既有令牌（themeTokens 会核对 var(--x) 必须解析得到） */
.ai-bar {
  display: flex; align-items: center; gap: 10px;
  margin: 12px 0 4px;
  padding: 6px 6px 6px 14px;
  background: var(--card, #fff);
  border: 1px solid var(--line, #e8e8e8);
  border-radius: 12px;
}
.ai-bar:focus-within { border-color: var(--accent, #3B5BDB); box-shadow: 0 0 0 3px var(--accent-soft, rgba(59,91,219,.08)); }
.ai-bar__icon { color: var(--accent, #3B5BDB); flex: none; }
.ai-bar__input {
  flex: 1; min-width: 0;
  border: none; outline: none; background: transparent;
  font-size: 14px; color: var(--text-1, #111);
}
.ai-bar__input::placeholder { color: var(--text-3, #888); }
.ai-bar__send {
  flex: none; padding: 7px 16px; border: none; border-radius: 9px;
  background: var(--accent, #3B5BDB); color: var(--accent-contrast);
  font-size: 13px; font-weight: 600; cursor: pointer;
}
.ai-bar__send[disabled] { opacity: .5; cursor: default; }
.ai-bar__full { flex: none; font-size: 12.5px; color: var(--text-3, #888); text-decoration: none; }
.ai-bar__full:hover { color: var(--accent, #3B5BDB); }
</style>
