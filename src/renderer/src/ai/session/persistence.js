import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import {
  toStoredMessages, loadMessages, loadSessions, upsertStoredSession,
  filterSessions, sessionMeta, sessionTitle, MAX_MESSAGES
} from '../../utils/ai/conversation'
import { expireOrphanWrites } from '../../utils/ai/writeConfirm'
import { expireOrphanImports } from '../import/queue'
import { toDateStr } from '../../utils/dates'
import { messages, inputText, busy, aiContext, setAiContext, lastTask } from './runtime'
import { counters } from './counter'
import { summarizeAnswer } from './helpers'

/**
 * AI 会话持久化（T2-B1 part 2）：会话列表、落盘、恢复、新建/切换/删除/清空/导出/回滚。
 * 状态在 runtime.js，提问编排在 chatSession.js；这里只读写 store.conversations。
 */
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
export function ensureActiveSession() {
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
  expireOrphanImports((entry) => convs.some((s) => {
    const list = s && Array.isArray(s.messages) ? s.messages : []
    return list.some(m => m && m.fileImport && m.fileImport.id === entry.id)
  }))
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
  counters.msg = loadMessages([{ messages: cur.messages }]).nextId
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
  counters.msg = 0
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
  counters.msg = nextId
  activeSessionId.value = id
  if (target.context) setAiContext(target.context)
  lastTask.value = target.lastTask || null
  // 切过去也算"用过"：列表按最近使用排序，不更新的话刚打开的会话仍排在下面。
  // persistConversation 里的 upsert 会顺手刷新 updatedAt，这里不必再手动改一遍。
  persistConversation()
}

/** 删一个会话。删的是当前这个时，落到最近用过的另一个（没有就回到空白） */
export function renameSession(id, title) {
  const clean = String(title || '').trim().slice(0, 40)
  if (!id || !clean) return false
  const store = useAppStore()
  const list = Array.isArray(store.conversations) ? store.conversations : []
  if (!list.some(s => s && s.id === id)) return false
  store.conversations = list.map(s => s && s.id === id ? { ...s, title: clean, updatedAt: Date.now() } : s)
  store.markDirty('conversations')
  return true
}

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
    counters.msg = nextId
    activeSessionId.value = next.id
    if (next.context) setAiContext(next.context)
    lastTask.value = next.lastTask || null
    persistConversation() // 把 active 指到这一条上
  } else {
    messages.value = []
    counters.msg = 0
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
  counters.msg = 0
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
