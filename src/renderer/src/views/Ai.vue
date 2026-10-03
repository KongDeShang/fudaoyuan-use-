<template>
  <div class="ai-view">
    <div class="page-header">
      <h2 class="page-title">AI 助手</h2>
      <div class="header-actions">
        <!-- 会话现在会落盘（跟着 appStore 的三层持久化），所以必须给它一个出口：
             存了却清不掉，等于把"我随口问的话"永久写进本机，用户没有反悔的机会。 -->
        <el-button v-if="messages.length" size="small" plain @click="exportConversation">
          <el-icon><Download /></el-icon> 导出
        </el-button>
        <el-button v-if="messages.length" size="small" plain @click="clearConversation">
          <el-icon><Delete /></el-icon> 清空
        </el-button>
        <!-- 文案刻意**不出现"在线/离线"**：这是本地模型的状态，与联网无关，
             而离线安装包的用户对"在线"两个字非常敏感。说清楚是哪一层在干活即可。 -->
        <el-tag :type="llmTag.type" size="small">{{ llmTag.text }}</el-tag>
        <!-- active-text 是画在旁边的兄弟节点，跟这个开关没有关联 —— 读屏在开关上
             只会念"开关，已打开"，不知道打开的是什么。把可见文案原样给它当名字 -->
        <el-switch
          v-model="narrationOn"
          size="small"
          active-text="本地润色"
          aria-label="本地润色"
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
            回答分两块<strong>并列</strong>给出：上面那块是<strong>本机数据</strong>算出的权威结论，<strong>秒出</strong>；
            下面那块是<strong>本地模型</strong>把它改写成的通顺中文，仅供阅读。两块都在本机运行，不联网、不上传。
            <br />以权威结论为准：模型不会编造数字（有校验拦着），但长句的意思仍可能被改写走样，
            所以润色结果<strong>永远不覆盖</strong>结论原文。
          </div>
          <div v-if="noModel" class="chat-welcome__notice">
            <el-icon><InfoFilled /></el-icon>
            未检测到本地模型，当前只展示第一层的内置结论。
            <router-link to="/models">去「本地模型」页下载或启用</router-link>
          </div>
        </div>

        <div v-for="msg in messages" :key="msg.id" class="chat-msg" :class="`chat-msg--${msg.role}`">
          <div class="chat-msg__avatar">
            <span v-if="msg.role === 'user'">👤</span>
            <span v-else>🤖</span>
          </div>
          <!-- 助手消息：两块**永远并列**。这是刻意不用"润色结果覆盖原文"的原因 ——
               0.5B 实测会把并列句的意思改反（"当前有 2 条待跟进，已结案 1 条" →
               "已结案的 1 条待跟进"），而数字全在、子集关系也对、形状正常，**任何校验都
               判 PASS**。既然拦不住，就不能让润色结果顶掉权威结论 —— 只能让用户一眼对照。
               顺序固定：权威结论在上（它先出现，也就不会跳位置），润色在下。 -->
          <div v-if="msg.role === 'assistant'" class="chat-msg__content">
            <div v-if="msg.authority" class="ans-block ans-block--authority">
              <div class="ans-label">
                <el-icon><Lock /></el-icon>
                <span>权威结论 · 本机数据算出</span>
              </div>
              <div class="chat-msg__text">{{ msg.authority }}</div>
            </div>

            <!-- 润色块只在"真的润色成了"或"正在流式输出"时出现。
                 流式期间就上屏，是为了保留"模型在说话"的体感；此时它还没有过校验，
                 所以标签会显式标出"校验中"，而不是假装已经过了。 -->
            <div v-if="msg.narration === 'done' || msg.streaming" class="ans-block ans-block--polish">
              <div class="ans-label">
                <el-icon><MagicStick /></el-icon>
                <span>本地润色 · 仅供阅读</span>
                <span class="ans-label__hint">
                  {{ msg.streaming ? '校验中…' : '数字已校验；措辞可能与权威结论有出入' }}
                </span>
              </div>
              <div class="chat-msg__text chat-msg__text--polish">{{ msg.content }}</div>
            </div>

            <!-- 这一条结论对应的页面入口。
                 每一条意图都在算 refs，以前模板里 0 处使用 —— 用户看完数字想去看明细，
                 只能自己到侧边栏找。refs 由 answer.js 给出，指向的都是真实注册过的路由。 -->
            <div v-if="msg.refs && msg.refs.length" class="ans-refs">
              <router-link
                v-for="r in msg.refs"
                :key="r.route"
                :to="r.route"
                class="ans-refs__link"
              >
                <el-icon><Position /></el-icon>{{ r.label }}
              </router-link>
            </div>

            <!-- 兜底回答原来是一段死路：甩一大段"我能答什么"的清单就没了。
                 这里把入口直接给成可点的按钮 —— 用户不必照着清单再打一遍字。
                 按钮和输入区上方那条"试试"用同一份 QUICK_ASKS，两处不会说法不一。 -->
            <div v-if="msg.isHelp" class="ans-suggest">
              <div class="ans-suggest__label">点这些直接问：</div>
              <div class="ans-suggest__btns">
                <el-button
                  v-for="q in QUICK_ASKS"
                  :key="q.text"
                  size="small"
                  plain
                  :disabled="busy && !streaming"
                  @click="quickAsk(q.text)"
                >{{ q.label }}</el-button>
              </div>
            </div>

            <!-- 回退/停止的如实说明。空串表示不必提示（浏览器预览、没什么可润色）。 -->
            <div v-if="msg.note" class="chat-msg__note">
              <el-icon><InfoFilled /></el-icon>{{ msg.note }}
            </div>

            <div class="chat-msg__foot">
              <div class="chat-msg__tools">
                <el-button link size="small" @click="copyAnswer(msg)">
                  <el-icon><DocumentCopy /></el-icon> 复制结论
                </el-button>
                <el-button link size="small" @click="toTask(msg)">
                  <el-icon><List /></el-icon> 转成待办
                </el-button>
              </div>
              <div class="chat-msg__time">{{ msg.time }}</div>
            </div>
          </div>

          <!-- 用户消息：还是原来那个单气泡 -->
          <div v-else class="chat-msg__content">
            <div class="chat-msg__text">{{ msg.content }}</div>
            <div class="chat-msg__time">{{ msg.time }}</div>
          </div>
        </div>

        <div v-if="busy && !streaming" class="chat-msg chat-msg--assistant">
          <div class="chat-msg__avatar">🤖</div>
          <div class="chat-msg__content">
            <div class="typing-indicator">
              <span></span><span></span><span></span>
            </div>
          </div>
        </div>
      </div>

      <!-- 常用问法：**常在**，不随会话消失。
           原来这几个按钮在欢迎块里（`v-if="!messages.length"`），用户一开口就永远找不到 ——
           而它们恰恰是"不知道该问什么"时唯一的入口，越用过越该留着。 -->
      <div class="chat-quick">
        <span class="chat-quick__label">试试：</span>
        <el-button
          v-for="q in QUICK_ASKS"
          :key="q.text"
          size="small"
          plain
          :disabled="busy && !streaming"
          @click="quickAsk(q.text)"
        >{{ q.label }}</el-button>
      </div>

      <!-- 输入区 -->
      <div class="chat-input">
        <!-- 只在**算权威结论**那一小段时间禁用输入（就一两百毫秒，加上模型写查询的几秒）。
             润色阶段不再锁输入：权威结论那时已经上屏了，用户拿着答案，却被最慢的本地模型
             按在原地等 —— 想追问一句只能干看着。见 sendMessage 里的接管处理。 -->
        <el-input
          v-model="inputText"
          type="textarea"
          :rows="2"
          placeholder="输入问题… (Ctrl+Enter 发送)"
          aria-label="给 AI 助手提问"
          @keydown="handleKeydown"
          :disabled="busy && !streaming"
        />
        <div class="chat-input__actions">
          <el-checkbox v-model="privacyMode" size="small">隐私模式（姓名脱敏）</el-checkbox>
          <div class="chat-input__buttons">
            <el-button v-if="streaming" type="warning" plain size="small" @click="stopNarration">
              <el-icon><CircleClose /></el-icon> 停止润色
            </el-button>
            <el-button
              type="primary"
              :disabled="!inputText.trim() || (busy && !streaming)"
              @click="sendMessage"
            >
              <el-icon><Promotion /></el-icon> 发送
            </el-button>
          </div>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { llmAvailable, llmStatus, llmCancel, llmListModels, llmGenerate } from '../utils/llmClient'
