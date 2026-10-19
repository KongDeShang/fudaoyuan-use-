/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * AI 会话：**一份状态，两处界面**。
 *
 * ── 为什么抽出来 ────────────────────────────────────────────────
 * 聊天本来长在 views/Ai.vue 里。第 2 刀加了"悬浮入口 + 抽屉面板"之后，同一个会话
 * 要在两个地方显示（AI 助手页、任意页面右下角的抽屉）。如果各自持一份 messages/busy，
 * 就会出现这个项目里最难查的一类 bug：抽屉里问了三个问题，切到 AI 页一看是空的；
 * 或者两边同时"发送中"，打字机分别往两个数组里写。
 *
 * 所以状态与流程**只此一份**，两个界面组件都只是它的视图。这里的模块级 ref 就是单例，
 * 不需要 Pinia —— 它没有任何"每个 store 一份"的语义，是纯粹的应用级单例。
 *
 * ── 这一层管什么 ────────────────────────────────────────────────
 * · 会话消息、输入框、busy、本地模型状态的**唯一真相**
 * · 一次提问的完整流程（规则层 → 模型兜底层 → 打字机上屏 → 落盘）
 * · 会话的读回/清空/导出，以及「继续写」这类对同一条回答的续接
 * 不管界面：滚动位置由调用方传进来（两个界面各有各的滚动容器）。
 *
 * ── 与答案层（answer.js）的边界 ─────────────────────────────────
 * 这里不认识任何业务口径，也不认识路由。页面上下文由调用方按当前路由取好、
 * 以 `suggest` 的形式传进来（见 utils/ai/pageContext.js）—— 于是这一层在
 * 浏览器预览、抽屉、AI 页三种处境下行为一致。
 */

import { ref, reactive, computed } from 'vue'
import { aiDockOpenRequest, requestAiDock } from './dockBus'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { llmAvailable, llmStatus, llmListModels, llmGenerate, llmCancel } from '../llmClient'
import { tryRagAnswer } from './rag'
import { answerQuestion, assembleAnswer, maskName } from './answer'
import { tierGapKind, tierGapLines, tierGapRemedy } from './answerBuilders'
import { runModelQuery, buildQueryPrompt } from './modelQuery'
import { buildPlanPrompt, parsePlan, reconcileEntities, validatePlan, executePlan } from './planning'
import { runAgentAnswer, reconcileWithRuleAnswer } from './agentBridge'
import { agentAutoTier } from './agentRunner'
// 复杂问题判定（阶段 3）："值不值得让模型真想一遍"的闸门 + 第二份底稿的核对
import { detectComplexity } from './complexity'
import { extractQueryFilters } from './queryFilters'
import { candidatesFor } from './readTools'

// （曾经这里有个 COMPLEX_MAX_STEPS = 4：复查发现它会把 8B（strong）的 8 步砍成 4，已删。）

import { traceForAnswer, formatAgentTrace, TRACE_STEP_MS } from './agentTrace'
// 长期记忆与前情摘要（第 4 期 4c）：记忆是用户自己说过的事，摘要是更早轮次的问句
import { readMemory, writeMemory, memoryLines } from './memory'
import { absorbTurn } from './memoryExtract'
import { buildEarlierDigest } from './sessionSummary'
// 演示模式脱敏（第 6 期）：复制结论是「离开界面」的一条路，也要走同一份打码
import { demoNamesOf, maskTextForDemo } from '../demoMask'
import { typewriterHTML } from '../typewriter'
import { warmUpLocalModel } from './warmup'
import { displayText } from './answerLayout'
import {
  toStoredMessages, loadMessages, loadSessions, upsertStoredSession,
  filterSessions, sessionMeta, sessionTitle, MAX_MESSAGES
} from './conversation'
import { toDateStr } from '../dates'
import { detectWriteIntent, expandWriteIntent } from './writeTools'
import { narrateConclusion, narrateFallbackLabel, isNarrationEnabled } from './narrate'
import { expandCsvCard } from './moduleExport'
import { proposeWrite, confirmWrite, cancelWrite, isPending, expireOrphanWrites, rollbackWriteByProposal } from './writeConfirm'
import { contextLines } from './contextResolution'
import { analyzeRoles, roleClarificationFor } from './roleResolver'
import { beginAiTurn } from './aiTelemetry'
import { ROUTES, routeQuestion } from './router'
import { createTurnBudget } from './latencyBudget'
import { progressFromEvent } from './progress'
import { FAILURE_CODES, failureFor, inferFailureCode } from './failureReason'
import { buildFailureGuide } from './failureGuide'
import { isRejectingSuggestion, planConversation, renderReply } from './conversationDirector'
import { applyExpressionPolicy } from './expressionDensity'
import { answerLengthInstruction, getAnswerLength } from './answerLength'

/* ────────────────────────────── 状态 ────────────────────────────── */

export const messages = ref([])
export const inputText = ref('')
/**
 * 当前工作上下文（班级 / 学期 / 学生 / 页面）。由界面在挂载与路由变化时写入，
 * 指代消解和模型上下文都读这一份；不落盘。
 */
export const aiContext = reactive({
  className: '',
  semesterLabel: '',
  studentId: '',
  studentName: '',
  page: ''
})
export function setAiContext(patch = {}) {
  for (const key of ['className', 'semesterLabel', 'studentId', 'studentName', 'page']) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) aiContext[key] = String(patch[key] || '')
  }
}
/** 上一轮任务（问题 + 结论摘要），用于「继续上次那件事」。 */
export const lastTask = ref(null)
/** 一次提问从"算"到"上屏"的全过程是否还在进行（期间禁用输入） */
export const busy = ref(false)
/**
 * 本轮正处在等待的哪一段：`idle` | `local-data`（查本机数据 / 结论上屏）| `model`（本地模型兜底）。
 * 只用来挑一句等待文案，不参与任何流程分支 —— 流程仍以 busy / generating / turnSeq 为准。
 */
export const waitPhase = ref('idle')
/** 本轮开始时刻（毫秒时间戳）。界面用它判断"模型是不是已经加载太久了"。 */
export const busySince = ref(0)
/**
 * 思考过程**流式**缓冲（批次 3a）：模型还在想的时候，把 Qwen3 的思考段实时累积
 * 到这里，忙态气泡就能"边想边显示"，而不是等整段生成完才把「深度思考」折叠面板
 * 摆出来。只是过程展示，不参与任何 guard / 校验，也不落盘。
 */
export const liveThinking = ref('')
/**
 * 回答正文**流式**缓冲（批次 3b）：自由问答 / RAG 单次生成时，模型吐出的字实时
 * 累积到这里，忙态气泡里先看到它长出来；生成结束、护栏核对通过后，最终消息
 * 再以干净文本定型。它只是"生成中"的临时展示，不落盘、不参与任何校验结论。
 */
export const liveAnswer = ref('')
/** 当前真实工具步骤（只存标签，不存工具返回正文）。 */
export const liveProgress = ref(null)
/** 一个档位都没装（首启的常态 —— 安装包不随包带模型）：界面上把"有些复杂问题为什么答不了"直接说出来 */
export const noModel = ref(false)

/**
 * 引擎状态：idle|loading|ready|generating|failed|unavailable
 * 徽标文案刻意**不出现"在线/离线"**：这是本地模型的状态，与联网无关，
 * 而离线安装包的用户对"在线"两个字非常敏感。说清楚它是哪一层在干活即可。
 */
export const llmState = ref('unavailable')

/**
 * 本机**当前加载**的模型档位 id（light/plus/strong），'' = 还不知道。
 *
 * 为什么要单独留一份：兜底话术要分清"你装的模型太小"与"你的档位不够" ——
 * 前者去下载就能解决，后者要升级（见 answerBuilders.tierGapRemedy）。
 * 这个值来自 `llm:status` 的 `currentTierId`，**与 `llmState` 同一次 IPC 拿回来**，
 * 所以多存这一个字段不增加任何往返（原先它被丢掉了）。
 */
export const llmTierId = ref('')

