<template>
  <div class="ai-view">
    <div class="page-header">
      <h2 class="page-title">AI 助手</h2>
      <div class="header-actions">
        <!-- 文案刻意**不出现"在线/离线"**：这是本地模型的状态，与联网无关，
             而离线安装包的用户对"在线"两个字非常敏感。说清楚是哪一层在干活即可。 -->
        <el-tag :type="llmTag.type" size="small">{{ llmTag.text }}</el-tag>
        <el-switch
          v-model="narrationOn"
          size="small"
          active-text="本地润色"
          @change="onToggleNarration"
        />
      </div>
    </div>

    <el-card shadow="hover" class="chat-card">
      <!-- 消息列表 -->
      <div class="chat-messages" ref="messagesRef">
        <div v-if="!messages.length" class="chat-welcome">
          <div class="chat-welcome__icon">🤖</div>
          <div class="chat-welcome__title">AI 助手</div>
          <div class="chat-welcome__desc">
            回答分两层：先在<strong>本机数据</strong>上算出确定的统计结论，<strong>秒出</strong>；
            再交给<strong>本地模型</strong>改写成通顺的中文。两层都在本机运行，不联网、不上传。
            <br />结论里的每个数字都来自本机数据，模型新编的数字会被拦下并回退。
          </div>
          <div v-if="noModel" class="chat-welcome__notice">
            <el-icon><InfoFilled /></el-icon>
            未检测到本地模型，当前只展示第一层的内置结论。
            <router-link to="/models">去「本地模型」页下载或启用</router-link>
          </div>
          <div class="chat-welcome__quick">
            <el-button size="small" @click="quickAsk('班里的成绩情况怎么样')">成绩分析</el-button>
            <el-button size="small" @click="quickAsk('生成一份本月的工作总结')">工作总结</el-button>
            <el-button size="small" @click="quickAsk('哪些学生需要重点关注？')">重点学生</el-button>
            <el-button size="small" @click="quickAsk('这个月考勤怎么样')">考勤情况</el-button>
            <el-button size="small" @click="quickAsk('有多少待办任务逾期了')">逾期任务</el-button>
          </div>
        </div>

        <div v-for="msg in messages" :key="msg.id" class="chat-msg" :class="`chat-msg--${msg.role}`">
          <div class="chat-msg__avatar">
            <span v-if="msg.role === 'user'">👤</span>
            <span v-else>🤖</span>
          </div>
          <div class="chat-msg__content">
            <div class="chat-msg__text">{{ msg.content }}</div>

            <!-- 回退/停止的如实说明。空串表示不必提示（浏览器预览、没什么可润色）。 -->
            <div v-if="msg.note" class="chat-msg__note">
              <el-icon><InfoFilled /></el-icon>{{ msg.note }}
            </div>

            <!-- 润色成功后仍可回看规则层原文：这是"可审计"从口号落到界面上的那一步 -->
            <div v-if="msg.narration === 'done'" class="chat-msg__meta">
              <el-button link size="small" @click="msg.showPlain = !msg.showPlain">
                {{ msg.showPlain ? '隐藏原始结论' : '查看原始结论' }}
              </el-button>
            </div>
            <div v-if="msg.showPlain && msg.answer" class="chat-msg__plain">{{ msg.answer.plain }}</div>

            <div class="chat-msg__time">{{ msg.time }}</div>
          </div>
        </div>

        <div v-if="busy && !streaming" class="chat-msg chat-msg--assistant">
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
          :disabled="busy"
        />
        <div class="chat-input__actions">
          <el-checkbox v-model="privacyMode" size="small">隐私模式（姓名脱敏）</el-checkbox>
          <div class="chat-input__buttons">
            <el-button v-if="streaming" type="warning" plain size="small" @click="stopNarration">
              <el-icon><CircleClose /></el-icon> 停止润色
            </el-button>
            <el-button type="primary" :disabled="!inputText.trim() || busy" @click="sendMessage">
              <el-icon><Promotion /></el-icon> 发送
            </el-button>
          </div>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted } from 'vue'
