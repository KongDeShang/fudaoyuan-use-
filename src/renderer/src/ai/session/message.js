// @ts-check
import { reactive } from 'vue'
import { traceForAnswer } from '../../utils/ai/agentTrace'
import { getTimeStr } from './helpers'

const MODEL_QUERY_NOTE = ''
const MODEL_AGENT_NOTE = ''
const MODEL_PLAN_NOTE = ''

/**
 * 组装一条 AI 回答消息（T2-B3 第一刀）：只做字段拼装，不读写 store、不 await。
 * id 由调用方自增后传入。
 * @param {Record<string, any>} input
 */
export function buildAssistantMessage({
  id, answer, msgWrite, writeItems, turn, routeDecision, askText, q, opts,
  agentTrace, viaModel, agentUsed, planUsed, engineCorrections,
  tierGap, tierGapAction, tierGapNote, failure
}) {
  return reactive({
    id,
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
      ? [{ role: 'think', text: answer.thinking }].concat(/** @type {any} */ (traceForAnswer(askText, answer)))
      : /** @type {any} */ (traceForAnswer(askText, answer))),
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
     * 两块并列显示，理由见 narrate.js 顶部（小模型会把并列句意思改反，校验拦不住）。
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
    // A-1：这条回答的数字截至哪个时点（工具执行时刻），界面据此展示「数据截至」。
    dataAt: new Date().toISOString(),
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
          diff: (msgWrite.diff || []).map((/** @type {any} */ d) => ({ field: d.field, label: d.label, old: d.old, new: d.new }))
        }
      : null,
    // 批量写提案（任务 6：AI 自动录入）—— 一句话拆出多条写操作时，消息上挂
    // 数组，界面逐条渲染确认卡。直接用 proposeWrite 返回的 items 组装
    // （引用已在手边，不必回队列按引用反查）；单条时走 writeProposal，这里 null。
    writeProposals: writeItems.length > 1
      ? writeItems.map((/** @type {any} */ it) => ({
          id: it.id,
          title: it.title,
          summary: it.summary || answer.text,
          status: 'pending',
          targetLabel: it.targetLabel || '',
          impact: it.impact || 1,
          impactUnit: it.impactUnit || '条记录',
          riskLevel: it.riskLevel || 'normal',
          riskText: it.riskText || '',
          diff: (it.diff || []).map((/** @type {any} */ d) => ({ field: d.field, label: d.label, old: d.old, new: d.new }))
        }))
      : null
  })
}
