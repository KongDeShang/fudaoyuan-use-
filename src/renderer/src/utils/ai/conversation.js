/**
 * AI 会话的落盘形状。
 *
 * 会话存在 `appStore.conversations` 里 —— 那是早就留好的位置（已在 getSnapshot /
 * restoreFromSnapshot / 备份 / 数据体检 里挂着），于是三层持久化
 * （IndexedDB → localStorage → 内存）一份都不用重写。
 *
 * 这个文件只干两件纯事：**存的时候挑字段，读的时候接住脏数据**。
 * 抽出来是因为"挑哪些字段"是个有真实后果的决定，不该埋在组件里靠肉眼保证：
 *   · 白名单而不是整条丢进去 —— 否则日后给消息加一个临时态（比如 streaming），
 *     就会被无声写进磁盘，下次读回来变成一颗"永远在流式"的定时状态；
 *   · 上限截断 —— 会话是**整库一起写盘**的（备份也是），聊久了会把每次保存都拖慢；
 *   · 读回来要重算下一个 id —— 不重算就与 `++msgCounter` 撞车，
 *     界面上表现为"新提问把上一条覆盖掉"（v-for 的重复 key）。
 */

/** 会话最多留多少条消息（保留最近的） */
export const MAX_MESSAGES = 200

/** 每条消息落盘的字段 —— 白名单，见文件头 */
const STORED_FIELDS = [
  'id', 'role', 'content', 'authority', 'note', 'time',
  'narration', 'refs', 'isHelp', 'question',
  // 兜底那一句下面的建议按钮。以前是界面按当前页面现算的，所以不必存；
  // 现在按钮随页面变，**存下来记的是"当时给的是哪几条"** —— 只按读回来的
  // 当前页面重算，历史气泡会显示成"这条回答当时建议的是别的页面的问法"。
  'suggest',
  // 结构化卡片（3c-2）。**必须存**：它画的是那一次算出来的那批数字，
  // 而"那批数字"（当时筛选了什么、按什么切的）已经不在消息里了 ——
  // 不存的话，历史气泡要么没有图；要么只能拿今天的全量数据重画一张，
  // 那会比现在这张更糟：图上的数和同一段文字对不上，且看不出来。
  'cards',
  // 「换个视角」的按钮由此而来（3c-3）：答了哪几个栏目、当前是哪一种视角。
  // 也必须存 —— 读回来时若这两项没了，老气泡会拿"今天的能力表"重新给一排按钮，
  // 而它当时答的栏目和视角都已经不在消息里了（表现是"当前视角"那个按钮又冒出来）。
  'ids', 'shapeMode'
]

/** 允许的视角取值。白名单而不是"任意字符串"：界面拿它和 shapeLenses 的 mode 比对 */
const SHAPE_MODES = ['rank', 'group', 'trend', 'compare']

/**
 * 卡片是**磁盘上的数据**（可能是旧版本写的，也可能被人手工改过），
 * 而界面要按它画柱子、算宽度 —— 所以形状不对的一律丢掉，不是"尽力渲染"。
 * 一半可信的卡片比没有卡片更坏：柱子高度来自 value，value 是字符串时
 * 宽度会算成 NaN，画出来是一排零宽的空气。
 */
function sanitizeCards(raw) {
  if (!Array.isArray(raw)) return []
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const rows = (arr) => (Array.isArray(arr) ? arr : [])
    .filter(r => r && typeof r.label === 'string' && r.label)
    .map(r => ({
      label: r.label,
      value: num(r.value),
      // text 是**给界面直接打印的字符串**。缺了就退回空串（界面据此显示成
      // 只有柱子没有数），而不是让界面拿 value 自己拼一句 —— 那正是
      // 卡片约定 ① 要避免的第二套格式化
      text: typeof r.text === 'string' ? r.text : ''
    }))
    .slice(0, 50)
  return raw
    .filter(c => c && (c.kind === 'bars' || c.kind === 'trend'))
    .map(c => ({
      kind: c.kind,
      title: typeof c.title === 'string' ? c.title : '',
      unit: typeof c.unit === 'string' ? c.unit : '',
      note: typeof c.note === 'string' ? c.note : '',
      delta: typeof c.delta === 'string' ? c.delta : '',
      // 只留这个类型**认的那一个**数组：bars 没有 points、trend 没有 rows。
      // 两个都写上"更整齐"，但那样存下来/读回来的形状和内存里算出来的
      // 就不是同一个了 —— 卡片是同一份数据的两种摆法，形状再分叉一次没好处
      ...(c.kind === 'bars' ? { rows: rows(c.rows) } : { points: rows(c.points) })
    }))
    .filter(c => c.kind === 'bars' ? c.rows.length : c.points.length)
    .slice(0, 8)
}

