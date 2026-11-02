/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 本地模型叙述层
 *
 * 把规则层已经核实的结论（纯文本）交给本地模型改写成"人话"。
 * 铁律（与"可审计 AI"叙事一致）：
 *   · 模型不参与任何数字计算，只润色表达；
 *   · 任何环节失败（浏览器模式 / 引擎未就绪 / 生成失败 / 输出为空 / 校验不过）
 *     都回退 —— 规则层答案照常展示，**不假装成功**，并给出具名 reason 供界面如实标注；
 *   · 生成文本中的数字必须 ⊆ 原结论数字（verifyNumbersSubset 兜底）；
 *   · 生成文本必须**真的在复述结论**，反问/复读 prompt 的一律回退（verifyNarrationShape）——
 *     数字校验管内容、这条管形状，两件事互不替代。
 *
 * 与徐工原版的差异：**删掉了 persona 维度**。本项目不带人设（只做中立润色），
 * 于是 persona 从 prompt 与缓存键里一并消失 —— prompt 少一个分支，缓存少一个维度。
 *
 * ── 接线（已接）────────────────────────────────────────────────
 * 调用点是 `chatSession.narrateMessage`，时机在**权威结论上屏之后**（不 await）：
 * 小模型一次要数秒，挡在答案前面就是把"秒回"换成"等模型"，而这一层只是锦上添花。
 * 结果写进消息的 `content`，状态写进 `narration`（'none'|'running'|'done'），
 * 失败原因经 `narrateFallbackLabel` 写进 `narrationLabel`，由 AiChatPanel 按
 * 「权威结论在上、润色在下」两块并列展示。
 *
 * 两条**已知且接受**的代价（不是待办，是取舍）：
 *   · 小模型纯 CPU 每次生成数秒 —— 所以它不挡答案、不占输入框，且同结论有内存缓存；
 *   · 并列句语义反转那类错误**校验拦不住**（"有 2 条待跟进，已结案 1 条"→
 *     "已结案的 1 条待跟进"：数字全在、子集关系也对、形状正常，判 PASS）。
 *     拦不住就只能并排给人对照，并在标签上写明"仅供参考"——
 *     **复制结论/报告页一律只取 authority**，润色文本一个字都不进这些出口。
 */
import { llmAvailable, llmStatus, llmGenerate, llmLoad } from '../llmClient'
import {
  verifyNarrationShape, verifyNotPromptEcho, verifyNarrationComplete, normalizeNarrated
} from './narrateValidators'
import { buildAuthority, applyPlaceholders } from './verifier'
import { guardNarration } from './answerGuard'
import { editionPersona } from '../../ai-core/persona'

/** HTML 转纯文本（去掉标签与空白压缩），供 prompt 使用 */
export function htmlToText(/** @type {any} */ html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ============================================================
// 体验优化：润色开关 + 结果缓存
// ============================================================

/**
 * 用户可关闭"本地模型润色"。
 * 关闭后叙述层不再被调用，直接展示规则层原始结论 ——
 * 慢机器上避免等待感。持久化在 localStorage（仅界面偏好，不进备份）。
 *
 * 开关本体在**本地模型页**（ModelHub 的 hero 那一排），全项目只此一个 ——
 * 同一件事在两处各摆一个开关，迟早会分叉。它还兼管"启动要不要预热模型"，
 * 见 App.vue 的 warmUpLocalModel。
 */
const NARRATION_KEY = 'edu-workbench:narration-enabled'

export function isNarrationEnabled() {
  // 默认开启（用户决策）：只有显式存过 '0' 才算关闭。
  if (typeof localStorage === 'undefined') return true
  return localStorage.getItem(NARRATION_KEY) !== '0'
}

export function setNarrationEnabled(/** @type {any} */ enabled) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(NARRATION_KEY, enabled ? '1' : '0')
}