import { answerQuestion, assembleAnswer } from '../utils/ai/answer'
import { runModelQuery, buildQueryPrompt } from '../utils/ai/modelQuery'
import {
  isNarrationEnabled, setNarrationEnabled,
  narrateConclusionStream, narrateFallbackLabel
} from '../utils/ai/narrate'
import { typewriterHTML } from '../utils/typewriter'
import { toStoredMessages, loadMessages } from '../utils/ai/conversation'
import { today, uid } from '../utils/dates'
import { normalizeTask } from '../utils/normalize'

const store = useAppStore()

/**
 * 常用问法。**一处定义，两处使用**：输入区上方那条常在的"试试"，以及兜底回答里的按钮。
 * 拆成两份就会出现"清单里写了、按钮里没有"的不一致，而用户只看得见按钮。
 */
const QUICK_ASKS = [
  { label: '成绩分析', text: '班里的成绩情况怎么样' },
  { label: '考勤情况', text: '这个月考勤怎么样' },
  { label: '重点学生', text: '哪些学生需要重点关注' },
  { label: '心理关注', text: '有没有心理危机的学生' },
  { label: '逾期任务', text: '有多少待办任务逾期了' },
  { label: '工作总结', text: '生成一份本月的工作总结' }
]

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
  // 会话要等数据装载完才能读回来。initStore 是幂等的（第二次调用复用同一个在途 Promise），
  // App.vue 已经在启动时调过一次，这里等它就好 —— 不等就会读到一份还没填上内容的 store，
  // 表现为"切页回来会话没了"，而真因是读得太早。
  await store.initStore()
  restoreConversation()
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
/** 轮次序号。每次提问自增；被新提问接管的那一轮靠它认出"我已经不是最新的了"，
 *  不去动 busy/streaming 这些**共享**标志（见 sendMessage 的 finally）。 */
