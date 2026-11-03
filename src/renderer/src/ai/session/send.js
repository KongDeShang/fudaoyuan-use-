// @ts-check
import { useAppStore } from '../../stores/appStore'
import { answerQuestion } from '../../ai-core/answer'
import { beginAiTurn } from '../../ai-core/aiTelemetry'
import { failureFor, inferFailureCode } from '../../ai-core/failureReason'
import { progressFromEvent } from '../../ai-core/progress'
import { analyzeRoles } from '../../ai-core/roleResolver'
import { routeQuestion } from '../../ai-core/router'
import { scopedStoreForAi, resolveClassScope } from '../../ai-core/classScope'
import { createTurnBudget } from '../../utils/ai/latencyBudget'
import { counters } from './counter'
import { buildAssistantMessage } from './message'
import { buildDirectTurn } from './directTurn'
import { applyReplyPlan, applyTierGap, streamFinalAnswer } from './finalize'
import { runComplexAgent } from './complexAgent'
import { runModelFallback } from './modelFallback'
import { authorRewrite, retryPendingAuthor } from './authorRewrite'
import { tryRagAnswer } from '../../utils/ai/rag'
import { narrateMessage } from './narrateMessage'
import { persistConversation } from './persistence'
import {
  absorbIntoMemory, agentPriorityEnabled, buildModelHistory,
  enterModelWait, tryAgent, tryCasualChat, tryModelPlan, tryModelQuery
} from './modelCalls'
import {
  aiContext, busy, busySince, inputText, llmState, llmTierId, liveAnswer, liveProgress,
  liveThinking, messages, noModel, pendingAsk, refreshStatus, setAiContext, waitPhase
} from './runtime'
import { getTimeStr } from './helpers'
import { turnState } from './turnState'

/** 一次提问的完整回合管线（T2-B3 part 7）：规则/直答/模型/收尾。
 * @param {any} text
 * @param {any} opts
 */
