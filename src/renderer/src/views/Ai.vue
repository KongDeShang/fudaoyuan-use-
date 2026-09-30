<template>
  <div class="ai-view">
    <div class="page-header">
      <h2 class="page-title">AI 助手</h2>
      <div class="header-actions">
        <el-tag :type="llmTag.type" size="small">
          {{ llmTag.text }}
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
            当前为离线内置应答：可以回答成绩、待办、谈话、重点学生等基于本机数据的统计问题。
            <br />开放式问答需要配置本地模型，尚未提供。
            <br />所有数据仅在本机处理，不会上传。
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
          <el-checkbox v-model="privacyMode" size="small">隐私模式（姓名脱敏）</el-checkbox>
          <el-button type="primary" :disabled="!inputText.trim() || loading" @click="sendMessage">
            <el-icon><Promotion /></el-icon> 发送
          </el-button>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted } from 'vue'
import { useAppStore } from '../stores/appStore'
import { llmStatus } from '../utils/llmClient'
import { answerQuestion } from '../utils/ai/answer'

const store = useAppStore()

const messages = ref([])
const inputText = ref('')
const loading = ref(false)
const privacyMode = ref(true)
const messagesRef = ref(null)

/**
 * 引擎状态：idle|loading|ready|generating|failed|unavailable
 * 徽标文案刻意**不出现"在线/离线"**：这是本地模型的状态，与联网无关，
 * 而离线安装包的用户对"在线"两个字非常敏感。说清楚它是哪一层在干活即可。
 */
const llmState = ref('unavailable')

const llmTag = computed(() => {
  switch (llmState.value) {
    case 'ready':
    case 'generating':
      return { type: 'success', text: '本地模型就绪' }
    case 'loading':
      return { type: 'warning', text: '本地模型加载中' }
    case 'failed':
      return { type: 'danger', text: '本地模型不可用' }
    default:
      return { type: 'info', text: '内置统计应答' }
  }
})

onMounted(async () => {
  try {
    llmState.value = (await llmStatus()).state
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

  // 规则层结论：永远先算出来，是这一页的底线答案（也是叙述层的数字白名单来源）。
  // 接叙述层时用它作为回退目标 —— 但**不能**把用户原话直接丢给模型当 prompt：
  // 模型只做"把已核实的结论改写成通顺中文"，不做问答。
  let reply
  try {
    reply = answerQuestion(text, store, { maskNames: privacyMode.value }).text
  } catch (err) {
    reply = `抱歉，处理出错了：${err.message}`
  } finally {
    loading.value = false
  }

  messages.value.push({
    id: ++msgCounter,
    role: 'assistant',
    content: reply,
    time: getTimeStr()
  })
  scrollToBottom()
}

/**
 * 规则层（确定性结论）已经抽到 utils/ai/answer.js：意图分发、各页口径、
 * 姓名脱敏、以及"哪些结论适合送进叙述层"都在那边，并且有 tests/answer.test.js 锁着。
 * 这个组件只负责把问题交给它、把 text 显示出来。
 *
 * 两条红线仍然成立（原来写在这里，跟着搬过去了，别在新代码里破掉）：
 * 不编造数据；不把用户指向不存在的功能。answer.js 里的 refs 只指向 domains/ 下
 * 真实注册的页面，tests/answer.test.js 有一条用例专门守着这条。
 */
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