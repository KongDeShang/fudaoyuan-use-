// @ts-check
import { useAppStore } from '../../stores/appStore'
import { llmAvailable, llmGenerate, llmListModels, llmStatus } from '../../utils/llmClient'
import { assembleAnswer } from '../../ai-core/answer'
import { displayText } from '../../ai-core/answerLayout'
import { getAnswerLength } from '../../ai-core/answerLength'
import { buildQueryPrompt, runModelQuery } from '../../ai-core/modelQuery'
import { buildPlanPrompt, parsePlan, reconcileEntities, validatePlan, executePlan } from '../../utils/ai/planning'
import { runAgentAnswer } from '../../utils/ai/agentBridge'
import { agentAutoTier } from '../../utils/ai/agentRunner'
import { candidatesFor } from '../../ai-core/readTools'
import { readMemory, writeMemory, memoryLines } from '../../ai-core/memory'
import { absorbTurn } from '../../ai-core/memoryExtract'
import { buildEarlierDigest, digestBudgetFor } from '../../ai-core/sessionSummary'
import { scopedStoreForAi, resolveClassScope } from '../../ai-core/classScope'
import { contextLines } from '../../ai-core/contextResolution'
import { buildTurnHistory } from './helpers'
import {
  buildCasualPrompt, cleanCasualText, guardCasualText, isDegenerateModelText,
  limitFollowupQuestions, looksCasualChat, needsHistoryContext, prefersFastAnswer,
  stripCasualRedirect, stripModelMetaReasoning, trimDegenerateRepetition,
  trimIncompleteTail, trimUnclosedTail
} from './casual'
import { messages, aiContext, busy, noModel, llmState, llmTierId, waitPhase, refreshStatus } from './runtime'
import { persistConversation } from './persistence'

/**
 * 模型调用与档位判断（T2-B3 part 6）：从 chatSession 抽出，sendMessage 只消费这里的结果。
 * 依赖注入由导入完成；不反向依赖 chatSession。
 */
// 批 1 回归修复（2026-11-03）：smart（智能档 30B）漏入本表——模型润色文本永远当不了正文。
// 与 CASUAL_CHAT_TIERS、modelFallback 的 casualEmpty 名单同口径，三处一起维护。
const HUMAN_PRIMARY_TIERS = ['plus', 'strong', 'smart']
/** @param {any} tierId */
export function humanPrimaryTier (tierId) {
  return HUMAN_PRIMARY_TIERS.includes(String(tierId || ''))
}


/**
 * Agent（多步工具）那条路的说明（阶段 2 复查补上）。
 *
 * 原先它**借用**的是上面那句 MODEL_QUERY_NOTE —— 徽标写着「本地模型思考 · 多步工具」，
 * 底下却写"模型写了查询语句"，两句话说的不是一回事（那条路根本没有"写查询语句"这一步）。
 * 同一屏里两个说法打架，用户只能猜哪个是真的。
 */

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
/**
 * 把这一轮的问题写进长期记忆（第 4 期 4c）。
 * @param {string} question
 * @param {string} shape
 * @param {string} page
 * @returns {boolean} 是否写入了
 */
export function absorbIntoMemory(question, shape, page) {
  const rawStore = useAppStore()
  // 班委端单班作用域（缺陷批 2）：AI 读侧一律走绑定班口径（辅导员端恒为原 store）
  const store = scopedStoreForAi(rawStore, resolveClassScope(rawStore))
  const before = readMemory(store.settings)
  const after = absorbTurn(before, { question, store, shape, page }, Date.now())
  if (JSON.stringify(after.items) === JSON.stringify(before.items)) return false
  store.settings = writeMemory(store.settings, after)
  store.markDirty('settings')
  return true
}

/**
 * @param {any} question
 * @param {any[]} history
 */