let turnSeq = 0

/* ───────────────── 会话落盘（E2）─────────────────────────
 * 存在 store.conversations 里 —— 那是 appStore 早就留好的位置：已经在
 * getSnapshot / restoreFromSnapshot / 备份 / 数据体检 里挂着，三层持久化
 * （IndexedDB → localStorage → 内存）全都不用重写。**不另起一份 localStorage**：
 * 那样它既进不了备份，也不会跟着"恢复出厂"一起清掉，是这个项目里最难查的一类残留。
 *
 * 安全前提（D5）：学生数据本来就整库落在本机，会话不引入新的外流面。
 * 但会话说到底是"用户随口打的字"，所以界面必须给得出**清空**（见 clearConversation）。
 */

/** 存/读的形状与边界都收在 utils/ai/conversation.js（纯函数，有单测）——
 *  这里只负责"什么时候存、存到哪儿"。 */
function persistConversation() {
  const stored = toStoredMessages(messages.value)
  store.conversations = [{
    id: 'main',
    title: (stored.find(m => m.role === 'user') || {}).content || 'AI 助手对话',
    updatedAt: Date.now(),
    messages: stored
  }]
  store.markDirty('conversations')
}

function restoreConversation() {
  if (messages.value.length) return
  const { messages: restored, nextId } = loadMessages(store.conversations)
  if (!restored.length) return
  messages.value = restored
  msgCounter = nextId
  scrollToBottom()
}

function clearConversation() {
  messages.value = []
  msgCounter = 0
  store.conversations = []
  store.markDirty('conversations')
  ElMessage.success('会话已清空')
}