/**
 * 叙述结果缓存：同一结论（同原文）的润色结果直接复用，不再重复生成。
 * 小模型纯 CPU 每次生成要数秒，而"同一个问题反复问"是高频场景。
 * 仅内存缓存（刷新失效），最多 50 条，LRU 淘汰；内容已经过数字不变量校验才入缓存。
 */
const narrateCache = new Map()
const NARRATE_CACHE_LIMIT = 50

/** @param {any} key */
function cacheGet(key) {
  const v = narrateCache.get(key)
  if (v === undefined) return undefined
  // LRU：命中后移到末尾（Map 保持插入顺序，淘汰时取第一个即最久未用的）
  narrateCache.delete(key)
  narrateCache.set(key, v)
  return v
}

/** @param {any} key @param {any} value */
function cacheSet(key, value) {
  if (narrateCache.has(key)) narrateCache.delete(key)
  narrateCache.set(key, value)
  while (narrateCache.size > NARRATE_CACHE_LIMIT) {
    narrateCache.delete(narrateCache.keys().next().value)
  }
}

/**
 * 叙述 prompt（2026-11-03 批 2：从「逐条复述」升级为「基于事实撰写」）。
 *
 * 复述模式的天花板：模型只是格式重排器，答案永远带着模板腔。撰写模式允许它
 * 组织语言、合并要点、抓重点——但事实边界不变：数字、姓名、班级、日期、比例
 * 只能来自下方文本，护栏（数字/方向/实体三核对）照旧在输出侧拦。
 *
 * 「只润色」的旧措辞没有保留开关：护栏拦得住的放行、拦不住的回退，两版 prompt
 * 的差别只在表达自由度，回滚等价于改回本函数（代码级参数，见计划批次 2）。
 *
 * hasNames：本次结论做过姓名占位符化（{{s1}} 等）时，模型侧的对应指令——
 * 告诉它这些标记代表学生、原样保留（系统回填真名）。**不解释**标记的含义之外，
 * 不要让模型对标记做任何"翻译"（写成"该同学"会丢名，输出侧有 name-dropped 核对）。
 */
export function buildNarratePrompt(/** @type {any} */ conclusionText, { hasNames = false } = {}) {
  const text = String(conclusionText || '').trim()
  if (!text) return ''
  const persona = editionPersona()
  const lines = []
  lines.push(`你是${persona.platformName}的数据叙述助理。请基于下面这段已核实的事实，撰写几句通顺自然的中文说明，给${persona.audience}看。`)
  lines.push('可以直接组织语言、合并要点、突出重点，不必逐条翻译。语气像熟悉学生工作的同事：自然、简洁、有分寸；不用客服腔，不堆术语，不写大标题，也不要为了显得热情而加多余感叹。')
  lines.push('要求：只依据下面的文本，禁止新增、推测或改写任何数字、姓名、班级、日期、比例等事实；文本中的数字必须原样保留。')
  if (hasNames) {
    lines.push('文本中的 {{s1}}、{{s2}} 这类标记代表具体学生：请把它们当作姓名原样写进句子（系统随后会自动替换为真名），不要展开解释、不要改名、也不要换成"该同学"这类称呼。')
  }
  lines.push('重要：不要使用任何序号、编号或项目符号（如 加括号的编号、第一、其一），直接按要点自然连成通顺的话。')
  lines.push('重要：不要提到文本中没有的任何学生、班级或数值。')
  lines.push(hasNames ? '事实如下（已核对）：' : '原结论如下：')
  lines.push(text)
  return lines.join('\n')
}

