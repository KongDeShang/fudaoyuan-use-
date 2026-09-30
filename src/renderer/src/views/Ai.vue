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
import { ref, nextTick, onMounted } from 'vue'
import { useAppStore } from '../stores/appStore'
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

  let reply
  try {
    const status = await getLlmStatus()
    isOnline.value = status.available

    if (status.available && window.electronAPI?.llm?.generate) {
      const response = await window.electronAPI.llm.generate({
        prompt: text,
        context,
        privacyMode: privacyMode.value
      })
      if (response?.ok === false) throw new Error(response.error || '本地模型调用失败')
      reply = response?.text || generateLocalResponse(text, context)
    } else {
      // 本地模型不可用（当前就是这种状态）时走内置应答。
      // 此前不判断可用性、一律调 llm.generate 并取 response.text，
      // 而它只返回 {ok:false,error:'本地模型未配置'}，于是无论问什么都回「处理完成」。
      reply = generateLocalResponse(text, context)
    }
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

/** 姓名脱敏：保留姓氏，其余打码。单字姓名不处理（打码后无法辨认）。 */
function maskName(name) {
  const s = String(name || '')
  if (s.length <= 1) return s
  return s[0] + '*'.repeat(s.length - 1)
}

/**
 * 离线内置应答：只做本机数据的统计。
 *
 * 两条红线：不编造数据；不把用户指向不存在的功能。
 * 之前这里回过「建议进入成绩管理页查看详细的分析图表」——成绩管理页
 * 只有一张表格和四个数字，没有图表；也回过「需要连接 Electron 桌面端」
 * ——用户本来就是从离线安装包打开的。这类话看着无害，实际是在消耗信任，
 * 用户照着做了一遍发现没有，往后就不再信这个页面了。
 */
function generateLocalResponse(text, ctx) {
  if (/成绩|分数|及格|平均/.test(text)) {
    if (!store.scores.length) return '暂无成绩数据，请先到「成绩管理」录入成绩。'
    const typed = store.scores.filter(s => s.fullScore)
    if (!typed.length) {
      return `已录入 ${store.scores.length} 条成绩，但都没有填满分，算不出得分率。到「成绩管理」补上满分即可。`
    }
    const avgRate = typed.reduce((acc, s) => acc + (s.score || 0) / s.fullScore, 0) / typed.length * 100
    const pass = Math.round(typed.filter(s => s.score / s.fullScore >= 0.6).length / typed.length * 100)
    const excellent = Math.round(typed.filter(s => s.score / s.fullScore >= 0.85).length / typed.length * 100)
    return `已录入 ${store.scores.length} 条成绩，其中 ${typed.length} 条填了满分：平均得分率 ${avgRate.toFixed(1)}%，及格率 ${pass}%，优秀率 ${excellent}%。逐条名单在「成绩管理」。`
  }
  if (text.includes('重点') || text.includes('关注')) {
    const l1 = store.focus.filter(f => f.level === 'L1')
    if (l1.length) {
      // 这是本页唯一会输出真实姓名的地方，隐私开关在这里生效。
      const masked = privacyMode.value
      const names = l1.map(f => (masked ? maskName(f.studentName) : f.studentName)).join('、')
      const suffix = masked ? '（姓名已脱敏，取消勾选可显示全名）' : ''
      return `当前有 ${l1.length} 名一级关注学生：${names}。建议及时安排谈话。${suffix}`
    }
    return '当前没有一级关注学生。'
  }
  if (text.includes('谈话') || text.includes('回访')) {
    const pending = store.talks.filter(t => t.followUp && !t.followUpDone).length
    return `共 ${store.talks.length} 条谈话记录，其中 ${pending} 条标记了需要回访且尚未完成。`
  }
  if (text.includes('总结') || text.includes('报告')) {
    return `本月工作概况：\n- 学生总数：${ctx.students} 人\n- 待办任务：${ctx.tasks} 项\n- 谈话记录：${ctx.talks} 条\n- 预警学生：${ctx.warnhelp} 人\n\n建议重点关注预警学生的帮扶工作。`
  }
  if (text.includes('学生') || text.includes('多少')) {
    return `当前共有 ${ctx.students} 名学生，${ctx.tasks} 项待办任务，${ctx.focus} 名一级关注学生。`
  }
  return [
    '这句话我理解不了——离线内置应答只认下面几类问题：',
    '· 成绩：平均得分率、及格率、优秀率',
    '· 谈话：共多少条、几条待回访',
    '· 重点学生：一级关注名单',
    '· 概况：学生数、待办、预警的总体数字',
    '',
    '换个问法试试，或者点上面的快捷按钮。'
  ].join('\n')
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