export const llmTag = computed(() => {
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

export async function refreshStatus() {
  try {
    const st = await llmStatus()
    llmState.value = st.state
    // 顺手记下"当前是哪一档模型"：与 state 同一次 IPC，零额外成本。
    // 拿不到时保持原值（不要清空：一次瞬时失败会让兜底话术退回"升级"那句老话）。
    if (st && st.currentTierId) llmTierId.value = st.currentTierId
  } catch (_) { /* 浏览器模式等场景，保持 unavailable 即可 */ }
}

/**
 * 重算"到底有没有装模型"（noModel）。**不挂在 refreshStatus 里**：状态刷新会走
 * 热路径（每次提问都来一遍），而 llmListModels 的档位扫描开销再小也不该跟着刷；
 * 更关键的是会污染"模型就绪但该轮按 noModel 短路"的判定（tests/tierGapWiring）。
 * 只在模型列表可能变化的地方显式调：模型面板下载完成/删除、AI 助手面板挂载。
 */
export async function refreshModelPresence() {
  if (!llmAvailable()) return
  try {
    const lm = await llmListModels()
    noModel.value = !(lm && lm.ok && (lm.tiers || []).some(t => t.installed))
  } catch (_) { noModel.value = false }
}

let msgCounter = 0
/** 轮次序号。每次提问自增；异步兜底（模型写查询）回来时靠它认出"我已经不是最新的了"。 */
let turnSeq = 0

/* ───────────────────────── 停止生成（面板上那一个按钮） ─────────────────────────
 *
 * 一次提问会先后经过**三种**"用户要等"的环节，而它们的中止方式**不一样**，
 * 所以不能只做一件事就管这个按钮叫「停止」：
 *
 *   ① 模型规划/查询（模型层，秒级）：主进程真在跑 llama —— 只能 `llmCancel()`
 *      去中止它。取消后这一层返回 null，**规则层那份答案本来就已算好**，
 *      于是降级展示内置结论，不会出现"停了就什么都没有"。
 *   ② 打字机上屏（约 2 秒）：结论**已经算完了**，中止的唯一含义是"别一个字一个字
 *      敲了，整段拿出来"。所以这里给的是 AbortSignal —— typewriter 收到 abort 会把
 *      剩下的内容一次填完（见 typewriter.js 的 flushRest），**不是丢掉这段结论**。
 *      点了停止之后，后面每一个字立刻出现；从用户视角这就是"停止"该有的样子。
 *   ③ 本地润色（叙述层，秒级）：与 ① 同一个引擎，同样靠 `llmCancel()` 中止；
 *      回退原因由 narrate 给成 `aborted`，气泡里如实写一句"已停止本地改写"，
 *      而不是继续转圈或者假装润色完成。
 *
 * ①②共用一个控制器：控制器在提问**一开始**就建好（不是等打字机才建），
 * 这样"模型还在想的时候就点停止"也能被记住 —— 那份答案回到界面时按 signal.aborted
 * 直接整段上屏，不再演一遍打字机。
 */
let typingAbort = null

/**
 * 现在有没有"正在生成"的东西。面板据此决定要不要画那个「停止」按钮：
 * 提问从头到尾（含模型规划、打字机上屏）算生成，本地润色也算 —— 后者虽然不挡
 * 输入框，但用户在气泡里看着"正在用本地模型润色…"，理应能把它停掉。
 *
 * 润色那一半直接扫消息列表（`narration === 'running'` 就是界面上那个转圈的
 * 判据），不另存一份"谁在润色"—— 两份状态迟早分家，而分家的样子是
 * "转圈还在、停止按钮没了"。
 */
export const generating = computed(() =>
  busy.value || messages.value.some(m => m && m.narration === 'running')
)

/**
 * 用户按了「停止」。**尽力而为，且如实回报**：
 *
 * @returns {Promise<{typing:boolean, cancelled:boolean}>}
 *   `typing`    —— 中止了这一轮的结论上屏（剩下的字会直接整段显示）
 *   `cancelled` —— 主进程那边**确实**中止了一次进行中的生成
 *   两个都是 false 表示这一下没停到任何东西（界面据此说一句，而不是假装停了）。
 */
export async function stopGenerating() {
  // ① 打字机/上屏：先做，它是同步的、看得见的 —— 点下去字就该全部出来
  const typing = !!typingAbort
  if (typingAbort) {
    try { typingAbort.abort() } catch (_) { /* 已经中止过也不算错 */ }
  }
  // ② 模型侧：规划/查询与本地润色共用同一个引擎。llmCancel 会等这一轮真的退栈
  //    再回话（见主进程 abortActiveGeneration），所以"停止后立刻再问"不会撞上并发守卫。
  //    返回值可信：只有在途真有一轮生成时它才是 true（已结束的生成不算取消）。
  let cancelled
  try { cancelled = await llmCancel() } catch (_) { cancelled = false }
  return { typing, cancelled: !!cancelled }
}

/* ────────────────────────────── 初始化 ────────────────────────────── */

/**
 * 装载会话。**幂等**：AI 页和抽屉都会在挂载时调它，只有一个能真正跑起来。
 *
 * 会话要等数据装载完才能读回来。initStore 是幂等的（第二次调用复用同一个在途 Promise），
 * App.vue 已经在启动时调过一次，这里等它就好 —— 不等就会读到一份还没填上内容的 store，
 * 表现为"切页回来会话没了"，而真因是读得太早。
 */
let initPromise = null
export function initSession() {
  if (!initPromise) initPromise = doInit()
  return initPromise
}

async function doInit() {
  const store = useAppStore()
  await store.initStore()
  restoreConversation()
  await refreshStatus()
  // 预热搬到这里（J4）：**首次打开 AI 时**才加载模型 —— 不用 AI 的人不再为
  // 4B/8B 常驻内存买单；warmup 内部只跑一次，且受「润色」开关闸门管。
  warmUpLocalModel()
  // 再查一下"到底有没有装模型"，好在界面上把"有些复杂问题为什么答不了"
  // 直接说出来，而不是让用户自己猜。
  await refreshModelPresence()
}

/* ───────────────── 会话落盘（E2）─────────────────────────
 * 存在 store.conversations 里 —— 那是 appStore 早就留好的位置：已经在
 * getSnapshot / restoreFromSnapshot / 备份 / 数据体检 里挂着，三层持久化
 * （IndexedDB → localStorage → 内存）全都不用重写。**不另起一份 localStorage**：
 * 那样它既进不了备份，也不会跟着"恢复出厂"一起清掉，是这个项目里最难查的一类残留。
 *
 * 安全前提（D5）：学生数据本来就整库落在本机，会话不引入新的外流面。
 * 但会话说到底是"用户随口打的字"，所以界面必须给得出**清空**（见 clearConversation）。
 *
 * ── 多会话 ────────────────────────────────────────────────────
 * `store.conversations` 里放**全部**会话；`messages.value` 只放**当前这一个**会话
 * 的正文。不把"所有会话的正文"都摊在内存里，是因为两个界面（AI 页、抽屉）
 * 都只渲染当前这一个 —— 摊开就等于每次渲染搬 20 个会话的全部气泡。
 *
 * 于是"当前是哪一个"这件事必须**只由 activeSessionId 说了算**：切换会话 =
 * 先把当前这条存回去（`persistConversation`），再把目标那条读进 messages。
 * 这一步错了的表现是"切过去看到的是上一个会话的内容"，而数字全都正常。
 */

/** 当前会话的 id（空会话也有 id，只是还没落盘 —— 见 newSession） */
export const activeSessionId = ref(null)

/**
 * 列表要用的一串元信息：先按关键词筛，再**只取列表需要的字段**。
 *
 * 两件事都必须做，且顺序不能反：
 *   · 先筛 —— `filterSessions` 要读 messages 正文（"那次问宿舍的"只有正文里有）；
 *   · 再瘦身 —— `sessionMeta` 丢掉 messages。带着正文就是在每次渲染时搬
 *     20 个会话的全部气泡，而列表一个字都不显示。
 */
function metaList(arr, query) {
  const list = (Array.isArray(arr) ? arr : []).filter(s => s && typeof s === 'object')
  return filterSessions(list, query)
    .map(sessionMeta)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 会话列表（只有元信息，不含正文）。刻意从 store 现算而不是另存一份状态：
 *  两份状态一旦分叉，列表里显示的时间/条数就和点进去看到的东西对不上。 */
export const sessionList = computed(() => {
  const store = useAppStore()
  return metaList(store.conversations, '')
})

/** 按关键词筛会话（标题或任一条消息正文）。列表里的搜索框用它。 */
export function searchSessions(query) {
  const store = useAppStore()
  return metaList(store.conversations, query)
}

/** 当前会话的标题（列表里的那一行、以及"新建会话"后要显示的名字） */
export const activeTitle = computed(() => {
  const cur = sessionList.value.find(s => s.id === activeSessionId.value)
  return cur ? cur.title : sessionTitle(messages.value)
})

/** 当前会话被截断过吗（丢了最早的若干条）—— 界面上要写出来，不能只说"就这些" */
export const activeTruncated = computed(() => {
  const cur = sessionList.value.find(s => s.id === activeSessionId.value)
  return !!(cur && cur.truncated)
})

const newSessionId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/**
 * 存当前会话。
 *
 * 只覆盖**当前这一条**，其余会话原样带着走 —— 这一点是整个多会话的地基：
 * 若在这里"只写当前会话"（早期实现就是 `store.conversations = [当前]`），
 * 切一次会话就会把别的会话全删掉，而界面上看起来一切正常（列表里本来就
 * 只剩你在看的那一条，直到下次启动才发现别的都没了）。
 */
/**
 * 把当前会话的 id 定下来。首条消息出生时还没有会话 id，而写提案要记牢
 * "我属于哪个会话"（会话之间消息 id 会重号，光有 msgId 判不准）。
 */
function ensureActiveSession() {
  if (!activeSessionId.value) activeSessionId.value = newSessionId()
  return activeSessionId.value
}

/**
 * 让确认队列跟消息对齐：把已经被删掉/清空/截断掉的提案标成「已失效」。
 *
 * 队列是模块级单例，不跟着消息走 —— 不主动对齐，队列里会长期躺着
 * 已经没有任何卡片能点到的「待确认」项。判据是「会话 + 消息 id 都还在」：
 * 单看 msgId 不行，各会话的编号是各数各的。
 */
export function syncWriteQueue() {
  const store = useAppStore()
  const convs = Array.isArray(store.conversations) ? store.conversations : []
  return expireOrphanWrites((w) => {
    const s = convs.find(x => x && x.id === w.sessionId)
    if (!s) return false
    const list = Array.isArray(s.messages) ? s.messages : []
    return list.some(m => Number(m.id) === Number(w.msgId))
  })
}

export function persistConversation() {
  const store = useAppStore()
  const stored = toStoredMessages(messages.value)
  // 「丢了最早的若干条」只按真正的上限判：toStoredMessages 也会滤掉形状不对的消息，
  // 但那批是我们自己写出来的，不该拿来吓用户
  const truncated = messages.value.length > MAX_MESSAGES
  const prev = (Array.isArray(store.conversations) ? store.conversations : [])
    .find(s => s && s.id === activeSessionId.value)
  const lastAssistant = [...messages.value].reverse()
    .find(m => m && m.role === 'assistant' && (m.authority || m.question))
  if (lastAssistant) {
    lastTask.value = {
      question: String(lastAssistant.question || '').slice(0, 200),
      summary: summarizeAnswer(lastAssistant).slice(0, 240),
      at: Date.now()
    }
  }
  const rec = {
    id: activeSessionId.value || newSessionId(),
    title: sessionTitle(stored),
    createdAt: (prev && prev.createdAt) || Date.now(),
    updatedAt: Date.now(),
    // 截断是**粘性**的：这一条一旦丢过消息就永远标着 ——
    // 否则聊满 200 条后删掉几条，标记会莫名其妙消失，而丢字是找不回来的
    truncated: truncated || !!(prev && prev.truncated),
    context: { ...aiContext },
    lastTask: lastTask.value,
    messages: stored
  }
  if (!activeSessionId.value) activeSessionId.value = rec.id
  store.conversations = upsertStoredSession(store.conversations, rec, activeSessionId.value)
  store.markDirty('conversations')
  // 落盘之后顺手对一次队列：消息被截断丢掉的确认卡，在这里就已经不存在了
  syncWriteQueue()
}

export function restoreConversation() {
  if (messages.value.length) return
  const store = useAppStore()
  const { sessions, activeId } = loadSessions(store.conversations)
  if (!sessions.length) return
  const cur = sessions.find(s => s.id === activeId) || sessions[0]
  messages.value = cur.messages
  msgCounter = loadMessages([{ messages: cur.messages }]).nextId
  activeSessionId.value = cur.id
  if (cur.context) setAiContext(cur.context)
  lastTask.value = cur.lastTask || null
}

/**
 * 开一个新会话。旧的先存好（不然刚问完就点"新建"，那几句会跟着消失）。
 *
 * 新会话**先不落盘**：没说过话的会话存下来，下次启动列表里会多一行点开是空的。
 * 第一句话发出后 persistConversation 会把它写进去（那时它才有标题）。
 */
export function newSession() {
  if (busy.value) return
  persistConversation()
  messages.value = []
  msgCounter = 0
  activeSessionId.value = newSessionId()
  inputText.value = ''
  lastTask.value = null
  aiContext.studentId = ''
  aiContext.studentName = ''
}

/**
 * 切到另一个会话：先把当前这条存好，再把目标读进来。
 *
 * 读完最后调的那次 `persistConversation` 不是多余的 —— 它负责**把"当前是哪一个"
 * 写进记录**（`upsertStoredSession` 会给这一条打上 `active`）。少了它，用户切到 B
 * 会话什么也没说就关掉窗口，下次启动会停在 A 上（磁盘上 `active` 还指着 A）。
 */
export function openSession(id) {
  if (busy.value || !id || id === activeSessionId.value) return
  persistConversation()
  const store = useAppStore()
  const list = Array.isArray(store.conversations) ? store.conversations : []
  const target = list.find(s => s && s.id === id)
  if (!target) return
  const { messages: restored, nextId } = loadMessages([target])
  messages.value = restored
  msgCounter = nextId
  activeSessionId.value = id
  if (target.context) setAiContext(target.context)
  lastTask.value = target.lastTask || null
  // 切过去也算"用过"：列表按最近使用排序，不更新的话刚打开的会话仍排在下面。
  // persistConversation 里的 upsert 会顺手刷新 updatedAt，这里不必再手动改一遍。
  persistConversation()
}

/** 删一个会话。删的是当前这个时，落到最近用过的另一个（没有就回到空白） */
export function deleteSession(id) {
  if (busy.value || !id) return
  const store = useAppStore()
  const rest = (Array.isArray(store.conversations) ? store.conversations : [])
    .filter(s => s && s.id !== id)
  store.conversations = rest
  store.markDirty('conversations')
  // 先对一次队列：被删的那个会话里的待确认提案，此刻已经没有卡片能点到它了。
  // 放在 return 之前 —— 删的不是当前会话时下面会直接返回，那条路同样要清
  syncWriteQueue()
  if (id !== activeSessionId.value) return
  const next = rest.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]
  if (next) {
    const { messages: restored, nextId } = loadMessages([next])
    messages.value = restored
    msgCounter = nextId
    activeSessionId.value = next.id
    if (next.context) setAiContext(next.context)
    lastTask.value = next.lastTask || null
    persistConversation() // 把 active 指到这一条上
  } else {
    messages.value = []
    msgCounter = 0
    activeSessionId.value = newSessionId()
  }
}

/**
 * 「清空本会话」按钮：清掉**当前这一个**会话（其余会话一个字都不动 ——
 * 全部会话的清理走列表里逐个删）。
 *
 * 落盘之后"清空"就成了**不可撤销**的删除，所以先确认再动手。确认放在这里而不是
 * 两个界面各写一遍：两处界面共用这一个入口，谁多写一句、谁少问一次，
 * 表现是"同一个按钮在抽屉里有确认、在整页里没有"。
 */
export async function clearConversation() {
  try {
    await ElMessageBox.confirm(
      '确定清空当前会话吗？清空后无法恢复（其它会话不受影响）。',
      '清空会话',
      { type: 'warning', confirmButtonText: '清空', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 取消
  }
  const store = useAppStore()
  const id = activeSessionId.value
  if (id) {
    store.conversations = (Array.isArray(store.conversations) ? store.conversations : [])
      .filter(s => s && s.id !== id)
    store.markDirty('conversations')
  }
  messages.value = []
  msgCounter = 0
  activeSessionId.value = newSessionId()
  // 清空 = 把这个会话连同它上面的确认卡一起删掉：队列里对应的待确认项没有
  // 归属了，在这里标失效，别留一堆点不到的「待确认」躺在队列里
  syncWriteQueue()
  ElMessage.success('本会话已清空')
}

/** 导出成 Markdown：给人看、也留着当工作痕迹（不含任何模型未校验的片段）。 */
export function exportConversation() {
  const lines = ['# AI 助手对话', '', `导出时间：${new Date().toLocaleString('zh-CN')}`, '']
  for (const m of messages.value) {
    if (m.role === 'user') {
      lines.push(`## 问：${m.content}`, '')
      continue
    }
    lines.push('### 权威结论（本机数据算出）', '', m.authority || '', '')
    if (m.note) lines.push(`> ${m.note}`, '')
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  // 文件名用**本地**日期。原先写的是 `new Date().toISOString().slice(0,10)` ——
  // 那是 UTC：东八区 00:00–08:00 导出的文件名会比本地日期**早一天**
  // （实测：本地 2026-10-12 00:30 导出得到 `AI对话-2026-10-11.md`）。
  // 这正是 utils/dates.js 文件头明令禁止的写法，同项目 backupIpc / preUpdateBackup
  // 都专门写过"不能用 toISOString，会算成前一天"。与正文那句本地时间保持一致。
  a.download = `AI对话-${toDateStr(new Date())}.md`
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * 把对话**回滚到某一条为止**：保留这一条及其之前，其后的全部删掉。
 *
 * 与「清空」是两回事：清空是整条会话不要了；回滚是"我改主意了，从这个回答
 * 之后重新问" —— 保留的结论仍可复制/看报告，后面没用的整段消失。
 * 只在**助手消息**上给入口（见 AiChatPanel）：回滚到一条"问句"会把它的回答
 * 一起删掉，留下一句没人答的问题。
 *
 * 会先确认：被删掉的后续消息与尚未确认的写提案都找不回来。生成中不受理
 * （打字机还在往"将要被删掉"的那条消息上写字，删了会留半截）。
 *
 * @param {number|string} msgId 保留到哪一条（含这一条）
 * @returns {Promise<{ok:boolean, reason?:string}>}
 */
export async function rollbackTo(msgId) {
  if (busy.value) return { ok: false, reason: '回答正在生成，稍等片刻再回滚' }
  const idx = messages.value.findIndex(m => m && Number(m.id) === Number(msgId))
  if (idx < 0) return { ok: false, reason: '这条消息已不在会话里' }
  if (idx === messages.value.length - 1) return { ok: false, reason: '这已经是最后一条，没有可回滚的内容' }
  try {
    await ElMessageBox.confirm(
      '确定把对话回滚到这里吗？这条之后的内容（含尚未确认的写入提案）将被删除，无法恢复。',
      '回滚对话',
      { type: 'warning', confirmButtonText: '回滚', cancelButtonText: '取消' }
    )
  } catch (_) {
    return { ok: false, reason: 'cancelled' }
  }
  messages.value = messages.value.slice(0, idx + 1)
  persistConversation()
  // 被删掉的那几条消息上若有待确认提案，队列里已经没有卡片能点它 —— 标失效
  syncWriteQueue()
  ElMessage.success('已回滚到这里，可以从这条继续问')
  return { ok: true }
}

/**
 * 复制。用 execCommand 兜底：`navigator.clipboard` 在非安全上下文里是 undefined，
 * 而这一页在生产里可能是 file:// 载入的 —— 不兜底就是"点了没反应"，还查不出原因。
 */
export async function copyText(text) {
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

export async function copyAnswer(msg) {
  // 演示模式（第 6 期）：复制按钮本身就是一个出口 —— 屏幕上打了码、剪贴板里是明文，
  // 那这个开关等于没做。这里复制**打码后的那份**。
  const store = useAppStore()
  const demoNames = demoNamesOf(store)
  const copied = applyExpressionPolicy(msg.authority || '', { density: 'off' })
  const text = demoNames.length ? maskTextForDemo(copied, demoNames) : copied
  const ok = await copyText(text)
  if (ok) ElMessage.success('已复制')
  else ElMessage.warning('复制失败，请手动选中复制')
}

/**
 * 报告页要画的卡片：把消息里的卡片过一次「该现生成的就现生成」。
 *
 * 目前只有一种需要展开：模块导出的 csv 卡片 —— 它只记了模块 id 与行数
 * （CSV 正文没进消息，否则整库写盘会被几百 KB 一份的导出撑坏，见 moduleExport
 * 的 csvCard）。展开失败时**不是丢掉卡片**，而是换成一张写明原因的文本卡片：
 * 报告页上少一块而没有任何解释，等于把"完整内容见报告页"那句话变成假话。
 *
 * 放在这里而不是组件里，因为要读 store —— 组件不直接碰 store（同 copyAnswer）。
 */
export function materializeReportCards(cards) {
  const list = Array.isArray(cards) ? cards : []
  if (!list.some(c => c && c.kind === 'csv')) return list
  const store = useAppStore()
  return list.map(c => (c && c.kind === 'csv' ? expandCsvCard(store, c) : c))
}

export function getTimeStr() {
  return new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

/* ────────────────────────────── 提问 ────────────────────────────── */

/** 兜底查询命中时挂在气泡下面的那行说明 */
// 答案下面的说明句**已撤**（"像人一样说话"专项）：三句原本都是"模型做了什么、
// 本机算什么"的工程说明，摆在回答下方像免责声明。数字仍然全部来自本机（铁律没变），
// 只是不再逐条印在用户眼前。
/**
 * "人话"可以占**主位**的最低档位（AI 助手人话化专项）。
 *
 * 主位的判据其实是"**这一段过了核对没有**"：走到调换那一步的人话，已经过完叙述层那三道
 * 校验（数字 / 形状 / 实体）—— 没改数字、没编人，才轮得到它当正文。
 * 档位下限只是**兜底**：0.5B（basic）实测会把并列句的意思改反，所以不放开；
 * 4B（plus）与 8B（strong）放开。这个常量是留给**实测后调**的（见交互改进建议 §十二）。
 */
const HUMAN_PRIMARY_TIERS = ['plus', 'strong']
function humanPrimaryTier (tierId) {
  return HUMAN_PRIMARY_TIERS.includes(String(tierId || ''))
}

const MODEL_QUERY_NOTE = ''

/**
 * Agent（多步工具）那条路的说明（阶段 2 复查补上）。
 *
 * 原先它**借用**的是上面那句 MODEL_QUERY_NOTE —— 徽标写着「本地模型思考 · 多步工具」，
 * 底下却写"模型写了查询语句"，两句话说的不是一回事（那条路根本没有"写查询语句"这一步）。
 * 同一屏里两个说法打架，用户只能猜哪个是真的。
 */
const MODEL_AGENT_NOTE = ''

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
 * 这里的 refreshStatus 是因为 llmState 只在挂载和每次提问后刷新，
 * 而预热是别处发起的 —— 不查一下会拿着一份过期的状态做判断。
 *
 * @param {string}   question 用户原话
 * @param {string[]} history  近三轮对话摘要（模块 J：`问：…` / `答：…` 配对，
 *   回答正文截断到 120 字 —— 模型要靠它看懂"那他的成绩呢"这类指代）。
 *   安全上不引入新的口子：原话本来就整句进提示词，历史里也不含完整隐私正文。
 */
/**
 * 压缩一条回答正文为上下文摘要：取前 120 字、压成一行。
 *
 * 结论在消息的 **`authority`** 上。这里原来读的是 `text` / `lines` —— 那是
 * **答案对象**（answer.js 产出、chatSession 里那个临时变量 `answer`）的字段，
 * 消息上从来没有过这两个字段；而 `answer` 又不在落盘白名单里，会话一读回来就更没有了。
 * 后果是每一轮历史都退化成光秃秃一个 `答：`，模型永远拿不到上一句结论 ——
 * 「那他的成绩呢」里的"他"于是无从指代。屏幕上看不出来：气泡里的结论好好的，
 * 模型只是答得莫名其妙，而这条链路上没有任何一处会报错。
 */
function summarizeAnswer(msg) {
  // authority 优先；text/lines 是历史的写法，留着只为读得懂旧数据，不是活路径
  let text = String(msg?.authority || msg?.text || '')
  if (!text && Array.isArray(msg?.lines)) text = msg.lines.join('')
  text = text.replace(/\s+/g, ' ').trim()
  return text.length > 120 ? text.slice(0, 120) + '…' : text
}

/**
 * 组装发给模型的近三轮对话历史（模块 J）。
 * 返回形如 `问：xxx` / `答：yyy` 的字符串数组，一问一答配成一轮，
 * 最多取最近 3 轮（6 条）；不含当前正要回答的那条问题。
 */
/**
 * 把这一轮吸收进长期记忆（第 4 期 4c）。
 *
 * 只在**真的有新东西**时写 settings：settings 是立即落盘的集合（见 appStore 的
 * SAVE_SYNC_PARTS），每轮都写一次纯属浪费。
 *
 * @returns {boolean} 是否写入了
 */
function absorbIntoMemory(question, shape, page) {
  const store = useAppStore()
  const before = readMemory(store.settings)
  const after = absorbTurn(before, { question, store, shape, page }, Date.now())
  if (JSON.stringify(after.items) === JSON.stringify(before.items)) return false
  store.settings = writeMemory(store.settings, after)
  store.markDirty('settings')
  return true
}

export function buildTurnHistory(messages) {
  const list = Array.isArray(messages) ? messages : []
  const turnLines = []
  for (let i = list.length - 2; i >= 0; i -= 1) {
    const m = list[i]
    if (m?.role === 'user') {
      turnLines.unshift(`问：${String(m.content || '')}`)
    } else if (m?.role === 'assistant' || m?.role === 'model') {
      turnLines.unshift(`答：${summarizeAnswer(m)}`)
    }
    if (turnLines.length >= 6) break
  }
  return turnLines
}

export async function tryModelQuery(question, history = []) {
  const store = useAppStore()
  if (!llmAvailable() || noModel.value) return null
  await refreshStatus()
  if (llmState.value !== 'ready' && llmState.value !== 'generating') return null

  let raw
  try {
    const r = await llmGenerate(buildQueryPrompt(question, history), { mode: 'structured' })
    if (!r || !r.ok || !r.text) return null
    raw = r.text
  } catch (_) {
    return null
  }

  const q = runModelQuery(raw, store)
  if (!q.ok) return null
  // 走**同一个装配口**：text / plain / numbers 的派生与
  // "带姓名的结论不许进叙述层"那条闸门都由 assembleAnswer 保证，不另起一份。
  return assembleAnswer('modelQuery', '本地模型查询', q)
}

/* ──────────────────────────── 自由对话（2.3.1）─────────────────────────────
 * 规则层接不住、数据查询也接不住（都是 help）时，如果这句话**不是数据问题**
 * （没点名、没含数据语境词），就让本地模型直接聊 —— 用现成的 `qa` 模式
 * （llmEngine 的 QA_SYSTEM_PROMPT + maxTokens 放宽到 1536），把模型放回
 * "直接回答问题的助手"身份，而不是被叙述提示压着只能吐几句润色。
 *
 * 两条护栏（宁可答不了，也不编数据）：
 *   ① 答案里出现**学生名册里的名字** → 回退（模型不许编学生的事）；
 *   ② 答案同时含**数字 + 数据语境词** → 疑似在报本机数据 → 回退。
 * 常识性回答（"学分绩点怎么算"里出现 60 分这类）不含数据语境词，放行。
 *
 * 与 tryModelQuery 同一契约：任一环节不过返回 null，调用方接着走 help，不硬答。
 * 开关沿用「AI 思考」（agentPriorityEnabled）—— 不新增设置项；
 * 档位只放 4B/8B（0.5B 只会简单句，聊不好，与 HUMAN_PRIMARY_TIERS 同口径）。
 */
const CASUAL_CHAT_TIERS = ['plus', 'strong']
/** 问句含这些词 → 当数据问题处理，不让模型自由发挥（模型没有本机数据，答了就是编）。
 *  只放"查询钩子"与**精确的域词/记录词**，不放"学生/谈话/成绩"这类单字：
 *  「怎么和学生谈话更有技巧」是方法论问句，不该被"学生""谈话"误伤；而
 *  「这个月考勤怎么样」「有几个党员」这类真查询，靠"本月/几个/记录"等钩子接住。 */
const DATA_CONTEXT_RE = /本月|这个月|最近|上学期|这学期|有多少|多少个|几个|几次|多少名|多少人|人数|名单|统计|记录|情况|成绩|考勤|预警|违纪|处分|评优|资助|贫困|党员|团员|宿舍|住宿|请假|竞赛|家长|回访|班会|心理|档案|旷课|迟到|毕业|去向|待办|任务|谈话记录|查一下|查查|帮我查/

/**
 * 写作/方法类请求的窄特征（批次 9）。
 *
 * 用户要的是"帮我写一段家长沟通话术"这类**不依赖本机数据**的回答；
 * 回答里出现真实姓名（"先肯定张伟的优点"）是正常写作，不是编造学生事实。
 * 只认明确的写作动作，不认"建议/看法"这类宽词 —— 后者很容易又滑回
 * "我觉得丁一最近状态不错"这种对真实学生的断言，那种仍然该拒绝。
 */
const WRITING_HINT_RE = /帮我写|帮我拟|帮我改|怎么写|如何写|起草|拟一份|写一份|写个|开场白|话术|沟通要点|谈话提纲|发言稿|通知模板|总结模板/
/**
 * “怎么做”类方法问题：即使句子里带“宿舍 / 家长 / 迟到”这类数据词，
 * 它问的也是做法，不是查数。这类问题应该让模型给一般方法，而不是落回
 * “本机没有这类记录 / 当前模型答不了”。
 *
 * 只认“怎么/如何 + 动作”这种明确结构，不认“张伟最近怎么样”这类数据问句。
 */
const METHOD_QUESTION_RE = /(?:怎么|如何|怎样|该怎么|应该怎么|要不要|能不能).{0,20}(?:处理|管|带|沟通|谈话|谈心|引导|帮助|开导|调解|安排|组织|安抚|回应|写|拟|做|说|开口|谈|聊|办|提高|提升|改善|避免|预防|应对|辅导|帮扶)/

/** 入口轻判据：点名学生（名字在名册里）或含数据语境词 → 不走自由对话 */
export function looksCasualChat(question, students = []) {
  const s = String(question || '').trim()
  if (!s) return false
  const list = Array.isArray(students) ? students : []
  const names = [...new Set(list.map(x => x && x.name).filter(n => n && n.length >= 2))]
  const classes = [...new Set(list.map(x => x && x.class).filter(Boolean).map(String))]
  const writing = WRITING_HINT_RE.test(s)
  const method = METHOD_QUESTION_RE.test(s)
  for (const n of names) {
    // 写作类请求里出现学生姓名是正常的，出口护栏会脱敏；
    // 其他提到具体学生的问题仍按数据问题处理。
    if (s.includes(n) && !writing) return false
  }
  // 具体班级范围内的“怎么做”仍可能是班级管理问题，不让模型凭空补班级事实；
  // 写作类不受此限。
  if (!writing && classes.some(c => s.includes(c))) return false
  if (writing || method) return true
  if (DATA_CONTEXT_RE.test(s)) return false
  return true
}

/**
 * 8B 的简单闲聊先走快速模式。
 *
 * 8B 带思考时，一条普通概念/沟通问题在 CPU 上常要十几秒；而这类问题并不需要
 * 多步推理。只有“短、没有写作或分析要求”的问题才走快速模式，复杂问题仍保留
 * 思考过程。快速模式若仍答不出，调用方会再用正常模式重试一次。
 *
 * @param {string} question
 * @param {string} tierId
 */
export function prefersFastAnswer(question, tierId) {
  const q = String(question || '').trim()
  if (!q) return false
  const tier = String(tierId || '')
  // 8B 的思考模式在 CPU 上常要 30–60 秒，且开放式写作仍可能只思考不吐正文。
  // 自由对话这条路的共同点是“不依赖本机数据、也不需要多步工具”，快速模式
  // 已经能给出可用的回答；真正需要多步推理的复杂问题走的是 Agent/规划路径，
  // 不会进到这里。因此 8B 的自由对话统一先走快速模式，失败再回思考模式。
  if (tier === 'strong') return true
  // 4B 实测不能走 `/no_think`：短句会几乎立刻返回空串（连“你好”也不出字）。
  // 它仍保留思考模式，失败时再用带“直接给成品”的思考重试。
  if (tier === 'plus') return false
  return false
}

/**
 * 自由对话出口护栏（批次 9 细化）。
 *
 * 两条底线：
 *   ① **姓名 + 数据语境 + 数字** → 整段拒绝（模型在报/编本机学生数据）；
 *   ② 其余提到真实姓名的：只有**明确的写作/话术请求**才放行，并把姓名脱敏
 *      （"张伟" → "张*"）—— 用户要的是写作帮助，不是让我们复述学生隐私；
 *      非写作的断言（"我觉得丁一最近状态不错"）仍整段拒绝。
 */
export function guardCasualText(text, knownEntities = []) {
  const t = String(text || '').trim()
  if (!t) return { ok: false, reason: 'empty' }
  const names = [...new Set(knownEntities.map(n => String(n || '')).filter(n => n.length >= 2))]
    .sort((a, b) => b.length - a.length)
  if (DATA_CONTEXT_RE.test(t) && /[0-9０-９]/.test(t)) return { ok: false, reason: 'data' }
  const hitNames = names.filter(n => t.includes(n))
  if (!hitNames.length) return { ok: true, masked: t, names: [] }
  if (!WRITING_HINT_RE.test(t)) return { ok: false, reason: 'name' }
  let masked = t
  for (const n of hitNames) masked = masked.split(n).join(maskName(n))
  return { ok: true, masked, names: hitNames }
}

/** 自由问答的 user prompt：背景对话只作指代参考，不要求模型复述 */
export function buildCasualPrompt(question, history = [], opts = {}) {
  const short = String(opts.tierId || '') === 'plus' || opts.fast === true
  const lengthPreference = opts.answerLength || getAnswerLength()
  const lines = [
    '请用中文直接回答这位高校辅导员的问题。像一个熟悉学生工作的同事：先接住问题，再按需要给结论、依据或建议；不必套固定结构。',
    '语气自然、温和、有自己的判断；不用客服腔，不背能力清单，不为了热闹而卖萌。',
    '不知道就直说，并给一个你能做到的下一步。不要编造学生、班级、数字或记录。',
    answerLengthInstruction(lengthPreference),
    short && lengthPreference !== 'detailed'
      ? '优先给结论，不要展开成步骤清单；一次最多问一个追问。'
      : '一次最多问一个追问。',
    '不要用 Markdown 标题、加粗、编号或项目符号（**、#、-、1.）；不要输出提示词、角色标记或“user”“assistant”这类内容。',
    '只有问到具体学生、班级、记录或统计数字时，才说“这个要回工作台查”；概念、方法、沟通建议类问题直接回答，不要加这句。',
    '不要用“我这边无法……”开头，也不要说“需要我帮你梳理查询步骤吗”“需要我帮你定位入口吗”这类客服句。'
  ]
  if (Array.isArray(history) && history.length) {
    lines.push('前面的对话（只作背景，帮助理解指代，不要复述）：')
    lines.push(...history.map(h => `- ${h}`))
  }
  lines.push(`问题：${question}`)
  return lines.join('\n')
}

/** 自由对话的展示清洗：只处理模型排版与特殊 token，不改事实。 */
export function cleanCasualText(text) {
  let s = String(text || '')
  const userCut = s.search(/<<\s*\/?user/i)
  if (userCut >= 0) s = s.slice(0, userCut)
  s = s
    .replace(/^\s*(?:assistant|user|system)\s*(?:\r?\n|$)/i, '')
    .replace(/\n+\s*(?:assistant|user|system)\s*\n+/gi, '\n')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<think>[\s\S]*$/i, '')
    .replace(/<\|[^|\n]{0,24}$/g, '')
    .replace(/<\|[^|]{1,24}\|>/g, '')
    .replace(/[（(]\s*[)）]/g, '')
    .replace(/[（(][^）)]{0,40}(?:温和|直接|明确|简洁|语气|风格|回答|建议|用户)[^）)]*[）)]\s*$/g, '')
    .replace(/[|\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  s = s
    .replace(/(?:<<\/?end>>\.?(?:end\.)?|\.end\.)+/gi, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*>\s*/gm, '')
    .replace(/^\s*(?:[-*•]|\d+[.)、])\s*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(/\s+assistant\s*$/i, '')
    .replace(/[<>]+$/g, '')
  return /^assistant$/i.test(s) ? '' : s
}

/**
 * 模型输出是否已经退化到“不能当回答看”。
 *
 * 4B/8B 在少部分问法上会只吐一个 `user` / `assistant`、一段特殊 token，
 * 或者只留几个标点。这些不是“短回答”，直接上屏会让用户以为助手坏了。
 * 判据刻意保守：只有明显不像正文的才拦截，正常的两字回答（如“你好”）放行。
 *
 * @param {string} text
 */
export function isDegenerateModelText(text) {
  const s = String(text || '').trim()
  if (!s) return true
  const withoutThink = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (!withoutThink) return true
  if (/^(?:assistant|user|system|human|bot|模型|助手)$/i.test(withoutThink)) return true
  if (/^(?:<\|[^>]*\|>|<<[^>]*>>|[.。!！?？,，;；:：|\s]+)$/.test(withoutThink)) return true
  const visible = withoutThink.replace(/<[^>]*>/g, '').replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '')
  return visible.length < 2
}

/**
 * 自由对话里模型偶尔会把“回工作台查”当成万能结尾，连“什么是学分绩点”
 * 这种概念问题也加上。这里只清理**自由对话**这一条路：句子里没有具体对象
 * 的裸跳转直接去掉；如果去掉后没有正文了，调用方会按空回答处理。
 *
 * @param {string} text
 */
export function stripCasualRedirect(text) {
  return String(text || '')
    .replace(/(?:如果|若|需要|如需)[^。！？\n]{0,30}(?:可以|可)?回工作台查[^。！？\n]*[。！？]?/g, '')
    .replace(/(?:可以|可)回工作台查[^。！？\n]*[。！？]?/g, '')
    .replace(/(?:这个|这些|具体数据|具体信息)?(?:要|需要)回工作台查[，,。！？!?]?\s*/g, '')
    .replace(/建议你先?(?:去)?工作台查[^。！？\n]*[。！？]?/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * 模型偶尔会在半句话上停住（尤其写作类请求）：`…计划。如果涉及具体学生情况，`
 * 这不是“短”，而是没说完。这里只裁掉最后一个不完整的分句，保留前面完整的话；
 * 不补齐、不猜测，避免为了好看而改事实。
 *
 * @param {string} text
 */
export function trimIncompleteTail(text) {
  const s = String(text || '').trim()
  if (!s || !/[，,、：:；;]$/.test(s)) return s
  const cut = Math.max(
    s.lastIndexOf('。'), s.lastIndexOf('！'), s.lastIndexOf('？'),
    s.lastIndexOf('!'), s.lastIndexOf('?'), s.lastIndexOf('\n')
  )
  return cut >= 0 ? s.slice(0, cut + 1).trim() : s.replace(/[，,、：:；;]+$/, '').trim()
}

/**
 * 收掉两类“没说完”的尾巴：
 *   · 末尾有左括号却没有右括号（4B 常见：`（如果需要具体计算方式…可以再问。`）；
 *   · 前面已有完整句子，末尾又挂了一个没有标点的半句（`…建立信任感。遇到具体学生情况`）。
 *
 * 只裁不补，避免为了让句子好看而替模型编内容。
 *
 * @param {string} text
 */
export function trimUnclosedTail(text) {
  let s = String(text || '').trim()
  const open = Math.max(s.lastIndexOf('（'), s.lastIndexOf('('))
  const close = Math.max(s.lastIndexOf('）'), s.lastIndexOf(')'))
  if (open > close && open > 0) {
    const before = s.slice(0, open).trim()
    if (before) s = before
  }
  if (s && !/[。！？!?）」”』]$/.test(s)) {
    const cut = Math.max(
      s.lastIndexOf('。'), s.lastIndexOf('！'), s.lastIndexOf('？'),
      s.lastIndexOf('!'), s.lastIndexOf('?'), s.lastIndexOf('\n')
    )
    if (cut >= 0) {
      const tail = s.slice(cut + 1).trim()
      if (tail.length <= 40 && /^(?:遇到|如果|需要|比如|所以|但|不过|另外|以及|并|和|或|再|然后)/.test(tail)) {
        s = s.slice(0, cut + 1).trim()
      }
    }
  }
  return s
}

/**
 * 4B 在长思考后偶尔会进入复读：同一句（或两句一组）循环十几次，
 * 末尾再吐一串“（）（）”。这类输出会原样占满气泡，看起来像坏了。
 *
 * 这里做的是**展示层去重**，不改任何事实：
 *   · 去掉只剩括号/标点的碎块；
 *   · 同一句第 2 次出现就丢掉（保留第一次）；
 *   · 1–4 句为一组、连续重复 3 组以上的，只保留第一组；
 *   · 超长且 8 字片段唯一率过低时，截到前 300 字内的最后一个完整句。
 *
 * 正常回答里的“先听、再问、再建议”这种递进不会被误删，因为它们是不同的句子。
 *
 * @param {string} text
 */
export function trimDegenerateRepetition(text) {
  let s = String(text || '').replace(/[\u200b-\u200f\u202a-\u202e]/g, '')
  if (!s.trim()) return ''
  const parts = (s.match(/[^。！？!?\n]+[。！？!?]?|\n+/g) || [])
    .map(p => p.trim())
    .filter(Boolean)
  const visible = p => p.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '')
  const key = p => p.replace(/\s+/g, '').replace(/[“”"'`]/g, '')

  // ① 只剩括号/标点的碎块直接去掉
  const kept = []
  for (const p of parts) {
    const v = visible(p)
    if (!v && /[（）()[{}<>《》\]]/.test(p)) continue
    kept.push(p)
  }

  // ② 1–4 句为一组、连续重复 3 组的，只保留第一组
  let cutAt = kept.length
  outer:
  for (let i = 0; i < kept.length; i += 1) {
    for (let period = 1; period <= 4 && i + period * 3 <= kept.length; period += 1) {
      let same = true
      for (let round = 1; round < 3 && same; round += 1) {
        for (let j = 0; j < period; j += 1) {
          if (key(kept[i + j]) !== key(kept[i + round * period + j])) {
            same = false
            break
          }
        }
      }
      if (same) {
        cutAt = i + period
        break outer
      }
    }
  }
  if (cutAt < kept.length) kept.length = cutAt

  // ③ 同一句出现 2 次以上，只留第一次
  const seen = new Set()
  let out = kept.filter((p) => {
    const k = key(p)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  }).join('').trim()

  // ④ 超长且 8 字片段唯一率过低：截到前 300 字内的最后一个完整句
  if (out.length > 400) {
    const grams = []
    for (let i = 0; i + 8 <= out.length; i += 1) grams.push(out.slice(i, i + 8))
    const uniqueRatio = new Set(grams).size / Math.max(1, grams.length)
    if (uniqueRatio < 0.25) {
      const head = out.slice(0, 300)
      const cut = Math.max(
        head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'),
        head.lastIndexOf('!'), head.lastIndexOf('?'), head.lastIndexOf('\n')
      )
      out = cut >= 20 ? head.slice(0, cut + 1).trim() : head.trim()
    }
  }
  return out
}

/**
 * 4B 偶尔会把英文“自我盘算”写进正文：
 * `…先建立信任感。Okay, the user is asking about… Alright, that should cover…`
 * 这是思考段漏进回答段，不是给用户看的内容。只在“前面已有中文”时截断，
 * 避免误伤正常英文术语；中文之后的整段英文尾巴同样裁掉。
 *
 * @param {string} text
 */
export function stripModelMetaReasoning(text) {
  let s = String(text || '').trim()
  const meta = /(?:Okay|Alright|Sure|First|Second|Third|I need|I should|I will|I can|I'll|Let me|Let's|The user|We need|We should|Maybe|This is|It seems|Hmm)\b/i.exec(s)
  if (meta && meta.index > 0 && /[\u4e00-\u9fff]/.test(s.slice(0, meta.index))) {
    s = s.slice(0, meta.index).trim()
  }
  let lastCjk = -1
  for (let i = 0; i < s.length; i += 1) {
    if (/[\u4e00-\u9fff]/.test(s[i])) lastCjk = i
  }
  if (lastCjk > 0) {
    const tail = s.slice(lastCjk + 1)
    const letters = (tail.match(/[A-Za-z]/g) || []).length
    if (tail.length > 60 && letters > 40) {
      let end = lastCjk + 1
      while (end < s.length && /[。！？!?，,；;：:]/.test(s[end])) end += 1
      s = s.slice(0, end).trim()
    }
  }
  return s
}

/**
 * 一条回答最多留一个追问。多出来的“需要帮忙吗？”“要不要我再…”直接去掉；
 * 其余实质问题改成陈述句，避免连续追问把用户推回输入框。
 *
 * @param {string} text
 * @param {number} [max]
 */
export function limitFollowupQuestions(text, max = 1) {
  const s = String(text || '').trim()
  if (!s) return s
  const parts = (s.match(/[^。！？!?\n]+[。！？!?]?|\n+/g) || [])
    .map(p => p.trim())
    .filter(Boolean)
  let questions = 0
  const out = []
  for (const p of parts) {
    if (!/[？?]/.test(p)) {
      out.push(p)
      continue
    }
    questions += 1
    if (questions <= max) {
      out.push(p)
      continue
    }
    const clean = p.replace(/^[\s，,]+/, '')
    if (/^(?:需要|要不要|可以|是否|有没有|你觉得|你想|还需要|如果|要不)/.test(clean)) continue
    out.push(p.replace(/[？?]/g, '。'))
  }
  return out.join('').trim()
}

/**
 * 自由对话真的没答出来时，给用户一句“没组织好 + 可以怎么说”，
 * 而不是“当前模型档位不够，去下载更大的模型”。
 *
 * 4B 在少量开放式问法上会只思考、不吐正文；这不是用户的问题，也不该用
 * 升级模型来惩罚他。这里只承认这一次没答好，并给一个更具体的问法示范。
 */
export function casualFailureText() {
  return '这次没把回答组织好。你可以换一种更具体的问法。'
}

export function needsHistoryContext(question) {
  return /(上次|刚才|之前).{0,8}(那个事|那个人|说的|问的)|那个事|那个人/.test(String(question || ''))
}

export const CASUAL_RETRY_SUFFIX = '\n\n请直接给出最终成品，不要只输出思考过程。'

export async function tryCasualChat(question, history = [], onThinkingStream = null, onAnswerStream = null) {
  const store = useAppStore()
  if (!llmAvailable() || noModel.value) return null
  if (!agentPriorityEnabled()) return null
  await refreshStatus()
  if (llmState.value !== 'ready' && llmState.value !== 'generating') return null
  const tierId = await currentModelTierId()
  if (!CASUAL_CHAT_TIERS.includes(String(tierId || ''))) return null
  if (!looksCasualChat(question, store.students || [])) return null
  // “上次那个事 / 刚才那个人”没有历史时必须走规则层追问，不能让模型凭空补一段往事。
  if (needsHistoryContext(question)
      && (!Array.isArray(history) || history.length === 0)) {
    return null
  }

  let raw
  let thinking = ''
  let hitLimit
  const fastFirst = prefersFastAnswer(question, tierId)
  try {
    const r = await llmGenerate(buildCasualPrompt(question, history, {
      tierId,
      fast: fastFirst,
      answerLength: getAnswerLength()
    }), {
      mode: 'qa',
      // 8B 的简单闲聊先走快速模式；4B 与复杂问题仍先走思考模式。
      noThink: fastFirst,
      // v2.4：Qwen3 双段输出 —— 思考段累积（真实 reasoning），回答段照旧。
      // onThinking 与返回值 r.thinking 是同一份内容；这里只挂流式回调占位，
      // 后续"先出思考再出结论"的流式展示在面板层接它，本层用 r.thinking 落 trace。
      onThinking: fastFirst ? undefined : (t) => {
        if (!t) return
        thinking += t
        if (typeof onThinkingStream === 'function') onThinkingStream(t)
      },
      // 批次 3b：回答段增量实时交给界面（生成中的临时展示，最终仍以核对后的文本定型）
      onChunk: (t) => { if (t && typeof onAnswerStream === 'function') onAnswerStream(t) }
    })
    if (!r || !r.ok) return null
    raw = String(r.text || '').trim()
    thinking = r.thinking || thinking
    hitLimit = !!r.hitLimit
    // 4B/8B 在少量开放式/写作问法上会只思考、不吐正文，或只吐一个角色标记。
    // 只在这种“第一次不可用”时静默重试一次：第二次关闭思考段，
    // 既避免重复等一遍长思考，也把模型拉回“直接给成品”的路径。
    // 不重复流式过程，避免用户看到两段思考拼接。
    if (isDegenerateModelText(raw)) {
      const retry = await llmGenerate(buildCasualPrompt(`${question}${CASUAL_RETRY_SUFFIX}`, history, { tierId }), {
        mode: 'qa',
        // 重试统一回到思考模式：8B 快速模式失败时靠它兜底；
        // 4B 的快速模式本身不可用（实测直接空返回）。
        noThink: false
      })
      if (!retry || !retry.ok || !retry.text) return null
      raw = String(retry.text).trim()
      thinking = retry.thinking || thinking
      hitLimit = !!retry.hitLimit
    }
  } catch (_) {
    return null
  }
  if (isDegenerateModelText(raw)) return null
  const guard = guardCasualText(raw, (store.students || []).map(s => s && s.name).filter(Boolean))
  if (!guard.ok) return null
  // 写作类回答里允许出现真实姓名，但**上屏前脱敏**（批次 9）；随后只清排版。
  const cleaned = trimUnclosedTail(trimIncompleteTail(stripCasualRedirect(limitFollowupQuestions(
    stripModelMetaReasoning(trimDegenerateRepetition(cleanCasualText(guard.masked || raw)))
  ))))
  return {
    ...assembleAnswer('casualChat', '自由对话', {
      lines: cleaned.split('\n').map(s => s.trim()).filter(Boolean),
      refs: [],
      containsNames: false,
      narratable: false
    }),
    // 模型的真实思考过程（Qwen3 thinking 段，v2.4）。空串 = 模型没走思考（异常），
    // 调用方据此决定 trace 用什么兜底。
    thinking,
    // 回答被输出上限掐断（主进程按 stopReason === 'maxTokens' 报回）：气泡上给「继续写」
    truncated: hitLimit
  }
}

/** 续写 prompt：让模型接着上一段写，不重复已写内容、不加前缀说明 */
function buildContinuationPrompt(prev) {
  return [
    '请继续写完上面这段回答，直接接着写，不要重复已经写过的内容，不要加任何说明或前缀。',
    '上一段回答：',
    prev,
    '继续：'
  ].join('\n')
}

/**
 * 「继续写」：回答被输出上限掐断后，把上一段接进上下文再生成一次，拼回**同一条**消息。
 *
 * authority 在常规路径下“只写一次、永不改动”；这里是有意的例外 —— 续写就是
 * 继续写同一条，追加而不是另开一条（另开一条的话，“上一段 + 续写”在历史里断成两截）。
 * 追加后 shown 现算一份（与落盘读回同一套 displayText），id / 时间戳都不变。
 */
export async function continueMessage(msg) {
  if (!msg || !msg.truncated || busy.value) return
  if (!llmAvailable() || noModel.value) return
  busy.value = true
  waitPhase.value = 'model'
  try {
    const prev = String(msg.authority || msg.shown || '').trim()
    if (!prev) return
    const r = await llmGenerate(buildContinuationPrompt(prev), { mode: 'qa' })
    if (!r || !r.ok || !r.text) return
    const extra = String(r.text || '').trim()
    if (!extra) return
    msg.authority = `${prev}\n${extra}`
    msg.shown = displayText(msg.authority, msg.cards)
    msg.truncated = !!r.hitLimit
    persistConversation()
  } finally {
    busy.value = false
    waitPhase.value = 'idle'
  }
}

/** 兜底规划命中时挂在气泡下面的那行说明 */
const MODEL_PLAN_NOTE = ''

/**
 * 当前挡位是否带 `plan` 能力（plus 4B / strong 8B）。
 * 从 listModels 的 capabilities 如实读取 —— 挡位表怎么声明，这里就怎么用；
 * 0.5B（light）只有 narrate，不会走到规划层。
 */
export async function currentTierHasPlan() {
  try {
    const st = await llmStatus()
    if (!st || !st.currentTierId) return false
    const list = await llmListModels()
    /**
     * ⚠️ 字段名是 **`tiers`**，不是 `models`（见 llmEngine 的 listModels）。
     *
     * 这里原来写的是 `list.models` —— `Array.isArray(undefined)` 恒假，于是本函数
     * **永远返回 false**，`tryModelPlan` 在它后面直接 return null：
     * **4B/8B 的规划能力一次都没有执行过**。而档位卡还在宣称这两个档位
     * "能自行把问题拆成查询计划或写操作"，用户为此下了 2.3GB 的模型。
     *
     * 同一个文件 168 行读的正是 `.tiers`，所以这是一次纯粹的键名漂移；
     * 而两处测试的 mock 又都写成 `{ok:true, models: []}`，正好把这个错盖住了
     * （那两处 mock 已一并改成真实形状）。
     */
    if (!list || !list.ok || !Array.isArray(list.tiers)) return false
    const tier = list.tiers.find(m => m.id === st.currentTierId)
    return !!(tier && Array.isArray(tier.capabilities) && tier.capabilities.includes('plan'))
  } catch (_) {
    return false
  }
}

/** 当前**模型**档位 id（light / plus / strong）；问不到就是空串 */
export async function currentModelTierId() {
  try {
    const st = await llmStatus()
    return (st && st.currentTierId) || ''
  } catch (_) {
    return ''
  }
}

/**
 * 交给模型的**多轮上下文**：近三轮摘要 + 长期记忆 + 前情摘要。
 *
 * 抽成一个函数是因为有**两条路**要用它 —— 兜底那条（②b：规则答不了）与阶段的
 * Agent 优先（②c：规则答得出、但值得多想一遍）。同一段上下文抄两份，迟早分叉，
 * 而且分叉的表现是"两条路里模型看到的东西不一样"，最难查。
 */
function buildModelHistory() {
  const store = useAppStore()
  // 长期记忆（第 4 期 4c）：用户自己说过的事（常问班级/关注学生/常问主题…），
  // 行数与字数都有硬上限 —— 记忆会进**每一轮** prompt，无界等于每轮都在烧上下文。
  const memoryBlock = memoryLines(readMemory(store.settings))
  // 前情摘要（第 4 期 4c）：更早的轮次已经掉出上下文窗口，把它们的**问句**压成一行。
  // 只摘要问句、不摘要答句 —— 答句里的数字一旦被压缩就脱离口径
  // （模型会把孤立数字当成独立事实接着推理），见 sessionSummary 的文件头。
  const digest = buildEarlierDigest(messages.value)
  return [digest, ...contextLines(aiContext), ...memoryBlock, ...buildTurnHistory(messages.value)].filter(Boolean)
}

/**
 * 阶段 3 的灰度开关：设置页「Agent 优先 · 仅复杂问题」，**默认开**。
 *
 * 关掉即完全回到"规则保底"的老行为（复杂问题也直接秒回规则答案），
 * 便于和开了之后对比实测 —— 一个新路径要能一键关掉，否则出问题时只能回滚版本。
 */
function agentPriorityEnabled() {
  const store = useAppStore()
  return !!store.settings && store.settings.aiAgentPriority !== false
}

/**
 * Agent 兜底（第 3 期）：让模型分几步调用读工具，再据观察给出答案。
 *
 * 三道刹车在 agentLoop（步数 / 重复动作 / 观察预算），答案过双轨核对器（agentBridge），
 * 核对不过就交出**工具观察原文** —— 不会拿模型编的话糊弄人。
 *
 * 两层门都过了才跑：**档位**（增强档 4B / 强力档 8B 会自动尝试，轻量档 0.5B 不具备
 * 规划能力）与**引擎状态**（没就绪就别空转）。任一环节不过都返回 null，调用方接着往下走，
 * 与 tryModelPlan / tryModelQuery 的契约一致。
 */
/**
 * @param {string} question
 * @param {Array} [history] 多轮上下文（见 buildModelHistory）
 * @param {{complex?:boolean, onEvent?:Function|null}} [opts] complex 表示这是被判定器挑出来的复杂问题（阶段 3）：
 *   候选工具给全（比较/趋势要跨两个对象或跨时段，单域候选往往走不到）。
 *   **步数与观察预算都不动**：步数归 agentRunner 的 TIER_STEPS 管（4B 本来就是 5 步、
 *   8B 是 8 步，这里若按计划写死 4 反而是砍半）；观察预算 2000 字同理 —— 宽的是"能多换一把工具"，
 *   不是"能多塞数据"，上下文成本那一头不能跟着涨。
 */
export async function tryAgent(question, history = [], { complex = false, onEvent = null } = {}) {
  const store = useAppStore()
  if (!llmAvailable() || noModel.value) return null
  await refreshStatus()
  if (llmState.value !== 'ready' && llmState.value !== 'generating') return null
  const tierId = await currentModelTierId()
  if (!agentAutoTier(tierId)) return null

  const r = await runAgentAnswer({
    question,
    store,
    tier: tierId,
    // 数据里**全部**名字：用来抓「模型提到了工具没查过的人」
    knownEntities: (store.students || []).map(s => s && s.name).filter(Boolean),
    // 复杂问题（阶段 3）**只放宽候选工具**；简单问题一个参数都不传，行为与之前逐字相同。
    //
    // ⚠️ 步数不动 —— 这是复查逮到的自己的 bug：计划 §6.3 写的"步数上限对复杂问题放宽至 4"
    // 是按"默认 3 步"写的，而 agentRunner 的 `TIER_STEPS` 是 `{ plus: 5, strong: 8 }`：
    // **4B 与 8B 都能自动跑 Agent**（`agentAutoTier` 两档都放行），照计划写 `maxSteps: 4`
    // 等于把它们的思考预算**砍掉一半**，方向正好反。
    // 要调步数就调 TIER_STEPS 那一处（一个数与档位放在一起，不是散在调用点）。
    ...(complex ? { candidates: candidatesFor(question, { complex: true }) } : {}),
    ...(typeof onEvent === 'function' ? { onEvent } : {}),
    // 只在核对回滚时触发一次；预算由外层 budget.run 管，超时会取消。
    reflect: async (prompt) => {
      const rr = await llmGenerate(prompt, { mode: 'qa' })
      return rr && rr.ok ? String(rr.text || '') : ''
    }
  })
  if (!r || !r.ok || !Array.isArray(r.lines) || !r.lines.length) return null

  const lines = r.fallback
    ? ['（Agent 的总结与工具数据核对不一致，下面是工具查到的事实）', ...r.lines]
    : r.lines
  const answer = assembleAnswer('modelAgent', '本地模型 Agent', {
    lines,
    refs: [],
    containsNames: r.entities.length > 0,
    // 已经是模型写的散文，不需要再过一次叙述层（再过一遍只会多一次出错机会）
    narratable: false
  })
  // trace 给「推理过程面板」用：它是**过程**不是结论，不落盘（见 conversation.js 白名单）
  return { answer, steps: r.steps, fallback: r.fallback, level: r.level, trace: r.trace }
}

/**
 * 规划层兜底：让模型把问题翻成**行动计划**（查询链 / 写操作），再本机逐条执行。
 *
 * 调用时机与 tryModelQuery 相同（规则层落回 help 之后），但**先于** tryModelQuery：
 * 挡位带 plan 能力时，模型可以一次给出"查什么 + 顺手做什么"，比单条查询更贴近
 * 真实办公；执行链的每一环都有算法层护栏：
 *   parsePlan → reconcileEntities（实体对账，学生名以档案为准）
 *   → validatePlan（查询走 validateQuery、写工具必须已登记）
 *   → executePlan（查询 runModelQuery+自检；写 proposeWrite 入确认队列）
 *
 * 任一环节不过就返回 null —— 调用方接着走 tryModelQuery / 内置 help，不硬答。
 *
 * @returns {Promise<{answer:Object|null, writeItem:Object|null, lines:string[],
 *   corrected?:number}|null>}
 *   corrected 是模型写的实体名被档案纠正过的次数（AI 比对徽标用）；
 *   它一直在被返回，只是原先漏在类型外（同 answerBuilders 那批的老毛病）。
 */
export async function tryModelPlan(question, history = [], opts = {}) {
  const store = useAppStore()
  if (!llmAvailable() || noModel.value) return null
  await refreshStatus()
  if (llmState.value !== 'ready' && llmState.value !== 'generating') return null
  if (!(await currentTierHasPlan())) return null

  let raw
  try {
    const r = await llmGenerate(buildPlanPrompt(question, history), { mode: 'structured' })
    if (!r || !r.ok || !r.text) return null
    raw = r.text
  } catch (_) {
    return null
  }

  const parsed = parsePlan(raw)
  if (!parsed.ok) return null
  const rec = reconcileEntities(parsed.plan, store)
  if (!rec.ok) return null
  const valid = validatePlan(rec.plan, store)
  if (!valid.ok) return null
  const exec = executePlan(rec.plan, store, { msgId: opts.msgId })
  if (!exec.ok) return null

  let answer = null
  if (exec.lines && exec.lines.length) {
    answer = assembleAnswer('modelPlan', '本地模型规划', {
      lines: exec.lines,
      refs: exec.refs || [],
      containsNames: exec.containsNames,
      narratable: exec.narratable
    })
  }
  return { answer, writeItem: exec.writeItem || null, lines: exec.lines || [], corrected: rec.corrected || 0 }
}

/**
 * 用户点了确认卡上的「确认写入」。
 * 走 writeConfirm.confirmWrite（内部重新校验 → applyWrite → 日志），
 * 成功后把消息上的 writeProposal.status 同步成 done，并落盘 ——
 * 这样会话读回后历史气泡仍显示"已写入"。
 */
export async function confirmWriteProposal(msg, wp) {
  const prop = wp || (msg && msg.writeProposal)
  if (!prop || prop.status !== 'pending') return
  const r = await confirmWrite(prop.id)
  if (r.ok) {
    prop.status = 'done'
  } else {
    prop.status = 'invalid'
  }
  persistConversation()
  return r
}

/**
 * 用户点了确认卡上的「取消」：不入队、不落库，仅标记 cancelled；
 * 已提取的内容存为草稿（模块 6），用户可说「继续草稿」接着填。
 */
export function cancelWriteProposal(msg, wp) {
  const prop = wp || (msg && msg.writeProposal)
  if (!prop || prop.status !== 'pending') return
  const r = cancelWrite(prop.id)
  if (r.ok) {
    prop.status = 'cancelled'
    if (r.draftId) prop.draftId = r.draftId
  }
  persistConversation()
  return r
}

/**
 * 用户点了**已写入**那张卡上的「撤销这条」：按提案 id 精确回滚，
 * 成功把状态记成 `rolledback`。
 *
 * 为什么不复用 `cancelled`：两者在界面上都显示成一枚徽标，但一个是
 * 「**曾经写进库了**、现在撤回来了」，一个是「从没写过任何数据」。
 * 共用一个状态的话，回看会话时这两件事长得一模一样 —— 而"这条到底动没动过数据"
 * 恰恰是用户最需要一眼看清的那件事。
 */
export function rollbackWriteProposal(msg, wp) {
  const prop = wp || (msg && msg.writeProposal)
  if (!prop || !prop.id) return { ok: false, reason: '这条消息上没有写入记录' }
  const r = rollbackWriteByProposal(prop.id)
  if (r.ok) {
    prop.status = 'rolledback'
    persistConversation()
  }
  return r
}

/** 该提案是否仍在等待确认（确认/取消按钮据此可点） */
export function writePending(id) {
  return isPending(id)
}

/**
 * 问一句。
 *
 * @param {string} text 用户原话
 * @param {Object} [opts]
 * @param {Array<{label:string,text:string}>} [opts.suggest] 落回兜底时给的建议问法，
 *   由调用方按**当前页面**取好（utils/ai/pageContext.js）。不传就用通用清单。
 * @param {Function} [opts.scrollToBottom] 上屏后滚到底。滚动属于界面，
 *   两个界面各有各的容器，所以由调用方给。
 * @param {Object} [opts.shape] **指定的视角**（3c-3 的「换个视角」按钮用）。
 *   不传就是老样子：由 answerQuestion 从原话里抽。传了也只是**指定看哪种视角**，
 *   筛条件仍旧从原话里抽 —— 两者是正交的两层（见 answer.js answerQuestion）。
 * @param {string} [opts.ask] 送去算的**原话**。与 text 不同只在"换个视角"这条路：
 *   气泡上要显示"我换个视角看了什么"，而算的时候得用**原来那句**，
 *   否则「按科目分组」这几个字会被当成新的筛条件/新的问句去解析一遍。
 * @param {string} [opts.tierId] 当前档位 id（气泡上要标「基础版/标准版…」）
 * @param {string} [opts.tierLabel] 档位显示名；与 tierId 一起由调用方给（界面的话术归界面）
 * @param {string} [opts.page] 当前页面域（路由 meta.domain），用于前情与建议问法
 * @param {Object} [opts.typewriter] 打字机参数覆盖（测试/无障碍路径用）：
 *   `{ charDelay?: number, maxTypedChars?: number, startDelay?: number, paragraphPause?: number }`
 */
/**
 * 真的要进模型兜底前把等待阶段拨到 `model`。
 *
 * 为什么不是无条件拨：`llmAvailable()` 是浏览器模式、`noModel` 是"一个档位都没装"，
 * 这两种情况模型函数开头就短路，根本不碰模型 —— 提前把等待文案说成"模型正在加载"
 * 就是睁眼说瞎话。所以这里先过一遍同一把闸门。
 */
function enterModelWait() {
  if (llmAvailable() && !noModel.value) waitPhase.value = 'model'
}

export async function sendMessage(text, opts = {}) {
  const q = String(text == null ? inputText.value : text).trim()
  if (!q || busy.value) return
  const turn = ++turnSeq
  const traceTurn = beginAiTurn({ turnId: turn, routeSource: 'routeQuestion' })
  const store = useAppStore()

  messages.value.push({ id: ++msgCounter, role: 'user', content: q, time: getTimeStr(), turnId: turn })
  const priorMessages = messages.value.slice(0, -1)
  inputText.value = ''
  opts.scrollToBottom?.()
  busy.value = true
  waitPhase.value = 'local-data'
  busySince.value = Date.now()
  // 新的一轮：上一轮的思考残片清掉，别串到这一轮的气泡里
  liveThinking.value = ''
  // 上一轮的流式正文也清掉（同上）
  liveAnswer.value = ''
  liveProgress.value = null

  // 这一轮的中止信号：提问一开始就建好，覆盖"模型在想"到"字打完"整段。
  // 用户在**任何**一刻点停止都记在这个信号上（面板右上那个按钮，见 stopGenerating）：
  // 模型还在跑 → 由 llmCancel 中止；已经进到打字机 → 由 typewriter 收尾成整段显示。
  const ctrl = new AbortController()
  typingAbort = ctrl

  // ① 写意图**先于**规则层：用户是**想让我办事**（记谈话/建待办/记考勤/改档案），
  //    不是查数。规则层只认查询，会把「记一下：李伟谈了30分钟」误判成查学生档案 ——
  //    所以写意图要在规则层前面拦截；提不出合法提案（没学生/缺内容）再退回规则层。
  //    规则层提取参数、校验、入确认队列，等用户点头才落库（见 writeConfirm）。
  let answer
  if (opts.context) setAiContext(opts.context)
  const roles = analyzeRoles(opts.ask || q, { context: aiContext, store, history: priorMessages })
  const askText = roles.normalized
  const routeDecision = routeQuestion(askText, { store, context: aiContext, history: priorMessages })
  const budget = createTurnBudget(routeDecision.route, opts.budget || routeDecision.budget)
  const onProgress = (event) => {
    if (turn !== turnSeq) return
    liveProgress.value = progressFromEvent(event)
  }
  /** 写提案项（检测到写意图时由 proposeWrite 返回；否则 null） */
  let msgWrite = null
  const writeItems = []
  if (routeDecision.route === ROUTES.answer && routeDecision.directReply) {
    answer = {
      id: 'quickAnswer',
      text: routeDecision.directReply,
      refs: [],
      cards: [],
      ids: ['quickAnswer'],
      shapeMode: null,
      suggest: opts.suggest || [],
      skipModel: true
    }
  }
  if (!answer && routeDecision.intent === 'security' && routeDecision.directReply) {
    answer = {
      id: 'securityRefusal',
      text: routeDecision.directReply,
      refs: [],
      cards: [],
      ids: ['securityRefusal'],
      shapeMode: null,
      suggest: [],
      skipModel: true
    }
  }
  if (!answer && routeDecision.intent === 'system-failure') {
    const guide = buildFailureGuide({
      code: /模型|加载|卡住/.test(q) ? FAILURE_CODES.modelNotReady : FAILURE_CODES.toolFailed,
      question: q,
      store,
      context: aiContext
    })
    answer = {
      id: 'help',
      text: guide.text,
      refs: [],
      cards: [],
      ids: [],
      shapeMode: null,
      suggest: guide.suggest,
      clarify: false,
      failureGuide: guide,
      tierGap: false,
      skipModel: true
    }
  }
  if (!answer && (routeDecision.route === ROUTES.clarify || roles.missing.length)) {
    const guide = buildFailureGuide({
      code: 'MISSING_CONTEXT',
      question: opts.ask || q,
      store,
      context: aiContext,
      missing: roles.missing.length ? roles.missing : routeDecision.missing
    })
    answer = {
      id: 'help',
      text: guide.text || routeDecision.directReply || roleClarificationFor(roles.missing[0]),
      refs: [],
      cards: [],
      ids: [],
      shapeMode: null,
      suggest: guide.suggest,
      clarify: true,
      failureGuide: guide,
      skipModel: true
    }
  }
  if (!answer) {
  const write = routeDecision.route === ROUTES.write ? detectWriteIntent(askText, store) : null
  // 任务 6：批量自动录入 —— 整句能提出写意图，且一句话里点了多个学生时，
  // 拆成多条提案逐条确认（「张伟、李四、王芳获得校级三好学生」→ 3 条荣誉）。
  // 展开失败/不足两条就退回单条路径，行为与原来完全一致。
  const batchWrites = write ? expandWriteIntent(askText, store.students, write) : null
  const writes = batchWrites || (write ? [write] : [])
  // 批量写入的提案项集合：if 块与下方消息组装块都要用（消息挂 writeProposals）
  if (writes.length) {
    let firstError = null
    for (const w of writes) {
      const it = proposeWrite(w, { msgId: msgCounter + 1, sessionId: ensureActiveSession() })
      if (it && !it.error) writeItems.push(it)
      else if (!firstError) firstError = (it && it.error) || '参数校验未通过'
    }
    if (writeItems.length) {
      msgWrite = writeItems[0]
      if (writeItems.length > 1) {
        const titles = writeItems.map(i => i.title).join('、')
        answer = {
          id: 'writeBatch',
          text: `识别到 ${writeItems.length} 条写入（${titles}），已为你逐条生成确认卡。\n请在下方逐条点「确认写入」，不点「确认」不会改任何数据。`,
          refs: [],
          cards: [],
          ids: [],
          shapeMode: null,
          suggest: []
        }
      } else {
        // 组装写提案消息：authority 描述要做什么，确认卡由界面按 writeProposal 渲染
        const diffText = writeItems[0].diff.map(d => `${d.label}：${d.old ? `${d.old} → ` : ''}${d.new}`).join('；')
        answer = {
          id: 'writeProposal',
          text: `我可以帮你${writeItems[0].title}：${diffText}。\n确认后才会真正写入，不点「确认」不会改任何数据。`,
          refs: [],
          cards: [],
          ids: [],
          shapeMode: null,
          suggest: []
        }
      }
    } else {
      // 提取出了写意图但参数不全/非法：把原因如实告诉用户，不硬猜
      answer = {
        id: 'help',
        text: `${firstError || '这条记录提不出完整信息'}。`,
        refs: [],
        cards: [],
        ids: [],
        shapeMode: null,
        suggest: opts.suggest || [],
        clarify: false
      }
    }
  }

  }

  // ② 规则层：永远先算出来，是这一层的底线答案。**不能**把用户原话直接丢给模型当 prompt ——
  //    模型只做"把已核实的结论改写成通顺中文"，不做问答。
  if (!answer) {
    try {
      answer = answerQuestion(askText, store, { suggest: opts.suggest, shape: opts.shape })
    } catch (err) {
      // 出错也是"内置这一层"在说话，所以照样落在气泡里，不新造一种形态
      const broken = `抱歉，统计出错了：${err.message}`
      messages.value.push({
        id: ++msgCounter,
        role: 'assistant',
        authority: broken,
        // ⚠️ 这一条**也要给 shown**：界面读的是 shown 而不是 authority（那是全文，
        // 给复制/报告页用的）。漏了这一处，报错那句话就一个字都画不出来 ——
        // 而"出错时的兜底话"恰恰是最不该消失的一句。
        shown: broken,
        time: getTimeStr(),
        note: '',
        // 这条是回答哪一句的。出错时界面据此给"重试"，用户不必重新输入原问题。
        question: q,
        // 界面据此只在**意外失败**的那一条上挂"重试"，不给正常回答乱加按钮。
        error: true
      })
      busy.value = false
      waitPhase.value = 'idle'
      traceTurn.finish({
        route: 'error',
        engine: 'rule',
        outcome: 'error',
        failureReason: 'statistics-error'
      })
      persistConversation()
      opts.scrollToBottom?.()
      return
    }
  }


  // 写提案被确认/取消时回调界面：更新消息上的 status 徽标
  // （writeProposal 状态由 writeConfirm 队列驱动，这里只负责把消息状态同步回来）

  // ②b 意图表覆盖不到（落回 help）才请本地模型帮忙。
  //    这一步在答案成型**之前**，因为它产出的是答案本身 —— 数字由 modelQuery
  //    在本机算，模型只决定"查什么/做什么"，不产生任何数字。
  //    规划层（plan）优先于单条查询：带 plan 能力的挡位可以一次给出"查+写"计划，
  //    执行链全程有算法层护栏（实体对账 / schema 校验 / 确认卡）。
  let viaModel = false
  /** 规则落 help 后，自由对话确实尝试过但没有形成可用正文 */
  let casualEmpty = false
  /** Agent 的推理过程（第 3 期）：只有 Agent 那一支会填，其余是 null */
  let agentTrace = null
  /** 这一条是不是 **Agent（多步工具）** 答的（阶段 2：界面据此挂「本地模型思考 · 多步工具」） */
  let agentUsed = false
  let planUsed = false
  let engineCorrections = 0
  /** 这一条兜底是不是"答不了、原因在档位"（决定气泡下面挂不挂档位/下载出口） */
  let tierGap = false
  /**
   * 那个出口该是哪一个（'' | 'download' | 'upgrade'）。
   * 与 `tierGap` 分开两个字段是有意的：`tierGap` 是"要不要给出口"，
   * 这个是"给哪个出口" —— 合成一个字符串会让"给了出口但动作认不出"变成静默无按钮。
   */
  let tierGapAction = ''
  /** 档位话术（一行淡字提示）。批次 4 起**不再拼进正文**，由气泡底部单独渲染。 */
  let tierGapNote = ''

  // ②c 阶段 3：规则**命中**了、但这个问题判定为复杂 → 先让本地模型真思考一遍（Agent ReAct）。
  //     方向与下面那条 ②b 相反：②b 是"规则答不了，请模型兜底"；这条是"规则答得出，
  //     但一句话问了好几件事/要比、要看趋势，值得多想一遍"。
  //     三道保险：
  //       ① 判定器说复杂只是**入场券** —— 门后还有档位（4B/8B 自动尝试）与引擎就绪两道门（tryAgent 内）；
  //       ② 它跑不出来（返回 null）就原样用**已经算好的规则答案**，秒回底线不破；
  //       ③ 结论还要过**第二份底稿**：与规则答案对账，对不上仍用规则答案
  //          （见 agentBridge.reconcileWithRuleAnswer —— 那条路的策略是"以规则答案为准"）。
  // ⚠️ 条件里的 `!msgWrite` 不能省（复查时逮到的自己的 bug）：
  //    规则层先识别**写意图**，那时 answer 是 id='writeProposal' 的确认卡文案，`answer.ids` 为空 ——
  //    但它照样满足"不是 help"。若这一条问句又被判成复杂（比如带了三四个条件），
  //    Agent 就会把**写确认卡的那段话**顶掉，而卡片还挂在消息上（msgWrite 仍为真）——
  //    用户看到的是"模型的一段闲聊"配一张"确认写入"的卡，两边说的不是一件事。
  //    写操作本来就该走它自己那条路（确认卡 + 算法层 schema 校验），不许被 Agent 抢。
  if (answer.id !== 'help' && answer.id !== 'writeProposal' && !msgWrite && agentPriorityEnabled()) {
    const appStore = useAppStore()
    const question = askText
    const cx = detectComplexity(question, {
      ids: answer.ids,
      filters: extractQueryFilters(question, { students: appStore.students || [] })
    })
    if (cx.complex) {
      const knownNames = (appStore.students || []).map(s => s && s.name).filter(Boolean)
      // complex: true —— 这是判定器挑出来的复杂问题，放宽步数与候选（见 tryAgent 的注释）
      // 超时/异常都收敛成 null（= 跑不出来），下面原样用规则答案；
      // onTimeout 里真去掐断在途生成，否则用户已经看到答案、模型还在后台烧 CPU。
      enterModelWait()
      const agent = await budget.run(
        tryAgent(askText, buildModelHistory(), { complex: true, onEvent: onProgress }),
        () => llmCancel()
      )
      if (agent && agent.answer) {
        const rule = reconcileWithRuleAnswer(agent.answer.text, answer.text, knownNames)
        if (rule.ok) {
          // 接管 Agent 的答案，但**留下规则答案的 refs**（"打开考勤管理"这类页面链接）：
          // Agent 的工具层只回事实、不回链接，直接替换会让这一条从"可点进去"变成"只能看"。
          const ruleRefs = Array.isArray(answer.refs) ? answer.refs : []
          answer = ruleRefs.length ? { ...agent.answer, refs: ruleRefs } : agent.answer
          agentTrace = agent.trace || null
          agentUsed = true
          viaModel = true
        }
        // 对账不过就**什么都不做**：answer 仍是规则答案，只是白想了一遍。
        // 过程也**不硬塞**给这条消息 —— 显示一段"模型想过但没被采用"的过程，
        // 会让用户以为结论是模型给的。宁可这条消息的过程仍由规则层交代。
      }
    }
  }

  if (answer.id === 'help' && !msgWrite && !answer.skipModel) {
    // 真的要走模型兜底了，等待文案换成"模型"那一套；没装模型时 helper 自己会保持本机查询文案。
    enterModelWait()
    // 多轮上下文（模块 J）：不只送用户打的字，而是带回答的**近三轮摘要**。
    // 模型要理解"那他的成绩呢"这种指代，必须看到上一轮"谁"、以及本机答了什么。
    // 回答正文截断到 120 字 —— 目的是"记得这轮聊了什么"，不是把整篇答案喂给模型。
    // 不含刚 push 进去的这一条。
    // 多轮上下文交给 buildModelHistory（与 ②c 那条路同一份，见它的注释）
    const history = buildModelHistory()

    // Agent 在最前面（第 3 期）：它能分多步，但每步都要一次生成 —— 所以只在 4B/8B 自动尝试，
    // 而它跑不出来（档位不够 / 引擎没就绪 / 循环没给出答案）时**原样往下走**，
    // 后续的规划与单条查询一个字都没变。
    const agent = await budget.run(tryAgent(askText, history, { onEvent: onProgress }), () => llmCancel())
    const planned = (agent && agent.answer) ? null : await budget.run(
      tryModelPlan(askText, history, { msgId: msgCounter + 1 }),
      () => llmCancel()
    )
    if (agent && agent.answer) {
      answer = agent.answer
      agentTrace = agent.trace || null
      agentUsed = true
      viaModel = true
    } else if (planned && (planned.answer || planned.writeItem)) {
      if (planned.writeItem && !planned.answer) {
        // 只有写操作：组装写提案消息（确认卡由界面按 writeProposal 渲染）
        const item = planned.writeItem
        const diffText = item.diff.map(d => `${d.label}：${d.old ? `${d.old} → ` : ''}${d.new}`).join('；')
        answer = {
          id: 'writeProposal',
          text: `我可以帮你${item.title}：${diffText}。\n确认后才会真正写入，不点「确认」不会改任何数据。`,
          refs: [],
          cards: [],
          ids: [],
          shapeMode: null,
          suggest: []
        }
        msgWrite = item
        // 模型提议的写操作：实体被档案纠正过就记下来（AI 比对徽标）
        engineCorrections = planned.corrected || 0
      } else if (planned.answer) {
        // 查询部分（可能还带写提案，确认卡照常挂）
        answer = planned.answer
        msgWrite = planned.writeItem
        engineCorrections = planned.corrected || 0
      }
      viaModel = true
      planUsed = true
    } else {
      const qa = await budget.run(tryModelQuery(askText, history), () => llmCancel())
      if (qa) {
        answer = qa
        viaModel = true
      } else if (answer.tierGap) {
        // v2.4（1.2 RAG）：检索本机相关记录打包给模型，让模型基于**真实片段**回答。
        // 在纯闲聊之前 —— 有真数据可读时，先让模型读库（检索为空 / 档位不足 /
        // 护栏判定模型编了数，都返回 null 落到纯闲聊）。
        // 批次 3a/3b：思考段与回答段各自实时累积到忙态气泡
        const onThinkingStream = (t) => { if (turn === turnSeq) liveThinking.value += t }
        const onAnswerStream = (t) => { if (turn === turnSeq) liveAnswer.value += t }
        const rag = await budget.run(
          tryRagAnswer(askText, history, store, onThinkingStream, onAnswerStream),
          () => llmCancel()
        )
        if (rag) {
          answer = rag
          viaModel = true
        } else {
          // 2.3.1 自由对话：真正的兜底 help（tierGap 旗子只在 buildHelp 的
          // "答不了"上置；"你说的是哪位学生"这类反问不置，不会走到这里被顶掉）
          // 才让模型直接聊 —— 且只在判定为非数据问题时（tryCasualChat 内部）。
          const casualEligible = looksCasualChat(askText, store.students || [])
          const chat = await budget.run(
            tryCasualChat(askText, history, onThinkingStream, onAnswerStream),
            () => llmCancel()
          )
          if (chat) {
            answer = chat
            viaModel = true
          } else if (
            casualEligible && agentPriorityEnabled() && !budget.timedOut
            && llmState.value === 'ready'
            && ['plus', 'strong'].includes(String(llmTierId.value || ''))
          ) {
            casualEmpty = true
          }
        }
      }
    }
  }

  // 自由对话试过、但模型只思考不吐正文：不再回落成“档位不够 / 去下载模型”，
  // 换成一句承认这次没组织好、并给出更具体问法的答复。
  if (casualEmpty && answer.id === 'help' && answer.tierGap && !answer.clarify) {
    answer = {
      id: 'casualFallback',
      text: casualFailureText(),
      refs: [],
      cards: [],
      ids: ['casualFallback'],
      shapeMode: null,
      suggest: [],
      narratable: false
    }
  }

  // 预算耗尽时，已经算好的本机结论仍然有效；把它标成“已完成部分”，
  // 而不是让用户以为模型已经把所有内容都想完了。
  if (budget.timedOut && answer.id !== 'help') {
    answer.partial = true
    answer.partialNote = '模型分析先停下了，先把已经查到的结果给你。'
  }

  const failureCode = inferFailureCode({
    answer,
    route: routeDecision.route,
    missing: routeDecision.missing,
    timedOut: budget.timedOut,
    modelState: noModel.value ? 'noModel' : llmState.value
  })
  const failure = failureCode ? failureFor(failureCode) : null

  // ③ 兜不了的那一句，把原因指向**档位**（2026-10-08 · 用户口径）。
  //
  //    只在 `answer.tierGap` 上动手，那面旗子**只有规则层的兜底**会置
  //    （answer.js 里那条 `buildHelp` 的 return）—— 其余的 help（"你说的是哪位
  //    学生"的反问、写操作参数不全）都不置，它们该说的是别的话。
  //    走到这里 answer 还挂着这面旗子，说明模型那两条兜底也没接住，那才是真的"答不了"。
  //
  //    ⚠️ **必须在这里读模型状态**，不能提前到上面那个 `if (answer.id === 'help')` 之前：
  //    两个模型兜底函数内部会 `await refreshStatus()`，它们返回 null 之后 `llmState`
  //    才刚被刷成当前值，在那之前读到的是上一轮/挂载时的旧快照（"模型还在加载"）。
  //    也不能为了读它在这里补一次 `await refreshStatus()`：多一个 IPC 往返，而且
  //    拿到的还是预热中间态。`noModel` 那一支不刷新（两个函数开头就短路了），
  //    所以它以 noModel 为准 —— 它在 doInit 里按"装没装模型"设定，是可靠的。
  if (answer.tierGap) {
    const mState = noModel.value ? 'noModel' : llmState.value
    const kind = tierGapKind(mState)
    // 上下文多带一个"本机当前装的是哪一档模型"：**它就是"该去下载还是该升级"的判据**
    // （见 answerBuilders.tierGapRemedy）。不传它的后果是真实的指错路 ——
    // 一个装了轻量档、档位本来就够的用户，会被劝去"升级到专业版"。
    const gapCtx = {
      tierId: opts.tierId,
      tierLabel: opts.tierLabel,
      modelState: mState,
      modelTierId: llmTierId.value
    }
    const remedy = tierGapRemedy(gapCtx)
    const gapLines = tierGapLines(gapCtx)
    if (gapLines.length) {
      // 批次 4：档位话术**不再拼进正文** —— 正文只留 buildHelp 那两三句，
      // 这句改成一条淡字提示，由气泡底部渲染（不挤占、不带强迫感）。
      tierGapNote = gapLines.join(' ')
      // 按钮只在话术真的把原因指向档位/模型时给：'wait'（还在加载）那一条说的是
      // "等一下再问"，这时摆一个出口是答非所问。分类与文案同源
      // （tierGapKind / tierGapRemedy 都在 answerBuilders 里），不在这儿再判一遍 state。
      tierGap = kind !== '' && kind !== 'wait'
      // 'download' → 跳「模型与联网」自己点两下；'upgrade' → 看档位对比（产品页）。
      // 两件事给用户的东西完全不同，所以**必须由话术那一层决定**、界面只负责照做。
      tierGapAction = tierGap && (remedy === 'download' || remedy === 'upgrade') ? remedy : ''
    }
  }

  // v2.7.1 · B3：事实已经定型，最后只调整“怎么说”。
  // 不参与数字、姓名、班级和检索结果；模型回答只做工程词/客服腔清理，
  // 规则层数据回答才会补一句自然开场，且连续五轮不重复同一种开场。
  const plan = planConversation({
    question: q,
    routeDecision,
    answer,
    history: priorMessages,
    viaModel,
    context: aiContext
  })
  const styledText = renderReply(answer.text, { ...plan, id: answer.id }, priorMessages, turn)
  if (styledText && styledText !== answer.text) {
    answer = {
      ...answer,
      text: styledText,
      plain: styledText.split('\n').filter(Boolean).join('；'),
      replyPlan: plan
    }
  }
  if (isRejectingSuggestion(q) && Array.isArray(answer.suggest) && answer.suggest.length) {
    answer = { ...answer, suggest: [] }
  }

  // 这一轮吸收进长期记忆（第 4 期 4c）：抽的是**用户说过的**班级/学生/主题，
  // 而班级与学生必须在名册里真实存在才会被记下（见 memoryExtract 的文件头）。
  // 放在这里是因为此时的 answer 已经定型（含档位话术），shape 也才可靠。
  absorbIntoMemory(askText, answer.shapeMode, opts.page)

  // **必须 reactive()**：push 进 ref 数组的是原始对象，而本地这个 msg 变量一直指着那份原始对象 ——
  // 直接改它不触发更新，只会在别的 ref（busy）恰好同轮变化时"顺带"重渲染出来，
  // 看着能用，其实是碰运气。包成响应式后，本地变量就是模板 v-for 读到的那一个代理。
  // 批次 3b：这一轮的回答是否已经**流式**显示过。流式过就不再演一遍打字机 ——
  // 否则用户会看到同一段字先长出来、消失、再从头发一遍。
  const streamed = !!String(liveAnswer.value || '').trim()
  const msg = reactive({
    id: ++msgCounter,
    role: 'assistant',
    turnId: turn,
    // 路由结果只用于诊断和埋点；不进入权威正文，也不参与数字计算。
    route: routeDecision.route,
    routeIntent: routeDecision.intent,
    routeReasons: routeDecision.reasons.slice(),
    /**
     * 权威结论的**全文**：本机算出来的那一份，一个字不去掉。**只被写一次，此后永不改动。**
     *
     * 注意它**不再**是屏幕上打出来的那一段 —— 排版（把卡片已经画过的重复行去掉）
     * 之后要显示的文字在 `shown` 里。复制结论 / 报告页 / 转待办一律取这一份全文：
     * 那些是导出物，去掉的行在那边没有卡片替它作证。
     */
    authority: answer.text,
    /**
     * Agent 的推理过程（第 3 期收尾 + 2.3.1）。
     * 用户看到的是最后那段话，而「它到底查了什么」决定这段话可不可信 ——
     * 摆出来是**信任**的一部分，不只是调试信息。不落盘：它是过程，不是结论。
     * 非 Agent 路径（离线规则 / 单条查询 / 写提案）没有 agentLoop 的过程记录，
     * 用 traceForAnswer 按**这次的真实回答**兜一条过程（意图 id、数据域、卡片、
     * 视角都从 answer 里来）—— 保证每条回答都带思考过程，且步骤随问题而变，
     * 不是千篇一律的模板。
     */
    // 优先级（第 1 期 · 去假）：
    //   ① agentTrace —— Agent 那条路的**真实** ReAct transcript（想→调→看→再想）
    //   ② answer.steps —— 规则层构建器手写的**真实**执行足迹
    //   ③ 自由对话的**模型思考**（v2.4 Qwen3 thinking 段，真实推理过程），
    //      放在最前面（结论上方），后面再缀 traceForAnswer 的自由对话足迹
    //   ④ traceForAnswer —— 还没改造的构建器，按答案事后还原（保底，不空着）
    trace: agentTrace || answer.steps || (answer.thinking
      ? [{ role: 'think', text: answer.thinking }].concat(traceForAnswer(askText, answer))
      : traceForAnswer(askText, answer)),
    // 这段过程是**谁产的**（阶段 2）：面板据此在头部标「本地模型」或「本机规则」。
    // 注意只有 agentTrace 算"模型产的" —— 模型查询/规划那两条路的**过程**仍然是
    // 规则层按结论还原的（数值也全由本机算），标成"模型"会让读者以为模型真走了那几步。
    // 那两条路"模型参与了"这件事由上面 engine 的徽标负责说，两者不重复、也不互相冒名。
    // v2.4：自由对话的 thinking 段是模型**真实**思考，同样标"模型"。
    traceSource: (agentTrace || answer.thinking) ? 'model' : 'rule',
    /**
     * 界面上**打出来**的那几行（打字机写它）。与 `authority` 的差别只有一处：
     * `answerLayout.displayLines` 判定"卡片已经画过、不必印第二遍"的那些行不在里面。
     * 派生自 authority + cards，所以落盘/读回时现算一份（见 conversation.js）。
     */
    shown: '',
    /**
     * 叙述层（本地模型润色）的状态：`none` | `running` | `done`。
     * 与 `content`（润色文本）**只由 narrateMessage 写**，且**永不覆盖 authority** ——
     * 两块并列显示，理由见 narrate.js 顶部（0.5B 会把并列句意思改反，校验拦不住）。
     * `running` 是临时态，**不落盘**（见 conversation.js 的白名单），
     * 否则关窗那一刻正好在生成，读回来就是一颗"永远在润色"的定时状态。
     */
    narration: 'none',
    /** 润色文本（模型说的）。权威结论在 authority 里，两者谁也不顶替谁 */
    content: '',
    /** 这一条为什么没润色（具名原因→界面文案）。空串 = 不必提示（浏览器预览等） */
    narrationLabel: '',
    time: getTimeStr(),
    answer,
    // 这一条是回答哪个问题的。回滚/复制时要用（标题取自它），
    // 会话读回来后它也能让历史气泡说清自己是答哪一句的。
    // 「换个视角」那种追问存的是**原话**（`ask`），不是气泡上那句带括号的 ——
    // 再点一次换视角时要在同一句原话上换，不是在那句带括号的上面套第二层括号。
    question: opts.ask || q,
    // 结论对应的页面入口。从 answer 上摘下来单独存：答案对象里还有 plain/numbers
    // 这些叙述层用的中间物，没必要跟着消息一起落盘。
    refs: (answer.refs || []).slice(),
    // 结构化卡片（3c-2）：与 authority 那段文字是**同一批数字的两种摆法**。
    // 单独存一份，而不是让模板从文本里反解 —— 反解会多出一套解析规则，
    // 和正文分成两份之后就没有东西能保证图上与字里是同一个数了。
    cards: (answer.cards || []).slice(),
    // RAG 依据（批次 9）：哪几组记录、各几条。只在这条回答真的读过库时才有。
    sources: Array.isArray(answer.sources) ? answer.sources.slice() : [],
    // 这一句答的是哪几个栏目、按哪种视角答的（3c-3）。"换个视角"的按钮由它们决定：
    // 只答了一个栏目才给按钮（多栏目的那一段不该被顺手改掉），当前这个视角不再列。
    ids: (answer.ids || [answer.id]).slice(),
    shapeMode: answer.shapeMode || null,
    /** 兜底回答。模板据此把"点这些直接问"的按钮渲染出来（E4）。 */
    isHelp: answer.id === 'help',
    /** 本机确实没有这类记录（数据缺口），与"答不了/无法确认"分开措辞 */
    isEmpty: !!answer.isEmpty,
    /** 兜底建议按钮（随页面变）。落盘白名单里有它，历史气泡才不会显示成别的页面的问法。 */
    suggest: answer.id === 'help' ? (answer.suggest || []).slice() : [],
    /** 泛问还是跑题 —— 兜底块那句引导语按它换（见 answer.js 的 looksVagueQuestion）。 */
    clarify: !!answer.clarify,
    /**
     * 这条兜底把原因指向了档位（上面 ③ 那一段算出来的），所以气泡下面挂
     * 「看档位对比」。**不落盘的话**重开会话按钮就消失 —— 而那一句"当前档位
     * 回复不了"还在正文里，读起来就是"说了原因却不给出路"。白名单里有它。
     */
    tierGap,
    /**
     * 出口的动作：'download' = 去「模型与联网」下载更大的模型（本机装小了，不用花钱）；
     * 'upgrade' = 看档位对比（档位到顶，要更强的模型确实得升级）。
     * **不落盘的话**重开会话后按钮会退化成默认那个（把"去下载"变成"去升级"）——
     * 那正是这条功能最不该出的错，所以白名单里有它。
     */
    tierGapAction,
    /** 档位话术的淡字提示（批次 4）：与 tierGap 同一条路，但只用于气泡底部展示 */
    tierGapNote,
    // 查法是模型想的、数字是本机算的，这件事要说出来 —— 否则用户会以为整句都是模型答的
    note: [answer.partialNote || '', viaModel ? (agentUsed ? MODEL_AGENT_NOTE : (planUsed ? MODEL_PLAN_NOTE : MODEL_QUERY_NOTE)) : '']
      .filter(Boolean).join(' '),
    partial: !!answer.partial,
    partialNote: answer.partialNote || '',
    failure,
    // AI 比对徽标（模块 A）：这条是哪种引擎答的 + 模型提议被档案纠正了几处。
    // 规则层不设 engine —— 界面据此只给模型路径挂「模型提议 · 算法核验」徽标。
    //   'agent' 是第 3 期的多步工具路径（阶段 2 新增这一态）；规则层仍是空串，
    //   界面据此挂「本机规则引擎 · 秒回」——"是谁想的"这条信息一条都不许缺。
    engine: viaModel ? (agentUsed ? 'agent' : (planUsed ? 'plan' : 'query')) : '',
    corrected: viaModel ? engineCorrections : 0,
    // 回答被输出上限掐断（自由问答/RAG 这类单次生成）：气泡上据此给「继续写」。
    // 要落盘（见 conversation.js 白名单），否则重开会话后按钮消失。
    truncated: !!answer.truncated,
    // AI 写提案卡（msgWrite 存在才挂）：确认/取消按钮由界面按它渲染。
    // 状态（pending/done/cancelled/...）由 writeConfirm 队列驱动，落盘时净化。
    writeProposal: msgWrite
      ? {
          id: msgWrite.id,
          title: msgWrite.title,
          summary: msgWrite.summary || answer.text,
          status: 'pending',
          targetLabel: msgWrite.targetLabel || '',
          impact: msgWrite.impact || 1,
          impactUnit: msgWrite.impactUnit || '条记录',
          riskLevel: msgWrite.riskLevel || 'normal',
          riskText: msgWrite.riskText || '',
          diff: (msgWrite.diff || []).map(d => ({ field: d.field, label: d.label, old: d.old, new: d.new }))
        }
      : null,
    // 批量写提案（任务 6：AI 自动录入）—— 一句话拆出多条写操作时，消息上挂
    // 数组，界面逐条渲染确认卡。直接用 proposeWrite 返回的 items 组装
    // （引用已在手边，不必回队列按引用反查）；单条时走 writeProposal，这里 null。
    writeProposals: writeItems.length > 1
      ? writeItems.map(it => ({
          id: it.id,
          title: it.title,
          summary: it.summary || answer.text,
          status: 'pending',
          targetLabel: it.targetLabel || '',
          impact: it.impact || 1,
          impactUnit: it.impactUnit || '条记录',
          riskLevel: it.riskLevel || 'normal',
          riskText: it.riskText || '',
          diff: (it.diff || []).map(d => ({ field: d.field, label: d.label, old: d.old, new: d.new }))
        }))
      : null
  })
  traceTurn.markFirstFeedback()
  messages.value.push(msg)

  // 模型兜底已经结束，接下来的等待是"结论在上屏"，文案回到本机查询那一句。
  waitPhase.value = 'local-data'

  try {
    // 规则层先上屏（打字机）。用户在这里就已经拿到正确答案了。
    //
    // 打的是 `shown`（给界面看的那一份，卡片已经画过的重复行不在这里），
    // **不是** `authority`。`authority` 在构造 msg 那一刻就已经是全文了 ——
    // 所以别处（复制、报告）随时取它都是完整的，不必等打字机打完；
    // 而先写全文、打完再过滤成 shown 的做法会让整段在收尾时"塌一下"重排。
    //
    // typewriterHTML 只认 `.content` 这一个字段，所以给它一个只写 shown 的替身 ——
    // 这样打字机的实现不用为了字段名改一行。
    const shownText = displayText(answer.text, answer.cards)
    // 2.3.1 时序：先思考、后结论。思考过程逐条渐显（每 TRACE_STEP_MS 一条），
    // 结论的打字机等它全部展开完才开始 —— 用 formatAgentTrace 数出面板实际
    // 渲染的条目数（action 拆成 思路+调用 两行），第一条立即亮，所以等待 =
    // 步距 × (条数 - 1)。没有思考过程的回答不等待，直接开打。
    const thinkSteps = formatAgentTrace(msg.trace).length
    // 打字机参数允许调用方（测试 / 无障碍路径）覆盖：charDelay 0 = 整段直接上屏
    const tw = opts.typewriter || {}
    await typewriterHTML({
      get content() { return msg.shown },
      set content(v) { msg.shown = v }
    }, shownText, {
      // 用户在模型还在想的时候就按过停止了（信号已中止）：不再演一遍打字机，
      // 结论整段上屏 —— 那一句"停止"要一直算数到这一轮的结尾。
      charDelay: tw.charDelay ?? ((ctrl.signal.aborted || streamed) ? 0 : 14),
      maxTypedChars: tw.maxTypedChars ?? 160,
      // 思考过程先出完（稍慢一拍），结论才开始
      startDelay: tw.startDelay ?? (thinkSteps > 1 ? TRACE_STEP_MS * (thinkSteps - 1) : 0),
      // 结论逐字逐段：换行 / 句末标点后停一拍，一段一段长出来
      paragraphPause: tw.paragraphPause ?? 200,
      signal: ctrl.signal,
      scrollToBottom: opts.scrollToBottom
    })
  } catch (err) {
    // 打字机任何意外都不能让用户失去答案 —— 直接整段上屏
    msg.shown = displayText(answer.text, answer.cards)
  } finally {
    busy.value = false
    waitPhase.value = 'idle'
    // 流式缓冲只服务于"生成中"的忙态气泡；定型后清掉，别让下一轮/下一次渲染读到旧字。
    liveAnswer.value = ''
    liveThinking.value = ''
    liveProgress.value = null
    // 这一轮的信号到此为止：不清掉的话，下一次点「停止」会去 abort 一个早就
    // 结束的信号（abort 一个已结束的信号不报错，但 `typing` 会谎报成 true）。
    if (typingAbort === ctrl) typingAbort = null
    traceTurn.finish({
      route: routeDecision.route,
      engine: viaModel ? (agentUsed ? 'agent' : (planUsed ? 'plan' : (answer.id === 'ragAnswer' ? 'rag' : (answer.id === 'casualChat' ? 'casual' : 'query')))) : 'rule',
      intent: routeDecision.intent || answer.id || '',
      outcome: answer.id === 'help' ? 'help' : (msgWrite ? 'write-proposal' : 'answered'),
      failureReason: failure?.code || '',
      cancelled: ctrl.signal.aborted,
      partial: !!answer.partial,
      verified: null,
      followUp: false
    })
    persistConversation()
    opts.scrollToBottom?.()
  }

  // 这段可能刚把模型加载起来（或加载失败），徽标要跟上真实状态
  if (turn === turnSeq) await refreshStatus()

  /**
   * ③ 叙述层：**在权威结论上屏之后**才动。顺序是刻意的，两条都不能反 ——
   *   · 它慢（0.5B 纯 CPU 一次数秒），挡在答案前面就是把"秒回"换成"盯着转圈等模型"，
   *     而模型这一层本来就只是锦上添花；
   *   · 先上屏再润色，结果回来只往同一个气泡里补一块，位置不跳。
   * 所以这里**不 await**：润色是后台事，输入框此刻已经恢复可用了。
   * 已经又问了下一句（turn 变了）就不再补 —— 那条答案早就不是最新的了。
   */
  if (turn === turnSeq) {
    narrateMessage(msg, answer).catch(() => { /* 叙述层绝不许把这一轮带崩，见函数内 */ })
  }
}

/**
 * 一次只润色一条（本地模型单会话）。这个开关是模块级的：narrateMessage 是
 * 唯一入口，进出都靠 try/finally 收，不会漏成"永远正忙"。
 */
let narrating = false

/**
 * 把一条已经上屏的权威结论交给本地模型润色，结果补进**同一个气泡**。
 *
 * 只有 `answer.narratable` 为真才做：**带真实姓名的结论一律 false**（见 answer.js
 * 那段说明），于是学生姓名永远不会进到生成里。这里不再自己判一次姓名 —— 同一个
 * 判断写两处，迟早分家，而分家的方向恰好是"把姓名送出去"。这里读 `containsNames`
 * 只为一件事：**挑一句回退文案**，它不参与"送不送"的决定。
 *
 * 成功与失败都必须**看得见**：成功补一块「本地润色」，失败留一句具名原因
 * （"未通过数字校验"而不是闷掉），因隐私而不是不润色的（结论含姓名）同样说一句。
 * 不提示的只有两种：浏览器预览（本来就没有模型）、用户自己关掉了润色
 * （开关就在面板上，不必每条结论下面再提醒一次）。
 *
 * **一次只润色一条**：本地模型是单会话的（主进程只有一个 activeController），
 * 两条生成交错会互相打断。撞上就跳过并如实说一句，而不是排队等 —— 排队的话
 * 用户看到的是"润色总比我的问题慢三步"，比没有更费解。
 *
 * @param {Object} msg chatSession 里那条已经 push 进 messages 的消息（reactive）
 * @param {Object} answer 规则层/模型层算出来的答案（读 .narratable / .containsNames / .text）
 * @returns {Promise<Object|null>} narrate 的原始结果（测试用），未触发时为 null
 */
export async function narrateMessage(msg, answer) {
  if (!msg || !answer) return null
  if (!answer.narratable) {
    // 不可叙述有两种原因，必须分开处理（answerDraft 专门为此单独暴露了 containsNames）：
    //   · 结论里带了学生姓名 → 这是**隐私规则**决定的，要说出来。不说的话，
    //     同一屏上有的结论底下有润色块、有的没有，唯一的解释只能靠用户自己猜，
    //     而最自然的猜法是"这几条答得不好"。
    //   · 其余（暂无数据、统计出错、多意图里有一段不可叙述）→ 没什么可润色的，
    //     不吭声；给每条"暂无成绩数据"下面挂一句"没有润色"纯粹是噪音。
    if (answer.containsNames) msg.narrationLabel = narrateFallbackLabel('contains-names')
    return null
  }
  const plain = String(answer.text || '').trim()
  if (!plain || !isNarrationEnabled()) return null
  if (narrating) {
    msg.narrationLabel = narrateFallbackLabel('busy')
    return null
  }

  narrating = true
  msg.narration = 'running'
  let r
  try {
    r = await narrateConclusion(plain)
  } catch (err) {
    // narrate 自己已经把所有失败都收成 fallback 了，能抛到这里的是意外的错
    // （磁盘、IPC 形状变化）。照样按"这一条没润色"处理，不往上抛。
    r = { mode: 'fallback', reason: 'failed', error: (err && err.message) || String(err) }
  } finally {
    narrating = false
  }

  // 生成期间用户可能清空会话、删掉它、或切到了别的会话 —— 这条消息已经不在
  // 列表里，再往上写没有任何人看得见，却会被下一次 persistConversation 带进磁盘。
  // 顺手把临时态收干净：内存里不留一个永远"正在润色"的对象。
  if (!messages.value.some(m => m && m.id === msg.id)) {
    msg.narration = 'none'
    return r
  }

  if (r && r.mode === 'local' && r.text) {
    msg.content = r.text
    msg.narration = 'done'
    msg.narrationLabel = ''
    // 人话占主位：档位够就把**这一段人话**当正文，原来的结论收进"看具体数字"。
    //
    // 两条都满足才换：① 这段过了叙述层三道校验（能走到这里就说明过了）；
    // ② 档位在下限之上（0.5B 会把并列句意思改反）。
    // 复制 / 导出 / 报告页仍然读 `authority`（原始结论）—— 那条铁律没变。
    if (humanPrimaryTier(await currentModelTierId())) {
      msg.originalShown = msg.shown
      msg.shown = String(r.text || '')
      msg.humanPrimary = true
    }
  } else {
    // 回退要如实：清掉可能残留的润色文本（留着就是"假装成功"），并把原因写清楚。
    // 原因可能是 number-mismatch（模型新造了数字）、shape-*（没在复述结论）、
    // load-failed（模型没起来）—— 文案由 narrate 统一给，别在这里另写一套。
    msg.content = ''
    msg.narration = 'none'
    msg.narrationLabel = narrateFallbackLabel(r && r.reason)
  }
  persistConversation()
  return r
}

/**
 * 点一条快捷问法。与 sendMessage 同一套判断：算答案时不受理新问题。
 * 输入框会跟着填上那句话，让用户看得见"我刚才问的是什么"。
 */
export function quickAsk(text, opts = {}) {
  if (busy.value) return
  inputText.value = text
  return sendMessage(text, opts)
}

/**
 * 继续上次那件事：用恢复出来的班级/学生上下文重新问一遍上次的问题。
 * 不是把旧回答粘回来 —— 旧回答里的数字可能已经过期，重新算的才是此刻的事实。
 */
export function continueLastTask(opts = {}) {
  const task = lastTask.value
  if (!task || !task.question) return null
  return sendMessage(task.question, opts)
}

/* ───────────────── 外部入口：选中文本浮层（批次二 · 2C）─────────────────
 * 这一批之前，会话只能从**面板自己内部**发起：抽屉的开合是 AiDock 的一个局部
 * `open` ref，输入框是这一层的 `inputText`。选中一段字再点"问 AI"，那一下点在
 * 页面上的浮层里 —— 它既不在抽屉里，也不是输入框，所以它需要一个对外的口子。
 *
 * 为什么用**计数器**而不是布尔量：布尔量只能表达"现在要不要开着"，连点两次
 * （先点了浮层、又按了快捷键）会被后一次覆盖；计数器每请求一次加一，
 * 监听方只看"变了"，两次请求都算数。这与 store.openGlobalProfile 那条通路
 * 同一个形状 —— 全局抽屉只认一个信号源，不各开各的 ref。
 */
// 保持旧导出名，供既有测试/调用方使用；真实状态存放在无重依赖的 dockBus。
export const openRequest = aiDockOpenRequest

/**
 * 选中文本那排按钮点下去的唯一入口。
 *
 * @param {string} text 要问的话（或要填进输入框的那段字）
 * @param {{ send?: boolean }} [opts] `send: false` = 只填不发（见 selectionAsk.js
 *   里"数字与文本为什么只填不发"那段）；默认照发
 */
export function askSelected(text, opts = {}) {
  const q = String(text == null ? '' : text).trim()
  if (!q) return
  // 先请抽屉打开，再发问：发问是同步写状态，抽屉那边是异步的过渡 ——
  // 反过来写的话，抽屉滑出来的 300ms 里用户看到的是一个空面板
  requestAiDock()
  if (opts.send === false) {
    inputText.value = q
    return
  }
  return quickAsk(q, opts)
}

/**
 * 换个视角看**同一句问题**（3c-3）。
 *
 * 点的是答案下面那排按钮（「按人排名」「按科目分组」「看近半年趋势」「和上个月比」），
 * 内容由 answerShape.shapeLenses 按能力表给出 —— 这里不认识任何业务口径，
 * 只做三件事：把那次追问记进会话、把原话连同指定视角送回去算、让气泡说清
 * "这一条是上一句的另一个视角"。
 *
 * 气泡文案写成「原话（按人排名）」而不是另造一句问话：用户看到的必须是
 * **他问过的那句 + 他点了什么**，而不是系统替他编的一个新问题。
 */
export function sendLens(msg, lens, opts = {}) {
  if (busy.value || !msg || !lens) return
  const original = msg.question || msg.content || ''
  const shown = `${original}（${lens.label}）`
  return sendMessage(shown, { ...opts, ask: original, shape: lens.shape })
}