/**
 * 姓名占位符化（批 2）：把结论里的学生名换成 {{sN}}，真名不进 prompt。
 *
 * 规则：
 *  · 只对**这段文本里实际出现**的名字编号（名单 300 人时不占 300 个位）；
 *  · 同名多次出现共用同一个占位符——回填后值一致，不会错位；
 *  · 名单按**长度降序**替换，防"张伟"吃掉"张伟杰"的前缀（与 queryByStudent 的
 *    整名口径同一思想：部分匹配的歧义靠长名优先消解）；
 *  · 顺带解决了 normalizeNarrated 的序号清洗误伤名单的问题（"丁一、李四"被
 *    `[一二三四五六七八九十]{1,3}[、.．]` 吃成"丁李四"）——清洗发生在占位符
 *    文本上，名单天然免疫。这正是旧版"带姓名的结论不送叙述层"那条铁律的成因
 *    （见 narrateValidators 的说明），占位符化之后铁律改为"送占位符、不送真名"。
 */
export function anonymizeNames(/** @type {any} */ text, /** @type {any} */ names = []) {
  const t = String(text || '')
  const list = [...new Set((Array.isArray(names) ? names : [])
    .map((/** @type {any} */ n) => String(n || '').trim())
    .filter((/** @type {any} */ n) => n.length >= 2))]
    .sort((a, b) => b.length - a.length)
  const mapping = /** @type {Record<string, string>} */ ({})
  let counter = 0
  for (const name of list) {
    if (!t.includes(name)) continue
    mapping[name] = `{{s${++counter}}}`
  }
  let out = t
  for (const name of list) {
    const ph = mapping[name]
    if (ph) out = out.split(name).join(ph)
  }
  return { text: out, mapping }
}

/**
 * 占位符回填：把 {{sN}} 还原为真名。与 applyPlaceholders（数字）同思想——
 * 回填出来的名字不可能错。返回 unresolved：模型输出了映射之外的 {{sK}}
 * （改写了标记）时它 >0，调用方按失败处理，不做模糊修补。
 */
export function restoreNames(/** @type {any} */ text, /** @type {any} */ mapping = {}) {
  let out = String(text || '')
  for (const [name, ph] of Object.entries(mapping || {})) {
    out = out.split(String(ph)).join(name)
  }
  const unresolved = (out.match(/\{\{s\d+\}\}/g) || []).length
  return { text: out, unresolved }
}

/**
 * 这一档"一次大约能吐多少汉字"——用来发现**输出被上限掐断**。
 *
 * 数据来源是主进程 `llm:status` 报回来的档位 `maxTokens`（见 llmEngine 的 modelInfo）。
 * 不在这里抄一张"哪一档多少 token"的表：那是 ModelRegistry 的事，抄一份就会分叉。
 *
 * 换算取 Qwen 系列对中文的经验值（约 1 token ≈ 1.4 个汉字）**再打九折**：
 * 宁可把阈值估低一点（少判几次截断），也不要估高 —— 估高的代价是把完整润色误判成
 * 截断而丢掉它，那正是这个函数想避免的反面。
 *
 * ⚠️ 只用 `tier.maxTokens`（narrate 模式），不要用 qa 模式那个翻倍后的值：
 * 叙述走的是 narrate（见 llmEngine 里 `mode === 'qa' ? Math.min(base*2, 2048)` 那一支）。
 *
 * @param {any} status llmStatus() 的返回值
 * @returns {number} 0 = 拿不到上限（测试 / 浏览器 / 引擎未就绪）→ 守卫保持静默
 */
export function outputCharBudget(status) {
  const maxTokens = Number(status && status.info && status.info.maxTokens) || 0
  if (!(maxTokens > 0)) return 0
  return Math.floor(maxTokens * 1.4 * 0.9)
}