import { useAppStore } from '../stores/appStore'
import { llmAvailable, llmStatus, llmCancel, llmListModels } from '../utils/llmClient'
import { answerQuestion } from '../utils/ai/answer'
import {
  isNarrationEnabled, setNarrationEnabled,
  narrateConclusionStream, narrateFallbackLabel
} from '../utils/ai/narrate'
import { typewriterHTML } from '../utils/typewriter'

const store = useAppStore()

const messages = ref([])
const inputText = ref('')
/** 一次提问从"算"到"润色完"的全过程是否还在进行（期间禁用输入） */
const busy = ref(false)
/** 叙述层是否正在流式输出（决定是否显示"停止润色"） */
const streaming = ref(false)
const privacyMode = ref(true)
const narrationOn = ref(true)
const messagesRef = ref(null)
const noModel = ref(false)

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

async function refreshStatus() {
  try {
    llmState.value = (await llmStatus()).state
  } catch (_) { /* 浏览器模式等场景，保持 unavailable 即可 */ }
}

onMounted(async () => {
  narrationOn.value = isNarrationEnabled()
  await refreshStatus()
  // 预热由 App.vue 负责（启动后 800ms）。这里只查一下"到底有没有装模型"，
  // 好在界面上把"为什么没有润色"直接说出来，而不是让用户自己猜。
  if (llmAvailable()) {
    try {
      const lm = await llmListModels()
      noModel.value = !(lm && lm.ok && (lm.tiers || []).some(t => t.installed))
    } catch (_) { noModel.value = false }
  }
})

let msgCounter = 0
/** 本轮叙述是否被用户主动停止。narrate.js 的返回值分不出"被中止"和"生成失败"，
 *  所以由发起方记一笔 —— 停止后要展示哪一层，是这一页的产品决定。 */
let stopped = false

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
  if (busy.value) return
  inputText.value = text
  sendMessage()
}

function handleKeydown(e) {
  if (e.ctrlKey && e.key === 'Enter') {
    e.preventDefault()
    sendMessage()
  }
}

function onToggleNarration(val) {
  setNarrationEnabled(val)
  refreshStatus()
}

/**
 * 用户主动停止叙述。
 *
 * **丢弃已流出的片段，回退到规则层结论。** 徐工在这里保留片段（"用户按停止就是想够了"），
 * 但它的自测区会同时标一句"未经校验"。本页不这么做：整条链路对用户的承诺是
 * "屏幕上任何模型产出的文字都过了数字校验"，而半截句子根本没法校验 —— 留着它就等于
 * 在这条承诺上开一个洞，且用户看不出哪句校验过、哪句没有。
 * 回退不构成损失：规则层结论本来就先展示过，而且是已知正确的那一份。
 */
async function stopNarration() {
  stopped = true
  await llmCancel()
}