/** 导出成 Markdown：给人看、也留着当工作痕迹（不含任何模型未校验的片段）。 */
function exportConversation() {
  const lines = ['# AI 助手对话', '', `导出时间：${new Date().toLocaleString('zh-CN')}`, '']
  for (const m of messages.value) {
    if (m.role === 'user') {
      lines.push(`## 问：${m.content}`, '')
      continue
    }
    lines.push('### 权威结论（本机数据算出）', '', m.authority || '', '')
    if (m.narration === 'done' && m.content) {
      lines.push('### 本地润色（仅供阅读）', '', m.content, '')
    }
    if (m.note) lines.push(`> ${m.note}`, '')
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `AI对话-${new Date().toISOString().slice(0, 10)}.md`
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * 复制。用 execCommand 兜底：`navigator.clipboard` 在非安全上下文里是 undefined，
 * 而这一页在生产里可能是 file:// 载入的 —— 不兜底就是"点了没反应"，还查不出原因。
 */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch (_) { /* 落到下面的兜底 */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch (_) {
    return false
  }
}

async function copyAnswer(msg) {
  const ok = await copyText(msg.authority || '')
  if (ok) ElMessage.success('已复制权威结论')
  else ElMessage.warning('复制失败，请手动选中复制')
}

/**
 * 把这条结论变成一条待办。**只写 tasks 集合**，且走 store 的 markDirty ——
 * 也就是和 Tasks.vue 手动新建走同一条持久化路径，不在这里另写盘。
 * 用 normalizeTask 生成记录，字段集与 Tasks.vue 的 mapCreate 完全一致。
 */
function toTask(msg) {
  const title = (msg.question || 'AI 助手结论').slice(0, 60)
  if (store.tasks.some(t => t.notes === msg.authority && t.title === title)) {
    ElMessage.info('这条已经转过待办了')
    return
  }
  store.tasks.push(normalizeTask({
    id: uid('task'),
    title,
    notes: msg.authority || '',
    dueDate: today(),
    priority: 'P1',
    status: 'todo',
    duty: '', source: '', classScope: ''
  }))
  store.markDirty('tasks')
  ElMessage.success('已加入待办任务')
}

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
  // 与 sendMessage 同一套判断：算权威结论时不受理，润色阶段可以（会被新提问接管）
  if (busy.value && !streaming.value) return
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
 * **丢弃已流出的片段。** 徐工在这里保留片段（"用户按停止就是想够了"），
 * 但它的自测区会同时标一句"未经校验"。本页不这么做：整条链路对用户的承诺是
 * "屏幕上任何模型产出的文字都过了数字校验"，而半截句子根本没法校验 —— 留着它就等于
 * 在这条承诺上开一个洞，且用户看不出哪句校验过、哪句没有。
 * 丢弃不构成损失：**权威结论那一块从提问那一刻起就没动过**，停止只影响下面那块润色。
 */
async function stopNarration() {
  stopped = true
  await llmCancel()
}

/** 兜底查询命中时挂在气泡下面的那行说明 */
const MODEL_QUERY_NOTE = '模型写了查询语句，数字仍由本机算出'

/**
 * 往气泡的说明行**追加**一句，不覆盖已有的。
 * 一个气泡可能同时要说好几件事（模型写了查询 / 含姓名不润色 / 润色回退），
 * 覆盖式的赋值会让先说的那句无声消失。
 */
function addNote(msg, text) {
  if (!text) return
  msg.note = [msg.note, text].filter(Boolean).join('；')
}

/**
 * 意图表答不出来时的兜底：让本地模型把问题写成一条结构化查询。
 *
 * **只在这一种情况下走** —— 调用方只在 answerQuestion 落回 help 之后才调它。
 * 能确定性回答的绝不交给模型，这是三道防线里的第一道（另两道在
 * utils/ai/modelQuery.js：schema 校验挡住没登记的集合/字段，执行层与自检把
 * 空结果、算不出来的、结构不变量被破坏的如实说出来）。
 * 任一环节不过就返回 null，界面照旧展示内置的 help —— 不编一句话糊弄过去。
 *
 * 模型没就绪时**不试**：冷启动一次要好几秒，为一个大概率的"查不了"让用户干等，
 * 不如立刻把"我能回答什么"给他。预热由 App.vue 负责，就绪后自然开始生效。
 * 这里的 refreshStatus 是因为本页的 llmState 只在挂载和每次提问后刷新，
 * 而预热是别处发起的 —— 不查一下会拿着一份过期的状态做判断。
 *
 * @param {string}   question 用户原话
 * @param {string[]} history  最近的用户提问（**只有用户打的字**，不含任何回答正文）。
 *   给模型是为了让它看懂"那考勤呢"这类指代 —— 意图层是无状态的，接不住省略句。
 *   安全上不引入新的口子：原话本来就整句进提示词，历史提问也是同一类东西；
 *   回答正文（可能含学生姓名）**一条都不送**。
 */
async function tryModelQuery(question, history = []) {
  if (!llmAvailable() || noModel.value) return null
  await refreshStatus()
  if (llmState.value !== 'ready' && llmState.value !== 'generating') return null

  let raw
  try {
    const r = await llmGenerate(buildQueryPrompt(question, history))
    if (!r || !r.ok || !r.text) return null
    raw = r.text
  } catch (_) {
    return null
  }

  const q = runModelQuery(raw, store, { maskNames: privacyMode.value })
  if (!q.ok) return null
  // 走**同一个装配口**：text / plain / numbers 的派生与
  // "带姓名的结论不许进叙述层"那条闸门都由 assembleAnswer 保证，不另起一份。
  return assembleAnswer('modelQuery', '本地模型查询', q)
}

async function sendMessage() {
  const text = inputText.value.trim()
  if (!text) return
  // **算权威结论**那一小段不受理新问题（几十毫秒，外加模型写查询的几秒）：那一段还没有
  // 任何东西上屏，插一条进去只会让两条回答交叉。润色阶段受理 —— 答案已经在用户手上了。
  if (busy.value && !streaming.value) return

  const turn = ++turnSeq

  // 上一轮还在润色：用户没等它说完就问下一件事。先把上一轮收干净。
  // 半截输出必须丢掉，理由同 stopNarration —— 屏幕上任何模型产出的文字都该是
  // 整句、可校验的；留着半句就等于在"都校验过"这条承诺上开一个洞。
  // `await` 之前必须先自增 turnSeq，否则上一轮恢复执行时会以为自己还是最新的一轮。
  if (streaming.value) {
    stopped = true
    for (const m of messages.value) {
      if (m.role === 'assistant' && m.streaming) {
        m.streaming = false
        m.content = ''
        m.narration = 'fallback'
        addNote(m, '已开始新提问，上一轮的润色停止')
      }
    }
    await llmCancel()
  }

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
    // 出错也是"内置这一层"在说话，所以照样落在权威块里，不新造一种气泡形态
    messages.value.push({
      id: ++msgCounter,
      role: 'assistant',
      authority: `抱歉，统计出错了：${err.message}`,
      content: '',
      time: getTimeStr(),
      narration: 'none',
      note: ''
    })
    busy.value = false
    persistConversation()
    scrollToBottom()
    return
  }

  // ② 意图表覆盖不到（落回 help）才请本地模型写一条查询。
  //    这一步在权威块成型**之前**，因为它产出的是权威块本身 —— 数字由 modelQuery
  //    在本机算，模型只决定"查什么"，不产生任何数字。
  let viaModel = false
  if (answer.id === 'help') {
    // 多轮上下文只给到**这一层**（见 tryModelQuery 的说明）。取最近三条用户提问，
    // 不含刚 push 进去的这一条，也不含任何回答正文 —— 只送用户自己打的字。
    const history = messages.value
      .filter(m => m.role === 'user')
      .slice(-4, -1)
      .map(m => m.content)
    const qa = await tryModelQuery(text, history)
    if (qa) {
      answer = qa
      viaModel = true
    }
  }

  // **必须 reactive()**：push 进 ref 数组的是原始对象，而本地这个 msg 变量一直指着那份原始对象 ——
  // 直接改它不触发更新，只会在别的 ref（busy/streaming）恰好同轮变化时"顺带"重渲染出来，
  // 看着能用，其实是碰运气。包成响应式后，本地变量就是模板 v-for 读到的那一个代理。
  const msg = reactive({
    id: ++msgCounter,
    role: 'assistant',
    /** 权威结论：本机算出来的那一份，打字机上屏。**只被写一次，此后永不改动。** */
    authority: '',
    /** 本地润色的结果（流式累加）。与 authority 并列展示，不覆盖它。 */
    content: '',
    streaming: false,
    time: getTimeStr(),
    answer,
    narration: 'none',
    // 这一条是回答哪个问题的。转成待办时要用（标题取自它），
    // 会话读回来后它也能让历史气泡说清自己是答哪一句的。
    question: text,
    // 结论对应的页面入口。从 answer 上摘下来单独存：答案对象里还有 plain/numbers
    // 这些叙述层用的中间物，没必要跟着消息一起落盘。
    refs: (answer.refs || []).slice(),
    /** 兜底回答。模板据此把"点这些直接问"的按钮渲染出来（E4）。 */
    isHelp: answer.id === 'help',
    // 查法是模型想的、数字是本机算的，这件事要说出来 —— 否则用户会以为
    // 整句都是模型答的，对下面那块"润色"的信任度也会跟着错位
    note: viaModel ? MODEL_QUERY_NOTE : ''
  })
  messages.value.push(msg)

  try {
    // ① 规则层先上屏（打字机）。用户在这里就已经拿到正确答案了。
    //    typewriterHTML 只认 `.content` 这一个字段，所以给它一个只写 authority 的替身 ——
    //    这样打字机的实现不用为了"两块文字"改一行。
    await typewriterHTML({
      get content() { return msg.authority },
      set content(v) { msg.authority = v }
    }, answer.text, {
      charDelay: 14,
      maxTypedChars: 160,
      scrollToBottom
    })

    // ② 这一条结论带真实姓名 —— 按设计不送进叙述层（normalizeNarrated 的序号清洗
    //    规则会误伤姓名密集文本），如实说明原因。
    if (!answer.narratable) {
      msg.narration = 'skipped'
      addNote(msg, answer.containsNames ? '该结论含学生姓名，不送本地模型，直接展示内置结论' : '')
      return
    }

    // 到此为止都是"算权威结论"阶段，新提问进不来（见 sendMessage 开头的判断），
    // 所以这里必然还是最新一轮。真正的接管只可能发生在下面的润色阶段。

    // ③ 叙述层：把规则层结论改写成人话，流式显示在权威结论**下方**
    streaming.value = true
    msg.streaming = true
    let acc = ''
    const r = await narrateConclusionStream(answer.plain, {
      onChunk: (t) => { acc += t; msg.content = acc; scrollToBottom() }
    })

    // 这一轮已经被新提问接管（用户没等说完就问下一件）。收尾由**接管的那个新轮**
    // 做过了：半截输出已丢弃、note 已写。这里再动一次只会把新轮的显示改坏 ——
    // 尤其别去碰 busy/streaming，那是共享标志，动了就把新轮的状态抹平。
    if (turn !== turnSeq) return

    if (r.mode === 'local') {
      msg.content = r.text
      msg.narration = 'done'
    } else if (stopped) {
      // 用户按了停止：丢弃半截输出（理由见 stopNarration）。权威结论一直在，不受影响。
      msg.content = ''
      msg.narration = 'fallback'
      addNote(msg, '已停止润色')
    } else {
      msg.content = ''
      msg.narration = 'fallback'
      addNote(msg, narrateFallbackLabel(r.reason))
    }
  } catch (err) {
    // 叙述层任何意外都不能让用户失去已经算出来的答案 —— 权威块压根没被这次异常碰过
    msg.content = ''
    msg.narration = 'fallback'
    addNote(msg, `本地润色出错，已显示内置结论（${err.message}）`)
  } finally {
    msg.streaming = false
    // 只由**最新一轮**复位共享标志。被接管的旧轮走到这里时，新轮可能已经 busy=true、
    // 正在打字机上屏了 —— 旧轮若无条件清零，输入框会突然解锁、打字机指示器消失。
    if (turn === turnSeq) {
      streaming.value = false
      busy.value = false
    }
    persistConversation()
    scrollToBottom()
  }

  // 这段可能刚把模型加载起来（或加载失败），徽标要跟上真实状态
  if (turn === turnSeq) await refreshStatus()
}
</script>

<style scoped>
.ai-view { max-width: 900px; margin: 0 auto; }

/* el-card / el-input / 禁用按钮的底色取自 Element Plus 的 --el-fill-color-*（默认纯白）。
   这里把聊天卡片用到的三个变量显式接回项目令牌，让输入区和气泡在浅色下是 #fafafa
   而不是刺眼的正白、在深色下跟着卡片走。 */
.chat-card {
  --el-card-bg-color: var(--card);
  --el-fill-color-blank: var(--card-2);
  --el-fill-color-light: var(--card-2);
  height: calc(100vh - 180px); display: flex; flex-direction: column;
}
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
.chat-msg--assistant .chat-msg__text { background: var(--card-2, #fafafa); color: var(--text-1); }

/* —— 回答的两块：权威结论在上、润色在下，**永远同时在场** ——
   分开排版不是为了好看，是要让"哪份算数"在视觉上不言自明：权威块有一条实心左边线，
   润色块是灰底虚边，扫一眼就能分出主次。颜色也配合：权威块用正文色，润色块退一档。
   只有最下面那块收左下的圆角（气泡"尾巴"指向头像），所以用 :has() 判断下面还有没有润色块 ——
   Electron 44 的 Chromium 远高于 :has() 所需的版本，这里不需要降级写法。 */
.ans-block { margin-bottom: 8px; }
.ans-block--polish .chat-msg__text,
.ans-block--authority:not(:has(+ .ans-block--polish)) .chat-msg__text { border-bottom-left-radius: 4px; }
.ans-block--authority .chat-msg__text { border-left: 3px solid var(--accent); }
.ans-block--polish .chat-msg__text--polish {
  background: var(--bg-sunken); border: 1px dashed var(--line); color: var(--text-2);
}
.ans-label {
  display: flex; align-items: center; gap: 4px; margin-bottom: 4px;
  font-size: 11px; font-weight: 600; color: var(--text-3);
}
.ans-block--authority .ans-label { color: var(--accent); }
.ans-label__hint { font-weight: 400; color: var(--text-mute); }

.chat-msg__note {
  display: inline-flex; align-items: center; gap: 4px; margin-top: 6px;
  font-size: 12px; color: var(--text-3); line-height: 1.5;
}
.chat-msg__foot {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; margin-top: 4px;
}
.chat-msg__time { font-size: 11px; color: var(--text-mute); }
.chat-msg--user .chat-msg__time { text-align: right; }
/* 复制/转待办：平时淡一档，悬停才变清楚 —— 它们不是每条都要用的东西，
   但需要的时候得在那儿（E6）。 */
.chat-msg__tools { display: flex; align-items: center; gap: 2px; }
.chat-msg__tools :deep(.el-button) { font-size: 12px; height: auto; padding: 2px 4px; color: var(--text-3); }
.chat-msg__tools :deep(.el-button:hover) { color: var(--accent); }

/* 结论对应的页面入口 */
.ans-refs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.ans-refs__link {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 3px 10px; border-radius: 999px; font-size: 12px;
  background: var(--accent-soft); color: var(--accent);
  border: 1px solid var(--accent-line);
  text-decoration: none; transition: background 0.15s var(--ease);
}
.ans-refs__link:hover { background: var(--accent-line); }

/* 兜底回答里的"点这些直接问" */
.ans-suggest { margin-top: 8px; padding: 10px 12px; border-radius: var(--r-sm); background: var(--card-2, #fafafa); }
.ans-suggest__label { font-size: 12px; color: var(--text-3); margin-bottom: 6px; }
.ans-suggest__btns { display: flex; flex-wrap: wrap; gap: 6px; }

/* 输入区上方的常驻快捷入口 */
.chat-quick {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
  padding: 10px 12px 0; border-top: 1px solid var(--line);
}
.chat-quick__label { font-size: 12px; color: var(--text-3); }

/* 纯 CSS keyframes 是不尊重 prefers-reduced-motion 的（typewriter.js 里那套尊重）。
   这一处只在"等第一层答案"的极短窗口内出现，保留动画，
   但补上媒体查询，让系统设了"减少动态效果"的用户看到的是一句静态文案。 */
/* 这个指示器原来靠 .chat-msg__text 拿到气泡底色，现在助手气泡改成了 .ans-block，
   底色得自己带 —— 否则等待第一层答案的那两秒里，屏幕上只有三个点悬在空中。 */
.typing-indicator {
  display: flex; gap: 4px; padding: 14px 18px;
  border-radius: 12px; border-bottom-left-radius: 4px;
  background: var(--card-2, #fafafa);
}
.typing-indicator span { width: 6px; height: 6px; border-radius: 50%; background: var(--text-mute); animation: typing 1.4s infinite; }
.typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
.typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
@keyframes typing { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) {
  .typing-indicator span { animation: none; opacity: 0.6; }
  .chat-welcome, .chat-msg { animation: none; }
}

/* 分隔线由上面那条常驻的快捷入口带（.chat-quick），这里不再画第二条，
   否则输入区上方会出现两条挨着的横线。 */
.chat-input { padding: 12px; }
.chat-input :deep(.el-textarea__inner) { resize: none; }
.chat-input__actions { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
.chat-input__buttons { display: flex; align-items: center; gap: 8px; }
</style>