/**
 * 单次叙述（非流式版本，签名与流式一致）。
 *
 * **这就是 chatSession 用的那个入口**：气泡里的润色块是等这一整段校验通过之后
 * 才出现的，所以不需要增量 —— 边生成边往界面上写，一旦数字或形状校验没过就得
 * 把已经显示出去的字再收回来，那是"假装成功"的另一种写法。
 *
 * @param {string} text 结论纯文本
 * 返回形状照实写全 —— 失败时这里还会带 `error`（实现层原文，只给日志），
 * 缓存命中带 `cached`；`hit` / `violations` / `placeholders` 三个都是**校验器原样带回的**
 * 东西，形状由那边决定（`hit` 是判据名、`placeholders` 有时是条数有时是清单），
 * 这一层只转发、不解释，所以按事实写成 any，不硬套一个形状（我前两版都猜错了）。
 * `mode` 写成 `string` 而不是 `'local'|'fallback'`：它的值由上面那些分支算出来，
 * TS 推成 string，为它到处加字面量断言不值当（取值范围见下面那行说明）。
 *
 * @returns {Promise<{mode:string, text?:string, reason?:string, error?:string, cached?:boolean,
 *   hit?:any, violations?:any, placeholders?:any}>}
 *   mode 只会是 local / fallback 两个之一。
 */
export async function narrateConclusion(text, opts = {}) {
  return narrateConclusionStream(text, opts)
}

/**
 * 流式叙述：增量通过 onChunk 回调。
 *
 * 守卫顺序是刻意的，**每一步都给出具名 reason**，让界面能如实说明"这次没润色，因为…"：
 *   开关关闭 → 浏览器模式 → 引擎未就绪 → 结论为空 → 缓存命中 → 生成
 *   → 输出为空 → 占位符/姓名（批 2）→ 数字不变量 → 形状
 *
 * 批 2 的两个新守卫放在数字核对之前（它们是"结构事故"，比"数字对不对"更优先）：
 *   · placeholder-unresolved：模型改写了 {{sN}} 标记，回填不了；
 *   · name-dropped：回填后结论里出现过的某个名字一次都没出现——模型把 {{s1}}
 *     换成了"该同学"之类，数字全对也照退：**丢名就是丢事实**。
 *
 * ⚠️ onChunk 与占位符：增量回调里流出来的是**占位符文本**（真名只在回填后出现）。
 * 当前唯一入口 narrateConclusion 不带 onChunk（整段校验过后才上屏），所以安全；
 * 将来做"边生成边显示"时，这里必须先过占位符流式回填，否则 {{s1}} 会闪现在界面上。
 *
 * 目前**只被 narrateConclusion 调到**（也就是不带 onChunk 的那条路）。留着流式
 * 不是为了好看：它是这套守卫的完整形状，将来要做"边生成边显示"时改的是调用方，
 * 不是这里 —— 守卫顺序与具名 reason 一个字都不用动。
 *
 * @param {string} text 结论纯文本
 * @param {{ maxChars?: number, onChunk?: (t:string)=>void, entities?: string[],
 *   knownEntities?: string[], names?: string[] }} opts
 *   names（批 2）：本库名单。传了它，结论里的学生名先占位符化再送模型，
 *   实体核对（knownEntities）也随之启用；不传则与旧行为完全一致。
 */
