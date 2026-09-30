<template>
  <div class="ai-view">
    <div class="page-header">
      <h2 class="page-title">AI 助手</h2>
      <div class="header-actions">
        <el-tag :type="isOnline ? 'success' : 'info'" size="small">
          {{ isOnline ? '在线' : '离线' }}
        </el-tag>
      </div>
    </div>

    <el-card shadow="hover" class="chat-card">
      <!-- 消息列表 -->
      <div class="chat-messages" ref="messagesRef">
        <div v-if="!messages.length" class="chat-welcome">
          <div class="chat-welcome__icon">🤖</div>
          <div class="chat-welcome__title">AI 助手</div>
          <div class="chat-welcome__desc">
            我可以帮你分析学生数据、生成报表、撰写工作文案。
            <br />数据仅在本地处理，不会上传到云端。
          </div>
          <div class="chat-welcome__quick">
            <el-button size="small" @click="quickAsk('帮我分析一下班级学生的成绩分布情况')">成绩分析</el-button>
            <el-button size="small" @click="quickAsk('生成一份本月的工作总结')">工作总结</el-button>
            <el-button size="small" @click="quickAsk('哪些学生需要重点关注？')">重点学生</el-button>
          </div>
        </div>

        <div v-for="msg in messages" :key="msg.id" class="chat-msg" :class="`chat-msg--${msg.role}`">
          <div class="chat-msg__avatar">
            <span v-if="msg.role === 'user'">👤</span>
            <span v-else>🤖</span>
          </div>
          <div class="chat-msg__content">
            <div class="chat-msg__text">{{ msg.content }}</div>
            <div class="chat-msg__time">{{ msg.time }}</div>
          </div>
        </div>

        <div v-if="loading" class="chat-msg chat-msg--assistant">
          <div class="chat-msg__avatar">🤖</div>
          <div class="chat-msg__content">
            <div class="chat-msg__text typing-indicator">
              <span></span><span></span><span></span>
            </div>
          </div>
        </div>
      </div>

      <!-- 输入区 -->
      <div class="chat-input">
        <el-input
          v-model="inputText"
          type="textarea"
          :rows="2"
          placeholder="输入问题… (Ctrl+Enter 发送)"
          @keydown="handleKeydown"
          :disabled="loading"
        />
        <div class="chat-input__actions">
          <el-checkbox v-model="privacyMode" size="small">隐私模式（脱敏数据）</el-checkbox>
          <el-button type="primary" :disabled="!inputText.trim() || loading" @click="sendMessage">
            <el-icon><Promotion /></el-icon> 发送
          </el-button>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, nextTick, onMounted } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage } from 'element-plus'
import { getLlmStatus } from '../utils/llmClient'

const store = useAppStore()

const messages = ref([])
const inputText = ref('')
const loading = ref(false)
const privacyMode = ref(true)
const messagesRef = ref(null)
const isOnline = ref(false)

onMounted(async () => {
  try {
    const status = await getLlmStatus()
    isOnline.value = status.available
  } catch (_) {}
})

let msgCounter = 0

