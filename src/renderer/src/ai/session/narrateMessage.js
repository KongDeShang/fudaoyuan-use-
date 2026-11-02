// @ts-check
import { messages } from './runtime'
import { narrateConclusion, narrateFallbackLabel, isNarrationEnabled } from '../../utils/ai/narrate'
import { currentModelTierId, humanPrimaryTier } from './modelCalls'
import { persistConversation } from './persistence'

/**
 * 叙述层（T2-B3 part 7）：把已上屏的结论交给本地模型润色，结果补进同一条消息。
 */
let narrating = false

/**
 * 把一条已经上屏的权威结论交给本地模型润色，结果补进**同一个气泡**。
 *
 * 「送不送」的闸门（2026-11-03 批 2 起）：
 *  · `answer.narratable` 为真 → 送；
 *  · 不可叙述但 `containsNames` 且**调用方给了名单**（opts.names）→ 也送：
 *    narrateConclusion 内部会先把姓名占位符化（{{s1}}），**真名不进 prompt**——
 *    旧版"带姓名的一律不送"是为了防两件事：真名离开结论进入生成、以及序号清洗
 *    误伤名单，占位符化把两件都解了（见 narrate.js 的 anonymizeNames）；
 *  · 没给名单（旧调用方 / 测试）→ 维持旧行为，不送、只留一句"含姓名"的说明。
 *
 * 这里读 `containsNames` 仍然只为一件事：**挑一句回退文案**。
 *
 * 成功与失败都必须**看得见**：成功补一块「本地润色」，失败留一句具名原因
 * （"未通过数字校验"而不是闷掉）。不提示的只有两种：浏览器预览（本来就没有模型）、
 * 用户自己关掉了润色（开关就在面板上，不必每条结论下面再提醒一次）。
 *
 * **一次只润色一条**：本地模型是单会话的（主进程只有一个 activeController），
 * 两条生成交错会互相打断。撞上就跳过并如实说一句，而不是排队等 —— 排队的话
 * 用户看到的是"润色总比我的问题慢三步"，比没有更费解。
 *
 * @param {any} msg chatSession 里那条已经 push 进 messages 的消息（reactive）
 * @param {any} answer 规则层/模型层算出来的答案（读 .narratable / .containsNames / .text）
 * @param {{ names?: string[] }} [opts] 名单（store.students 的姓名）。给了它，
 *   含姓名的结论才能走占位符化路径；它同时启用叙述层的实体核对。
 * @returns {Promise<Object|null>} narrate 的原始结果（测试用），未触发时为 null
 */
export async function narrateMessage(msg, answer, opts = {}) {
  if (!msg || !answer) return null
  const roster = opts && Array.isArray(opts.names) ? opts.names : []
  const canAnonymize = roster.length > 0
  if (!answer.narratable && !(answer.containsNames && canAnonymize)) {
    // 不可叙述有两种原因，必须分开处理（answerDraft 专门为此单独暴露了 containsNames）：
    //   · 结论里带了学生姓名、又没有名单可占位符化 → 隐私规则，要说出来。不说的话，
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
    r = await narrateConclusion(plain, { names: roster })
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
  if (!messages.value.some((/** @type {any} */ m) => m && m.id === msg.id)) {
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
    // ② 档位在下限之上（小模型会把并列句意思改反）。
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