async function sendMessage() {
  const text = inputText.value.trim()
  if (!text || busy.value) return

  messages.value.push({ id: ++msgCounter, role: 'user', content: text, time: getTimeStr() })
  inputText.value = ''
  scrollToBottom()

  busy.value = true
  streaming.value = false
  stopped = false

  // ① 规则层：永远先算出来，是这一页的底线答案（也是叙述层的数字白名单来源）。
  //    **不能**把用户原话直接丢给模型当 prompt —— 模型只做"把已核实的结论改写成
  //    通顺中文"，不做问答。
  let answer
  try {
    answer = answerQuestion(text, store, { maskNames: privacyMode.value })
  } catch (err) {
    messages.value.push({
      id: ++msgCounter,
      role: 'assistant',
      content: `抱歉，统计出错了：${err.message}`,
      time: getTimeStr()
    })
    busy.value = false
    scrollToBottom()
    return
  }

  const msg = {
    id: ++msgCounter,
    role: 'assistant',
    content: '',
    time: getTimeStr(),
    answer,
    narration: 'none',
    note: '',
    showPlain: false
  }
  messages.value.push(msg)

  try {
    // ① 规则层先上屏（打字机）。用户在这里就已经拿到正确答案了。
    await typewriterHTML(msg, answer.text, {
      charDelay: 14,
      maxTypedChars: 160,
      scrollToBottom
    })

    // ② 这一条结论带真实姓名 —— 按设计不送进叙述层（normalizeNarrated 的序号清洗
    //    规则会误伤姓名密集文本），如实说明原因。
    if (!answer.narratable) {
      msg.narration = 'skipped'
      msg.note = answer.containsNames ? '该结论含学生姓名，不送本地模型，直接展示内置结论' : ''
      return
    }

    // ③ 叙述层：把规则层结论改写成人话，流式覆盖显示
    streaming.value = true
    let acc = ''
    const r = await narrateConclusionStream(answer.plain, {
      onChunk: (t) => { acc += t; msg.content = acc; scrollToBottom() }
    })

    if (r.mode === 'local') {
      msg.content = r.text
      msg.narration = 'done'
    } else if (stopped) {
      // 用户按了停止：丢弃半截输出，回退到规则层原文（理由见 stopNarration）
      msg.content = answer.text
      msg.narration = 'fallback'
      msg.note = '已停止润色，显示内置结论'
    } else {
      msg.content = answer.text
      msg.narration = 'fallback'
      msg.note = narrateFallbackLabel(r.reason)
    }
  } catch (err) {
    // 叙述层任何意外都不能让用户失去已经算出来的答案
    msg.content = msg.content || answer.text
    msg.narration = 'fallback'
    msg.note = `本地润色出错，已显示内置结论（${err.message}）`
  } finally {
    streaming.value = false
    busy.value = false
    scrollToBottom()
  }

  // 这段可能刚把模型加载起来（或加载失败），徽标要跟上真实状态
  await refreshStatus()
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
.chat-welcome__notice {
  display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center;
  margin-bottom: 16px; padding: 8px 12px; border-radius: var(--r-sm);
  background: var(--warn-soft); border: 1px solid var(--warn-line);
  font-size: 13px; color: var(--warn-ink);
}
.chat-welcome__quick { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }

.chat-msg { display: flex; gap: 12px; animation: chat-msg-in 0.3s var(--ease) both; }
@keyframes chat-msg-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.chat-msg--user { flex-direction: row-reverse; }
.chat-msg__avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--card-2, #fafafa); display: flex; align-items: center; justify-content: center; font-size: 16px; flex-shrink: 0; }
.chat-msg__content { max-width: 80%; min-width: 0; }
.chat-msg__text { padding: 10px 14px; border-radius: 12px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: break-word; }
.chat-msg--user .chat-msg__text { background: var(--accent); color: #fff; border-bottom-right-radius: 4px; }
.chat-msg--assistant .chat-msg__text { background: var(--card-2, #fafafa); color: var(--text-1); border-bottom-left-radius: 4px; }

.chat-msg__note {
  display: inline-flex; align-items: center; gap: 4px; margin-top: 6px;
  font-size: 12px; color: var(--text-3); line-height: 1.5;
}
.chat-msg__meta { margin-top: 2px; }
.chat-msg__plain {
  margin-top: 4px; padding: 8px 12px; border-radius: var(--r-sm);
  background: var(--bg-sunken); border-left: 2px solid var(--line);
  font-size: 12px; color: var(--text-2); line-height: 1.7; white-space: pre-wrap; overflow-wrap: break-word;
}
.chat-msg__time { font-size: 11px; color: var(--text-mute); margin-top: 4px; }
.chat-msg--user .chat-msg__time { text-align: right; }

/* 纯 CSS keyframes 是不尊重 prefers-reduced-motion 的（typewriter.js 里那套尊重）。
   这一处只在"等第一层答案"的极短窗口内出现，保留动画，
   但补上媒体查询，让系统设了"减少动态效果"的用户看到的是一句静态文案。 */
.typing-indicator { display: flex; gap: 4px; padding: 14px 18px; }
.typing-indicator span { width: 6px; height: 6px; border-radius: 50%; background: var(--text-mute); animation: typing 1.4s infinite; }
.typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
.typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
@keyframes typing { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) {
  .typing-indicator span { animation: none; opacity: 0.6; }
  .chat-welcome, .chat-msg { animation: none; }
}

.chat-input { border-top: 1px solid var(--line); padding: 12px; }
.chat-input :deep(.el-textarea__inner) { resize: none; }
.chat-input__actions { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
.chat-input__buttons { display: flex; align-items: center; gap: 8px; }
</style>