export async function tryModelQuery(question, history = []) {
  const rawStore = useAppStore()
  // 班委端单班作用域（缺陷批 2）：AI 读侧一律走绑定班口径（辅导员端恒为原 store）
  const store = scopedStoreForAi(rawStore, resolveClassScope(rawStore))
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
 * 档位放 4B/8B/智能档（更小的模型只会简单句，聊不好，与 HUMAN_PRIMARY_TIERS 同口径）。
 */
const CASUAL_CHAT_TIERS = ['plus', 'strong', 'smart']
/** 问句含这些词 → 当数据问题处理，不让模型自由发挥（模型没有本机数据，答了就是编）。
 *  只放"查询钩子"与**精确的域词/记录词**，不放"学生/谈话/成绩"这类单字：
 *  「怎么和学生谈话更有技巧」是方法论问句，不该被"学生""谈话"误伤；而
 *  「这个月考勤怎么样」「有几个党员」这类真查询，靠"本月/几个/记录"等钩子接住。 */
export const CASUAL_RETRY_SUFFIX = '\n\n请直接给出最终成品，不要只输出思考过程。'

/**
 * @param {any} question
 * @param {any[]} history
 * @param {Function|null} [onThinkingStream]
 * @param {Function|null} [onAnswerStream]
 */
export async function tryCasualChat(question, history = [], onThinkingStream = null, onAnswerStream = null) {
  const rawStore = useAppStore()
  // 班委端单班作用域（缺陷批 2）：AI 读侧一律走绑定班口径（辅导员端恒为原 store）
  const store = scopedStoreForAi(rawStore, resolveClassScope(rawStore))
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
  const guard = guardCasualText(raw, (/** @type {any[]} */ (store.students) || []).map(s => s && s.name).filter(Boolean))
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
/** @param {any} prev */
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
/** @param {any} msg */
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

/**
 * 当前挡位是否带 `plan` 能力（plus 4B / strong 8B）。
 * 从 listModels 的 capabilities 如实读取 —— 挡位表怎么声明，这里就怎么用；
 * 旧最小档只有 narrate，不会走到规划层。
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
    const tier = list.tiers.find((/** @type {any} */ m) => m.id === st.currentTierId)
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
export function buildModelHistory() {
  const store = useAppStore()
  // 长期记忆（第 4 期 4c）：用户自己说过的事（常问班级/关注学生/常问主题…），
  // 行数与字数都有硬上限 —— 记忆会进**每一轮** prompt，无界等于每轮都在烧上下文。
  const memoryBlock = memoryLines(readMemory(store.settings))
  // 前情摘要（第 4 期 4c）：更早的轮次已经掉出上下文窗口，把它们的**问句**压成一行。
  // 只摘要问句、不摘要答句 —— 答句里的数字一旦被压缩就脱离口径
  // （模型会把孤立数字当成独立事实接着推理），见 sessionSummary 的文件头。
  // 批 5（2026-11-03）：额度按当前档位放宽（上下文已到 8K/16K/32K）；
  // llmTierId 是 runtime 的响应式快照（refreshStatus 维护），同步可读。
  const digest = buildEarlierDigest(messages.value, digestBudgetFor(llmTierId.value))
  return [digest, ...contextLines(aiContext), ...memoryBlock, ...buildTurnHistory(messages.value)].filter(Boolean)
}

/**
 * 阶段 3 的灰度开关：设置页「Agent 优先 · 仅复杂问题」，**默认开**。
 *
 * 关掉即完全回到"规则保底"的老行为（复杂问题也直接秒回规则答案），
 * 便于和开了之后对比实测 —— 一个新路径要能一键关掉，否则出问题时只能回滚版本。
 */
export function agentPriorityEnabled() {
  const store = useAppStore()
  return !!store.settings && store.settings.aiAgentPriority !== false
}

/**
 * Agent 兜底（第 3 期）：让模型分几步调用读工具，再据观察给出答案。
 *
 * 三道刹车在 agentLoop（步数 / 重复动作 / 观察预算），答案过双轨核对器（agentBridge），
 * 核对不过就交出**工具观察原文** —— 不会拿模型编的话糊弄人。
 *
 * 两层门都过了才跑：**档位**（增强档 4B / 强力档 8B 会自动尝试，更小的档位不具备
 * 规划能力）与**引擎状态**（没就绪就别空转）。任一环节不过都返回 null，调用方接着往下走，
 * 与 tryModelPlan / tryModelQuery 的契约一致。
 */
/**
 * @param {string} question
 * @param {any[]} [history] 多轮上下文（见 buildModelHistory）
 * @param {{complex?:boolean, onEvent?:Function|null}} [opts] complex 表示这是被判定器挑出来的复杂问题（阶段 3）：
 *   候选工具给全（比较/趋势要跨两个对象或跨时段，单域候选往往走不到）。
 *   **步数与观察预算都不动**：步数归 agentRunner 的 TIER_STEPS 管（4B 本来就是 5 步、
 *   8B 是 8 步，这里若按计划写死 4 反而是砍半）；观察预算 2000 字同理 —— 宽的是"能多换一把工具"，
 *   不是"能多塞数据"，上下文成本那一头不能跟着涨。
 */
export async function tryAgent(question, history = [], { complex = false, onEvent = null } = {}) {
  const rawStore = useAppStore()
  // 班委端单班作用域（缺陷批 2）：AI 读侧一律走绑定班口径（辅导员端恒为原 store）
  const store = scopedStoreForAi(rawStore, resolveClassScope(rawStore))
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
    knownEntities: (/** @type {any[]} */ (store.students) || []).map(s => s && s.name).filter(Boolean),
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
    reflect: async (/** @type {any} */ prompt) => {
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
    containsNames: (r.entities || []).length > 0,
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
/**
 * @param {any} question
 * @param {any[]} history
 * @param {any} opts
 */
export async function tryModelPlan(question, history = [], opts = {}) {
  const rawStore = useAppStore()
  // 班委端单班作用域（缺陷批 2）：AI 读侧一律走绑定班口径（辅导员端恒为原 store）
  const store = scopedStoreForAi(rawStore, resolveClassScope(rawStore))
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
  const exec = executePlan(/** @type {any} */ (rec.plan), store, { msgId: opts.msgId })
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

/** 真的要进模型兜底前把等待阶段拨到 model。 */
export function enterModelWait() {
  if (llmAvailable() && !noModel.value) waitPhase.value = 'model'
}