function getTimeStr() {
  return new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function scrollToBottom() {
  nextTick(() => {
    if (messagesRef.value) {
      messagesRef.value.scrollTop = messagesRef.value.scrollHeight
    }
  })
}

function quickAsk(text) {
  inputText.value = text
  sendMessage()
}

function handleKeydown(e) {
  if (e.ctrlKey && e.key === 'Enter') {
    e.preventDefault()
    sendMessage()
  }
}

async function sendMessage() {
  const text = inputText.value.trim()
  if (!text || loading.value) return

  // 添加用户消息
  messages.value.push({
    id: ++msgCounter,
    role: 'user',
    content: text,
    time: getTimeStr()
  })
  inputText.value = ''
  scrollToBottom()

  loading.value = true

  // 构建上下文
  const context = buildContext()

  try {
    // 尝试调用 LLM
    if (window.electronAPI?.llm) {
      const response = await window.electronAPI.llm.generate({
        prompt: text,
        context,
        privacyMode: privacyMode.value
      })
      messages.value.push({
        id: ++msgCounter,
        role: 'assistant',
        content: response.text || '处理完成',
        time: getTimeStr()
      })
    } else {
      // 浏览器模式下的本地模拟响应
      const response = generateLocalResponse(text, context)
      messages.value.push({
        id: ++msgCounter,
        role: 'assistant',
        content: response,
        time: getTimeStr()
      })
    }
  } catch (err) {
    messages.value.push({
      id: ++msgCounter,
      role: 'assistant',
      content: `抱歉，处理出错了：${err.message}`,
      time: getTimeStr()
    })
  } finally {
    loading.value = false
    scrollToBottom()
  }
}

function buildContext() {
  return {
    students: store.students.length,
    tasks: store.tasks.filter(t => t.status !== 'done').length,
    talks: store.talks.length,
    attendance: store.attendance.length,
    focus: store.focus.filter(f => f.level === 'L1').length,
    warnhelp: store.warnhelp.filter(w => w.status === '预警中').length
  }
}

function generateLocalResponse(text, ctx) {
  // 简单的本地响应逻辑
  if (text.includes('成绩') || text.includes('分数')) {
    return `目前系统中有 ${store.scores.length} 条成绩记录。${store.scores.length ? '建议进入"成绩管理"页面查看详细的分析图表。' : '暂无成绩数据，请先录入成绩。'}`
  }
  if (text.includes('重点') || text.includes('关注')) {
    const l1 = store.focus.filter(f => f.level === 'L1')
    if (l1.length) {
      return `当前有 ${l1.length} 名一级关注学生：${l1.map(f => f.studentName).join('、')}。建议及时安排谈话。`
    }
    return '当前没有一级关注学生。'
  }
  if (text.includes('总结') || text.includes('报告')) {
    return `本月工作概况：\n- 学生总数：${ctx.students} 人\n- 待办任务：${ctx.tasks} 项\n- 谈话记录：${ctx.talks} 条\n- 预警学生：${ctx.warnhelp} 人\n\n建议重点关注预警学生的帮扶工作。`
  }
  if (text.includes('学生') || text.includes('多少')) {
    return `当前共有 ${ctx.students} 名学生，${ctx.tasks} 项待办任务，${ctx.focus} 名一级关注学生。`
  }
  return `收到您的问题。当前为离线模式，AI 功能需要配置本地模型或连接 Electron 桌面端。\n\n系统数据概况：${ctx.students} 名学生，${ctx.tasks} 项待办，${ctx.warnhelp} 名预警学生。`
}
</script>

<style scoped>
.ai-view { max-width: 900px; margin: 0 auto; }

.chat-card { height: calc(100vh - 180px); display: flex; flex-direction: column; }
.chat-card :deep(.el-card__body) { flex: 1; display: flex; flex-direction: column; padding: 0; overflow: hidden; }

.chat-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }

.chat-welcome {
  text-align: center; padding: 40px 20px;
  animation: welcome-fade-in 0.5s var(--ease) both;
}
@keyframes welcome-fade-in { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
.chat-welcome__icon { font-size: 48px; margin-bottom: 12px; animation: welcome-icon-bounce 0.6s var(--ease) 0.2s both; }
@keyframes welcome-icon-bounce { from { opacity: 0; transform: scale(0.5); } 60% { transform: scale(1.15); } to { opacity: 1; transform: scale(1); } }
.chat-welcome__title { font-size: 20px; font-weight: 700; color: var(--text-1); margin-bottom: 8px; }
.chat-welcome__desc { font-size: 14px; color: var(--text-3); line-height: 1.6; margin-bottom: 16px; }
.chat-welcome__quick { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }

.chat-msg { display: flex; gap: 12px; animation: chat-msg-in 0.3s var(--ease) both; }
@keyframes chat-msg-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.chat-msg--user { flex-direction: row-reverse; }
.chat-msg--user { animation-name: chat-msg-in-right; }
@keyframes chat-msg-in-right { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.chat-msg__avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--card-2, #fafafa); display: flex; align-items: center; justify-content: center; font-size: 16px; flex-shrink: 0; }
.chat-msg__content { max-width: 70%; }
.chat-msg__text { padding: 10px 14px; border-radius: 12px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: break-word; }
.chat-msg--user .chat-msg__text { background: var(--accent); color: #fff; border-bottom-right-radius: 4px; }
.chat-msg--assistant .chat-msg__text { background: var(--card-2, #fafafa); color: var(--text-1); border-bottom-left-radius: 4px; }
.chat-msg__time { font-size: 11px; color: var(--text-mute); margin-top: 4px; }
.chat-msg--user .chat-msg__time { text-align: right; }

.typing-indicator { display: flex; gap: 4px; padding: 14px 18px; }
.typing-indicator span { width: 6px; height: 6px; border-radius: 50%; background: var(--text-mute); animation: typing 1.4s infinite; }
.typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
.typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
@keyframes typing { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-6px); } }

.chat-input { border-top: 1px solid var(--line); padding: 12px; }
.chat-input :deep(.el-textarea__inner) { resize: none; }
.chat-input__actions { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
</style>