export async function narrateConclusionStream(text, { maxChars = 1200, onChunk, entities = [], knownEntities = [], names = [] } = {}) {
  if (!isNarrationEnabled()) return { mode: 'fallback', reason: 'narration-off' }
  if (!llmAvailable()) return { mode: 'fallback', reason: 'browser' }

  const st = await llmStatus()
  // 这一档的输出上限（汉字估算）。守卫靠它区分"正常结束"与"被掐断"。
  const outBudgetChars = outputCharBudget(st)
  if (st.state !== 'ready' && st.state !== 'generating') {
    /**
     * 引擎是**懒加载**的：主进程只在 llm:load / llm:generate 里 ensureLoaded()，
     * 全项目没有任何地方在启动时加载它（原先只有 EDU_LLM_VERIFY 自检钩子会碰）。
     * 所以state 恒为 idle —— 原来这里直接回退，且 narrateFallbackLabel('idle')
     * 返回空串，界面上就是"润色层从没运行过"且一个字都不提示。这一脚必须补在这里：
     * 放在调用方（Ai.vue / ModelHub）会漏掉将来任何一个新调用方。
     *
     * 只对 idle 自动加载，**不**对 failed 重试：ensureLoaded 会把 failed 重置成
     * idle 再重来，于是每一句提问都要先吃一次失败的 6 秒加载。加载失败是有粘性的，
     * 该由「本地模型」页的「重新加载」明确触发，不该由提问触发。
     */
    if (st.state === 'idle') {
      const load = await llmLoad()
      if (!load || !load.ok) {
        return { mode: 'fallback', reason: 'load-failed', error: (load && load.error) || st.error }
      }
    } else {
      return { mode: 'fallback', reason: st.state || 'unknown', error: st.error }
    }
  }

  const plain = String(text || '').trim().slice(0, maxChars)
  if (!plain) return { mode: 'fallback', reason: 'empty-conclusion' }

  const cached = cacheGet(plain)
  if (cached) {
    // 缓存命中：文本已过数字不变量校验，直接回放（含流式回调，保持调用方行为一致）
    if (onChunk) onChunk(cached)
    return { mode: 'local', text: cached, cached: true }
  }

  /**
   * 批 2：名单可用时先占位符化——真名不进 prompt，normalizeNarrated 的序号清洗
   * 也发生在占位符文本上（名单免疫"丁一、"被吃的那类误伤）。
   * names 为空 = 调用方没有名单（旧调用方/测试），一切照旧。
   */
  const roster = [...new Set((Array.isArray(names) ? names : [])
    .map((/** @type {any} */ n) => String(n || '').trim())
    .filter((/** @type {any} */ n) => n.length >= 2))]
  const anon = anonymizeNames(plain, roster)
  const hasPlaceholders = Object.keys(anon.mapping).length > 0

  const r = await llmGenerate(buildNarratePrompt(anon.text, { hasNames: hasPlaceholders }), { onChunk, mode: 'narrate' })
  if (!r.ok || !r.text || !r.text.trim()) {
    /**
     * `busy` 是主进程的并发守卫（llm:generate 一次只放一条进来），它有自己的一句
     * 文案（`narrateFallbackLabel('busy')` —— "上一条还在处理，本条直接展示结论"）。
     * 别把主进程那句写给用户的完整错误原文当 reason 往下传：那不是这张表认识的键，
     * label 会退化成空串，于是这一条既没润色、也没解释 —— 回到"有的条目有润色、
     * 有的没有，而没有任何线索"那个老毛病上。
     *
     * `aborted` 单列一个 reason：那是**用户自己按了停止**（面板上那个「停止」），
     * 不是故障。混进 `r.error`（"…aborted…"那句实现层原文）会落进上面同一个坑：
     * 界面上一句解释都没有，看起来像是"点了停止，然后什么都没有发生"。
     */
    if (r.aborted) return { mode: 'fallback', reason: 'aborted' }
    /**
     * ⚠️ 这里**不能**把 `r.error` 当 reason 往下传。
     *
     * 上面那段说明早就把这件事讲明白了，但代码一直没照做：`r.error` 是主进程写的
     * 一整句实现层错误原文，它不是这张表认识的键，于是 `narrateFallbackLabel` 一路
     * 落到最后的 `return ''` —— **这一条既没润色、也没解释**，正好回到上面说的那个
     * "有的条目有润色、有的没有，而没有任何线索"的老毛病。
     *
     * 现在分三种，各有各的出路：
     *   · busy     → 主进程的并发守卫，有自己的那句文案；
     *   · 有 error → 'failed'（"本地改写暂不可用"），原始错误留在 `error` 里给日志用；
     *   · 空输出   → 'empty-output'（确实没什么可说的，**故意不提示**）。
     */
    if (r.busy) return { mode: 'fallback', reason: 'busy' }
    if (r.error) return { mode: 'fallback', reason: 'failed', error: r.error }
    return { mode: 'fallback', reason: 'empty-output' }
  }

  // 先在占位符文本上清洗（序号剥离不再误伤名单），再回填真名
  const cleaned = normalizeNarrated(r.text)
  const restored = restoreNames(cleaned, anon.mapping)
  if (restored.unresolved) {
    return { mode: 'fallback', reason: 'placeholder-unresolved' }
  }
  const out = restored.text
  // 丢名核对：结论里出现过的每个名字，回填文本里必须至少出现一次。
  // 模型把 {{s1}} 换成"该同学"时数字全对、形状也对，但名字没了——丢名就是丢事实。
  const dropped = Object.keys(anon.mapping).filter((/** @type {any} */ n) => !out.includes(n))
  if (dropped.length) {
    return { mode: 'fallback', reason: 'name-dropped', violations: [`name-dropped:${dropped.join('、')}`] }
  }
  const candidate = out
  // 权威底稿一份两用：applyPlaceholders 读它的 numbers 池，guardNarration 读它的
  // entities 允许集（批 2 并入 mapping 的键——结论里出现过的名字属于本次事实）。
  const authority = buildAuthority(plain, {
    entities: [...entities, ...Object.keys(anon.mapping)]
  })
  // 占位符回填（第 1 期）：模型写 {{n1}} 就把结论里第 1 个数字的**原值**填回去。
  // 回填出来的数字不可能错；模型照抄数字的老路也照走 —— 两条都留着，见 applyPlaceholders。
  const filled = applyPlaceholders(candidate, authority)
  const candidateFilled = filled.text
  // 形状与复读判的不是数字：一个判「这段是不是在复述结论」，一个判「是不是把指令吐回来了」
  const shape = verifyNarrationShape(candidateFilled)
  if (!shape.ok) {
    return { mode: 'fallback', reason: shape.reason, hit: shape.hit }
  }
  const echo = verifyNotPromptEcho(candidateFilled)
  if (!echo.ok) {
    return { mode: 'fallback', reason: echo.reason, hit: echo.hit }
  }
  // 截断：数字对、形状对、也没复读 prompt，但**这句话没说完**（输出被上限掐断）。
  // 放在数字核对之前：它是"排版事故"，比"数字对不对"更该优先解释 ——
  // 而且半句话根本不该进入核对（核对通过也不该上屏）。
  const complete = verifyNarrationComplete(candidateFilled, { maxChars: outBudgetChars })
  if (!complete.ok) {
    return { mode: 'fallback', reason: complete.reason, hit: complete.hit }
  }
  // 双轨核对（第 1 期）替代原先的 verifyNumbersSubset。强在三处：
  //   ① 按**值**比而不是按字符串比（权威写 15、模型写 15.0 不再误判成新数字）；
  //   ② 比**单位**（15% 写成 15 人：数字对、事实错）；
  //   ③ 比**方向**（下降写成上升：只比数字集合永远拦不住）。
  // 另加实体与不变量两类。批 2 起 knownEntities 并入名单（发现"提到了这次没问到的
  // 学生"）。判定与处置在 answerGuard —— 策略可换，核对的事实只有一份。
  const guard = guardNarration({
    text: candidateFilled,
    authority,
    knownEntities: [...new Set([...knownEntities, ...roster])]
  })
  if (guard.level === 'rollback') {
    const entity = guard.reasons.includes('entity-violation')
    return {
      mode: 'fallback',
      reason: entity ? 'entity-mismatch' : 'number-mismatch',
      violations: guard.reasons
    }
  }
  cacheSet(plain, candidateFilled)
  return { mode: 'local', text: candidateFilled, placeholders: filled.used }
}