/**
 * 把内存里的消息列表转成可落盘的纯数据。
 * @param {Array} messages
 * @returns {Array} 新数组（调用方可直接交给 store，不会有 Proxy 残留）
 */
export function toStoredMessages(messages) {
  const list = Array.isArray(messages) ? messages : []
  const plain = list.map(m => {
    const out = {}
    for (const k of STORED_FIELDS) out[k] = m ? m[k] : undefined
    // 缺省值补齐：读回来时模板直接读这些字段，undefined 会让 v-if 判断和
    // 字符串拼接出现 `undefined` 字样
    return {
      ...out,
      id: Number(out.id) || 0,
      role: out.role === 'user' ? 'user' : 'assistant',
      content: out.content || '',
      authority: out.authority || '',
      note: out.note || '',
      time: out.time || '',
      narration: out.narration || 'none',
      refs: Array.isArray(out.refs) ? out.refs : [],
      // 建议按钮只留 {label, text} 两个字符串字段：这份数据会经磁盘往返
      // （还可能被手工改过），界面上渲染出点不动的空按钮是最难查的一类故障
      suggest: (Array.isArray(out.suggest) ? out.suggest : [])
        .filter(q => q && typeof q.label === 'string' && typeof q.text === 'string')
        .map(q => ({ label: q.label, text: q.text })),
      cards: sanitizeCards(out.cards),
      // 只留字符串、只留认识的视角：这不是"防坏人"，是防**界面拿到一个它不认识的
      // 视角名**去和按钮比对 —— 那样每个按钮都会显示成"不是当前视角"，
      // 用户点哪个都像是没反应
      ids: (Array.isArray(out.ids) ? out.ids : []).filter(x => typeof x === 'string').slice(0, 8),
      shapeMode: SHAPE_MODES.includes(out.shapeMode) ? out.shapeMode : null,
      isHelp: !!out.isHelp,
      question: out.question || ''
    }
  })
  // 截断保留最近的：JSON 往返一次，确保交出去的是纯数据（没有 reactive 引用）
  const kept = plain.length > MAX_MESSAGES ? plain.slice(-MAX_MESSAGES) : plain
  return JSON.parse(JSON.stringify(kept))
}

/**
 * 从 store 里读回会话。
 *
 * 输入是**别人写过的数据**（可能是旧版本写的、也可能被手工改过 JSON），
 * 所以这里全部当作不可信：形状不对就当没有，绝不半信半疑地塞进界面。
 *
 * @param {Array} saved  store.conversations
 * @returns {{ messages: Array, nextId: number }} 没有可用的会话时 messages 为空数组
 */
export function loadMessages(saved) {
  const first = Array.isArray(saved) ? saved[0] : null
  const raw = first && Array.isArray(first.messages) ? first.messages : []
  const messages = raw
    .filter(m => m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant'))
    // cards / ids / shapeMode 也过一遍同一把筛子：读回来这条路的数据
    // **从没经过 toStoredMessages**（旧版本写的、或手工改过的），
    // 只挑字段不挑形状等于没挑
    .map(m => ({
      ...m,
      cards: sanitizeCards(m.cards),
      ids: (Array.isArray(m.ids) ? m.ids : []).filter(x => typeof x === 'string').slice(0, 8),
      shapeMode: SHAPE_MODES.includes(m.shapeMode) ? m.shapeMode : null,
      streaming: false
    }))
    .slice(-MAX_MESSAGES)
  // 下一条消息的序号：必须接在已有 id 之后，否则 v-for 的 key 重复，
  // 新消息会把旧的那条顶掉
  const nextId = messages.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0)
  return { messages, nextId }
}