export async function sendMessage(text, opts = {}) {
  const q = String(text == null ? inputText.value : text).trim()
  if (!q) return
  /**
   * 批 3（2026-11-03）：busy 期间的新提问**排队**而不是静默丢弃。
   *
   * Agent 一次跑 30–90s（CPU），期间用户想到下一个问题是最自然的节奏——
   * 原先 `if (busy) return` 把打好的字直接丢掉，界面还不解释。
   * 排队规则：上限 1 条、后到覆盖先到（最新意图优先）；用户消息此刻不上屏
   * （真正发送时才上屏，被覆盖的那条不能留成没有回答的孤儿）。
   * `opts.onQueued(replaced)` 由界面接：提示「已排队 / 已更新排队的问题」。
   */
  if (busy.value) {
    const replaced = !!pendingAsk.value
    pendingAsk.value = q
    inputText.value = ''
    if (typeof opts.onQueued === 'function') opts.onQueued(replaced)
    return
  }
  const turn = ++turnState.seq
  const traceTurn = beginAiTurn({ turnId: turn, routeSource: 'routeQuestion' })
  const store = /** @type {any} */ (useAppStore)()
  // 班委端单班作用域（2026-11-03 缺陷批 2）：AI 的一切取数走这个代理——
  // 规则引擎/路由/工具层/模型查询读到的都是绑定班口径的数据；写入（mutation）
  // 仍走原始 store，不经过代理。辅导员端 resolveClassScope 恒返回 null，行为不变。
  const aiStore = scopedStoreForAi(store, resolveClassScope(store))

  const userMsgList = /** @type {any[]} */ (messages.value)
  userMsgList.push({ id: ++counters.msg, role: 'user', content: q, time: getTimeStr(), turnId: turn })
  const priorMessages = /** @type {any[]} */ (messages.value).slice(0, -1)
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
  turnState.typingAbort = /** @type {any} */ (ctrl)

  // ① 写意图**先于**规则层：用户是**想让我办事**（记谈话/建待办/记考勤/改档案），
  //    不是查数。规则层只认查询，会把「记一下：李伟谈了30分钟」误判成查学生档案 ——
  //    所以写意图要在规则层前面拦截；提不出合法提案（没学生/缺内容）再退回规则层。
  //    规则层提取参数、校验、入确认队列，等用户点头才落库（见 writeConfirm）。
  let answer
  if (opts.context) setAiContext(opts.context)
  const roles = analyzeRoles(opts.ask || q, { context: aiContext, store: aiStore, history: priorMessages })
  const askText = roles.normalized
  const routeDecision = routeQuestion(askText, { store: aiStore, context: aiContext, history: priorMessages })
  const budget = createTurnBudget(routeDecision.route, opts.budget || routeDecision.budget)
  const onProgress = (/** @type {any} */ event) => {
    if (turn !== turnState.seq) return
    liveProgress.value = /** @type {any} */ (progressFromEvent(event))
  }
  /** 写提案项（检测到写意图时由 proposeWrite 返回；否则 null） */
  let msgWrite
  const writeItems = []
  const direct = buildDirectTurn({ q, askText, roles, routeDecision, store, opts, context: aiContext })
  answer = direct.answer
  msgWrite = direct.msgWrite
  for (const item of direct.writeItems) writeItems.push(item)

  // ② 规则层：永远先算出来，是这一层的底线答案。**不能**把用户原话直接丢给模型当 prompt ——
  //    模型只做"把已核实的结论改写成通顺中文"，不做问答。
  if (!answer) {
    try {
      answer = answerQuestion(askText, aiStore, { suggest: opts.suggest, shape: opts.shape })
    } catch (caught) {
      // 出错也是"内置这一层"在说话，所以照样落在气泡里，不新造一种形态
      const broken = '抱歉，统计出错了：' + (caught && caught.message)
      const msgList = /** @type {any[]} */ (messages.value)
      msgList.push({
        id: ++counters.msg,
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
      // 这一轮的信号还没进入打字机就结束了：清掉，别让下一次「停止」对着一份
      // 从未用过、也不会再有字出来的信号谎报 typing=true（与正常收尾的 finally 同口径）。
      if (turnState.typingAbort === ctrl) turnState.typingAbort = null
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
  /** Agent 的推理过程（第 3 期）：只有 Agent 那一支会填，其余是 null */
  let agentTrace = null
  /** 这一条是不是 **Agent（多步工具）** 答的（阶段 2：界面据此挂「本地模型思考 · 多步工具」） */
  let agentUsed = false
  let planUsed = false
  let engineCorrections = 0
  /** 这一条兜底是不是"答不了、原因在档位"（决定气泡下面挂不挂档位/下载出口） */
  let tierGap
  /**
   * 那个出口该是哪一个（'' | 'download' | 'upgrade'）。
   * 与 `tierGap` 分开两个字段是有意的：`tierGap` 是"要不要给出口"，
   * 这个是"给哪个出口" —— 合成一个字符串会让"给了出口但动作认不出"变成静默无按钮。
   */
  let tierGapAction
  /** 档位话术（一行淡字提示）。批次 4 起**不再拼进正文**，由气泡底部单独渲染。 */
  let tierGapNote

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
  const complex = await runComplexAgent({
    answer, msgWrite, askText, store: aiStore, budget, onProgress,
    agentPriorityEnabled, tryAgent, buildHistory: buildModelHistory, enterModelWait
  })
  if (complex) {
    answer = complex.answer
    agentTrace = complex.agentTrace
    agentUsed = complex.agentUsed
    viaModel = complex.viaModel
  }

  if (answer.id === 'help' && !msgWrite && !answer.skipModel) {
    enterModelWait()
    const fb = await runModelFallback({
      answer, askText, store: aiStore, budget, onProgress,
      buildHistory: buildModelHistory,
      tryAgent, tryModelPlan, tryModelQuery, tryRagAnswer, tryCasualChat,
      agentPriorityEnabled,
      streamThinking: (/** @type {any} */ t) => { if (turn === turnState.seq) liveThinking.value += t },
      streamAnswer: (/** @type {any} */ t) => { if (turn === turnState.seq) liveAnswer.value += t },
      nextMsgId: () => counters.msg + 1
    })
    answer = fb.answer
    msgWrite = fb.msgWrite
    viaModel = fb.viaModel
    agentUsed = fb.agentUsed
    planUsed = fb.planUsed
    engineCorrections = fb.engineCorrections
    agentTrace = fb.agentTrace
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
  const gapInfo = applyTierGap(answer, {
    opts,
    modelState: noModel.value ? 'noModel' : llmState.value,
    modelTierId: llmTierId.value
  })
  tierGap = gapInfo.tierGap
  tierGapAction = gapInfo.tierGapAction
  tierGapNote = gapInfo.tierGapNote

  answer = applyReplyPlan(answer, {
    q, routeDecision, history: priorMessages, viaModel, context: aiContext, turn
  })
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
  const msg = buildAssistantMessage({
    id: ++counters.msg, answer, msgWrite, writeItems, turn, routeDecision, askText, q, opts,
    agentTrace, viaModel, agentUsed, planUsed, engineCorrections,
    tierGap, tierGapAction, tierGapNote, failure
  })

  traceTurn.markFirstFeedback()
  const assistantMsgList = /** @type {any[]} */ (messages.value)
  assistantMsgList.push(msg)

  try {
    await streamFinalAnswer({ msg, answer, ctrl, streamed, opts })
  } finally {
    busy.value = false
    waitPhase.value = 'idle'
    // 流式缓冲只服务于"生成中"的忙态气泡；定型后清掉，别让下一轮/下一次渲染读到旧字。
    liveAnswer.value = ''
    liveThinking.value = ''
    liveProgress.value = null
    // 这一轮的信号到此为止：不清掉的话，下一次点「停止」会去 abort 一个早就
    // 结束的信号（abort 一个已结束的信号不报错，但 `typing` 会谎报成 true）。
    if (turnState.typingAbort === ctrl) turnState.typingAbort = null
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
  if (turn === turnState.seq) await refreshStatus()
  // 主笔待补：模型在这一轮之前没就绪、现在刚就绪时，补跑最近一条未主笔的
  // 规则答案（每轮只补一次；见 authorRewrite 的 pending 语义）
  if (turn === turnState.seq) {
    retryPendingAuthor().catch(() => { /* 补跑绝不许把这一轮带崩 */ })
  }

  /**
   * ③ 模型层（主笔 → 润色）：**在权威结论上屏之后**才动。顺序是刻意的，两条都不能反 ——
   *   · 它慢（本地模型一次数秒到几十秒），挡在答案前面就是把"秒回"换成"盯着转圈等模型"；
   *   · 先上屏再升级，结果回来只替换同一个气泡的正文，位置不跳。
   * 所以这里**不 await**：后台事，输入框此刻已经恢复可用了。
   *
   * 主笔优先（2026-11-03）：数据查询先让模型写全文（过对账才替换）；主笔没接手
   * （档位不够/对账不过/未就绪）才落到叙述润色。两条路共用 applyPrimaryText 的
   * 替换机制，同一气泡只被模型文本接管一次。
   *
   * 批 2（2026-11-03）：把名册传下去。名单在手，narrateConclusion 才能对含姓名的
   * 结论做占位符化（{{s1}}），实体核对也随之启用。名单为空时叙述层自动退回旧行为。
   */
  if (turn === turnState.seq) {
    // 名册也走单班作用域：叙述层的姓名占位符与实体核对只认本班（缺陷批 2）
    const roster = ((aiStore && aiStore.students) || [])
      .map((/** @type {any} */ s) => (s && s.name) || '')
      .filter(Boolean)
    const narrateAfter = () => {
      if (turn !== turnState.seq) return
      narrateMessage(msg, answer, { names: roster }).catch(() => { /* 叙述层绝不许把这一轮带崩 */ })
    }
    authorRewrite(msg, answer, { askText, route: routeDecision.route })
      .then((/** @type {boolean} */ took) => { if (!took) narrateAfter() })
      .catch(() => { if (turn === turnState.seq) narrateAfter() })
  }

  /**
   * 批 3：当前轮完整结束，排队中的下一问自动发出（见开头的排队分支）。
   * 不 await——那是新的一轮，有自己的 turn / busy 生命周期；await 会把两轮的
   * 栈与异常耦在一起。放在叙述层之后：叙述层不阻塞（catch 兜底），但先让它
   * 启动完再开下一轮，两轮的叙述不会在毫秒级竞争（narrateMessage 的 narrating
   * 守卫本就会让后者如实跳过并留言，这里只是让顺序可预期）。
   */
  if (pendingAsk.value) {
    const next = pendingAsk.value
    pendingAsk.value = ''
    void sendMessage(next)
  }
}

/**
 * 一次只润色一条（本地模型单会话）。这个开关是模块级的：narrateMessage 是
 * 唯一入口，进出都靠 try/finally 收，不会漏成"永远正忙"。
 */