/**
 * 回退原因的界面文案。界面只说"这次没润色，用的是内置结论"，不解释模型细节。
 *
 * 返回空串表示**不必提示**：`browser` 是网页预览环境（本来就没有模型，
 * 用户在浏览器里跑 dev 时不需要每句话都被提醒一次），`empty-*` 是没什么可润色的。
 * 反过来 `failed` / `load-failed` / `idle` 必须说 —— 那是"本该有改写却没有"，
 * 沉默才是真正会消耗信任的那种失败。
 *
 * 文案统一说"本地改写/原始结论"，不出现"模型""校验"等实现层术语
 * （2.8 P0-2 技术术语剥离）：用户只需要知道"这一条直接用了原始结论、为什么"。
 */
export function narrateFallbackLabel(/** @type {any} */ reason) {
  // 用户自己关掉的：不必每条都提醒（他记得自己关过）
  if (reason === 'narration-off') return ''
  // 带真实姓名的结论压根不送模型（answerDraft.js 那条闸门）。这不是"失败"，
  // 是**数据规则**，所以更要说出来：一屏上有的结论有润色块、有的没有，
  // 不说清楚就只能被理解成"这几条答得不好"或者随机故障。
  if (reason === 'contains-names') return '这条涉及学生姓名，就直接给你原始结论了'
  // 上一条还在生成（本地模型是单会话的，两条交错会互相打断）。这不是"失败"，
  // 是**这一次没轮到它** —— 但同样要说出来，否则用户看到的是"有的条目有润色、
  // 有的没有"，而没有任何线索解释为什么。
  if (reason === 'busy') return '上一条还在写，这条先给你结果'
  // 用户自己点的那一下「停止」。这不是失败，也不该沉默 —— 沉默的话，"停止"
  // 看起来就像没生效（结论原样在，润色本来就没出来）。说清楚它停的是什么。
  if (reason === 'aborted') return '按你的要求停下了，结论照上'
  if (reason === 'browser') return ''
  // 提到了本次事实之外的人：与「数字对不上」是两回事，分开说（用户该查的东西不同）
  if (reason === 'entity-mismatch') return '另一版提到了这次没问到的学生，就没有采用'
  if (reason === 'number-mismatch') return '另一版和你的数据对不上，就没有采用'
  // 批 2 的两个结构守卫：标记被模型改写（回填不了）/ 名字被模型丢掉（换成"该同学"）。
  // 两者都是"结构没对上"，用户该做的事一样：看原始结论（数字与名单都在里面）。
  if (reason === 'placeholder-unresolved') return '另一版没能对上原文的名单，就没有采用'
  if (reason === 'name-dropped') return '另一版没有保留这次提到的学生，就没有采用'
  // 截断单列一句：它的成因（结论太长、这一档一次写不完）与"和原始内容对不上"
  // 完全不同，用户该做的事也不同 —— 前者换更强的档位就能解决，后者不能。
  // ⚠️ 必须在下面那条 `startsWith('shape-')` **之前**，否则会被它先接走。
  if (reason === 'shape-truncated') return '这条结论较长，直接给你完整原文'
  if (String(reason || '').startsWith('shape-')) return '另一版和原始内容对不上，就没有采用'
  if (reason === 'failed') return '这次没能再顺一遍，结论照上'
  if (reason === 'load-failed') return '准备中，这次先用原始结论'
  if (reason === 'idle') return '本地改写尚未就绪，已展示原始结论'
  if (reason === 'empty-output' || reason === 'empty-conclusion') return ''
  /**
   * 认不出的 reason **不许再沉默**。
   *
   * 这里原来是 `return ''` —— 于是任何"加了新 reason 却忘了补文案"的改动，表现都是
   * **润色块静默消失**，而那正是这个文件反复在修的那类缺陷（见上面那段说明：
   * 沉默才是真正会消耗信任的失败）。给一句通用的话，至少让"这次没改成"看得见。
   *
   * 新增 reason 时记得在**上面**补一条专用文案；这条只是兜底。
   */
  return '本地改写未完成，已展示原始结论'
}
