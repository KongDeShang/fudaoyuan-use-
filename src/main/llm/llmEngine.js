/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）




/**
 * 辅导员工作平台 - 本地模型引擎（node-llama-cpp 封装）
 *
 * 职责：在主进程加载本地 GGUF 模型，向渲染端提供流式生成能力。
 * 设计立场（与"可审计 AI"叙事一致）：
 *   1. 本地模型只做"叙述层"——把规则引擎已核实的结论改写成人话，
 *      不参与任何数字计算（数字永远由规则引擎出，可审计）；
 *   2. 完全离线：模型文件随安装包内置（extraResources）或由用户显式下载；
 *      运行期无任何自动联网行为；
 *   3. 状态机清晰可观测：idle → loading → ready / failed → generating，
 *      任何失败都带原因，渲染端据此降级回模板叙述；
 *   4. 模型可插拔：档位元数据/自动选档在 ModelRegistry，
 *      会话加载/生成/释放在 ModelSession，本引擎负责状态机与 IPC。
 *
 * 仅主进程使用（node-llama-cpp 在渲染进程会崩溃）。
 */
const path = require('path')
const fs = require('fs')
const { app } = require('electron')
const ModelRegistry = require('./ModelRegistry')
const ModelSession = require('./ModelSession')
const { qaSystemPromptFor } = require('./qaPrompt')
const { buildChatPrompt } = require('./chatTemplate')
const { aiPersonaFor } = require('../../shared/productEdition')
const { resolveEdition } = require('../edition')
// 模型搜索根的唯一定义在 modelManager（见下方 modelRoots 委托说明）。
// 只取函数，不构成循环依赖：modelManager 不 require 本文件。
const { modelRoots } = require('./modelManager')

const { scanTiers, autoSelectTier, getTierMeta, resolveTier, normalizeModelTierId, totalMemoryGB } = ModelRegistry

/** 会话实例：管理当前档位的模型加载/生成/释放 */
const session = new ModelSession()

/**
 * 模型搜索根（双源）：
 *   1. resources/models（dev 用项目根 resources，打包后用安装目录 resources）——只读随包
 *   2. userData/models（用户下载/自放的模型）——可写
 *
 * 本文件不自己实现这一份，而是委托 modelManager。原版徐工两处各写一份，且**在开发模式下
 * 给出不同答案**：一处走 `app.isPackaged ? process.resourcesPath : <项目根>/resources`，
 * 另一处走 `process.resourcesPath || ''` —— 开发模式下后者指向 electron 自带 resources、
 * 裸 node 下是 undefined（`path.join('', 'models')` 退化成相对路径）。净效果是"同一台机器上
 * 模型在哪"有两个答案：档位列表看得见随包模型，而安装状态/下载落点/删除看不见 ——
 * 删除功能正是踩在这个分歧上。现在只保留 modelManager 一处：存档位置只有一个人说了算。
 */

/** 档位偏好持久化（userData/model-pref.json） */
function prefPath() {
  try { return path.join(app.getPath('userData'), 'model-pref.json') } catch { return '' }
}
function readPref() {
  try { return JSON.parse(fs.readFileSync(prefPath(), 'utf8')) } catch { return {} }
}
function writePref(tierId = currentTierId) {
  try {
    fs.writeFileSync(prefPath(), JSON.stringify({ tierId }, null, 2), 'utf8')
  } catch (error) {
    // 写失败不阻塞切档，但必须留痕：偏好是"下次启动加载哪个档"的依据，
    // 静默失败会让用户遇到"明明切过档，重启又回去了"且查不到原因。
    console.warn('[模型] 档位偏好写入失败（下次启动可能回退到自动选档）：', error && error.message ? error.message : error)
  }
}

/**
 * 解析当前档位：优先取持久化偏好（且已安装），否则按内存自动选档。
 * 目录约定：<root>/<tier.id>/<file>。
 */
function resolveCurrentTierId() {
  const scanned = scanTiers(modelRoots())
  const rawPref = readPref().tierId
  const pref = normalizeModelTierId(rawPref)
  if (pref && scanned.find((/** @type {any} */ t) => t.id === pref && t.installed)) {
    if (pref !== rawPref) writePref(pref)
    return pref
  }
  const auto = autoSelectTier(scanned)
  if (auto && auto !== rawPref) writePref(auto)
  return auto
}

/**
 * 当前档位 id（可切换并持久化）。
 *
 * F5：**不在模块加载期解析** —— 原先 `let currentTierId = resolveCurrentTierId()`
 * 会让 require 链在 app.whenReady 之前就同步扫两轮模型目录（scanTiers →
 * existsSync/statSync），userData 在网络盘上时更明显。改成在 registerLlmIpc
 * 入口解析：所有读它的地方都在 IPC handler 里，那时必然已完成初始化。
 */
/** @type {any} */
let currentTierId = null

/**
 * 按档位解析模型文件绝对路径；找不到返回 null
 * @param {any} tier
 */
function resolveModelFile(tier) {
  for (const root of modelRoots()) {
    const p = path.join(root, tier.id, tier.file)
    if (fs.existsSync(p)) return p
  }
  return null
}

/**
 * 当前正在跑的那一次生成。
 *
 * **为什么从"一个 controller 变量"换成"一个 run 对象"**：本地模型是单会话的
 * （一个 ModelSession、一份 context sequence），两条生成同时跑会互相踩 ——
 * 而原来的 `let activeController = null` 是个单槽：第二次调用直接把它覆盖，
 * 于是 `cancel()` 只能命中后注册的那一条，**前一条再也停不下来**（它的信号没人
 * 拿着），用户点「停止生成」得到的是一次空操作加一句"已取消"，而屏幕上的字还在
 * 一个字一个字往外蹦。实测里它还能伪装成正常运行，因为最后 `llm:done` 照样发。
 *
 * 现在有两件东西要一起成立：
 *   1. `activeRun` 非空即"忙"—— 并发的第二次生成在入口就被挡下并如实说明；
 *   2. `settled` 在**这次生成彻底收尾之后**才 resolve（含 abort 之后的回滚），
 *      `cancel()` 等它 —— 否则渲染端"停止 → 立刻重发"会撞上并发守卫，
 *      用户看到的是一句莫名其妙的"上一条还没结束"。
 *
 * 用标志位而不是"activeController 非空"当忙闲判据，也是因为 cancel() 会先把
 * controller 摘掉（不摘的话第二次 cancel 会谎报成功，见 cancel 注释），
 * 而那时这次生成其实还在收尾。
 */
/** @type {any} */
let activeRun = null // { controller, settled }

let state = 'idle' // idle | loading | ready | generating | failed
let loadError = ''
/** @type {any} */
let modelInfo = null

/**
 * 内置系统提示词：把"可审计 AI"立场写死在引擎层
 * （模型只能润色，不能创造事实——与渲染端 prompt 双保险）
 *
 * 第 2 条把"姓名、班级"与数字并列，是本项目相对徐工的一处**刻意加强**：
 * 徐工的结论是设备型号/数值密集（"78.5 分""5 天"），数字白名单能兜住绝大部分幻觉；
 * 而辅导员场景是**中文姓名 + 班级名密集**（"计算机1班""张伟"），这两类都不在
 * verifyNumbersSubset 的覆盖范围内 —— 较小模型完全可能把"计算机1班"写成"计算机2班"，
 * 且数字校验、形状校验全过。prompt 层拦不住全部，但这是成本最低的一道。
 */
/** 当前产品形态（模块内缓存一次：运行期不会在辅导员/班委之间切换）。 */
/** @type {any} */
let _persona = null
function currentPersona() {
  if (!_persona) _persona = aiPersonaFor(resolveEdition())
  return _persona
}

/** @param {ReturnType<typeof aiPersonaFor>} persona */
function narratePrompt(persona) {
  return [
    `你是${persona.platformName}内置的本地叙述助手。`,
    `你的唯一任务：把用户给出的已经核实的结论，改写成 2-4 句通顺的中文，给${persona.audience}看。`,
    '硬性要求：',
    '1. 禁止新增任何数字、姓名、班级、日期、百分比或结论之外的事实；',
    '2. 原结论中的数字、姓名、班级必须原样保留，一字不改；',
    '3. 不得改变原结论的含义，不得输出"根据分析""综上所述"等前缀；',
    '4. 只输出改写后的文字本身。'
  ].join('\n')
}

/**
 * 自由问答专用系统提示（mode='qa'）。
 *
 * 为什么要有它：曾经**所有**生成都套上面那条叙述提示 —— 用户问"解释一下什么是学分绩点"，
 * 模型收到的系统指令却是"你的唯一任务是把结论改写成通顺中文、禁止新增事实、只输出改写文字"，
 * 与问题本身正面冲突。4B/8B 被这条提示压着，只能吐几句像"改写"的东西，于是显得
 * "没有真正接入模型能力"。这一档把模型放回"直接回答问题的助手"身份。
 */
/**
 * 结构化任务专用系统提示（mode='structured'，查询 / 规划）。
 *
 * 这些任务的指令完全写在 user prompt 里（"把问题转成一条 JSON 查询，只输出 JSON"、
 * "输出行动计划"），系统提示只需要"照做"，绝不能像叙述提示那样反过来压住它。
 */
/** @param {ReturnType<typeof aiPersonaFor>} persona */
function structuredPrompt(persona) {
  return `你是${persona.platformName}的内置本地助手。请严格按照用户给出的指令输出，不要额外发挥，不要重复指令本身。`
}

/**
 * 生成模式 → 系统提示。'narrate' 是历史默认，未显式指定的调用方沿用旧行为。
 * @param {any} mode
 * @param {any} persona
 */
function modePrompt(mode, persona) {
  return mode === 'structured' ? structuredPrompt(persona) : narratePrompt(persona)
}

/**
 * 组装 Qwen 系 chat 模板（手动构造，规避 wrapper 的 eogToken 空输出问题）
 *
 * v2.4 · Qwen3 强制思考：assistant 前缀后注入 `<|thinking_start|>`。
 * 实测（Qwen3-4B Q4_K_M）：不注入时模型首 token 即输出 `<|im_end|>` 被停止词
 * 截断（空回答）或格式乱；注入后先输出真实思考过程、再输出正式回答 ——
 * 所以**所有模式统一强制思考**，思考段由 ModelSession 流式切分（onThinking），
 * 结构化/叙述模式只消费回答段，不影响 JSON 解析与数字不变量。
 *
 * @param {string} userPrompt 渲染端已生成的内容（润色指令+结论 / 查询指令 / 问答）
 * @param {string} [systemPrompt] 该模式的系统提示，缺省用叙述提示
 */
/** 当前引擎状态（供 IPC 查询） */
function getStatus() {
  return {
    state,
    error: loadError,
    info: modelInfo,
    currentTierId,
    modelDir: modelRoots()[0] || null,
    // G-4：把实际上下文大小与 GPU offload 层数暴露出来 —— 否则「8B 上下文用不满」
    // 这类问题只能靠猜。模型未加载时为 null。
    runtime: session && typeof session.runtimeInfo === 'function' ? session.runtimeInfo() : null
  }
}

/**
 * 确保模型已加载（幂等）。
 * 返回 { ok, error?, info? }
 */
async function ensureLoaded() {
  if (state === 'ready' || state === 'generating') return { ok: true, info: modelInfo }
  if (state === 'loading') return { ok: false, error: '模型加载中，请稍候' }
  if (state === 'failed') {
    // 允许重试：清掉失败标记，重新走加载
    state = 'idle'
  }

  // 原写法是 `getTierMeta(currentTierId) || getTierMeta('light')`：把 'light' 写死之后，
  // 该档一旦被删/改名，两次 getTierMeta 都返回 null，下一行 `.id` 直接 TypeError。
  // resolveTier 改成"期望档 → 已装档里最低的那档 → 档位表第一项"，全程不写死 id。
  const tier = resolveTier(currentTierId, scanTiers(modelRoots()))
  currentTierId = tier.id
  const file = resolveModelFile(tier)

  state = 'loading'
  loadError = ''
  const started = Date.now()
  try {
    if (!file) {
      throw new Error(
        `模型文件不存在（档位：${tier.id} · ${tier.displayName}）\n` +
        `请将 GGUF 放入 resources/models/${tier.id}/ 或 userData/models/${tier.id}/，再到「本地模型」页切换。`
      )
    }

    await session.load(tier, file)

    const stat = fs.statSync(file)
    modelInfo = {
      name: tier.displayName,
      file: tier.file,
      size: stat.size,
      path: file,
      loadMs: Date.now() - started,
      tierId: tier.id,
      capabilities: tier.capabilities,
      /**
       * 上下文与输出上限一并报给渲染层（2.4）。
       *
       * 为什么渲染层需要它们：叙述层要判断"这一档一次能吐多少字"才能发现
       * **输出被掐断**（`narrateValidators.verifyNarrationComplete`）。原先这两个数
       * 只活在主进程，渲染层只能猜 —— 而猜错的表现就是屏幕上出现半句话，
       * 或者反过来把正常的短润色全部误判成截断。
       * 它们本来就是"模型是什么"的一部分，与 name/file/size 同源，放在这里不新增口径。
       */
      contextSize: tier.contextSize,
      maxTokens: tier.maxTokens
    }
    state = 'ready'
    return { ok: true, info: modelInfo }
  } catch (err) {
    state = 'failed'
    loadError = err && err.message ? err.message : String(err)
    return { ok: false, error: loadError }
  }
}

/**
 * 生成文字（流式回调 onChunk / onThinking）
 * @param {string} prompt
 * @param {any} onChunk 回答段增量
 * @param {AbortSignal} signal
 * @param {'narrate'|'structured'|'qa'} [mode] 决定用哪套系统提示；缺省 narrate（历史行为）
 * @param {(text: string) => void} [onThinking] 思考段增量（Qwen3 双段输出，v2.4）
 */
async function generate(prompt, onChunk, signal, mode = 'narrate', onThinking, noThink = false) {
  const loaded = await ensureLoaded()
  if (!loaded.ok) return { ok: false, error: loaded.error }

  state = 'generating'
  const started = Date.now()
  try {
    const tierId = (session && session.tierId) || currentTierId
    const persona = currentPersona()
    const systemPrompt = mode === 'qa'
      ? qaSystemPromptFor(tierId, resolveEdition())
      : modePrompt(mode, persona)
    const built = buildChatPrompt(prompt, systemPrompt, { noThink })
    const tier = /** @type {any} */ (session).tier
    // 自由问答要尽量给足输出额度，但不能让「提示词 + 输出」超上下文窗（超了
    // node-llama-cpp 会报错或静默丢字）。按档位 contextSize 动态算：
    // 公式收在 ModelSession.qaMaxTokens（纯函数，可单测），这里不另写一份。
    let maxTokens
    if (mode === 'qa') {
      maxTokens = ModelSession.qaMaxTokens((tier && tier.contextSize) || 2048, built.length)
    }
    const res = await session.generate(built, onChunk, signal, { maxTokens, onThinking, noThink, mode })
    const result = {
      ok: res.ok,
      text: res.text || '',
      thinking: res.thinking || '',
      elapsedMs: Date.now() - started,
      tierId: res.tierId,
      hitLimit: !!res.hitLimit
    }
    state = 'ready'
    return result
  } catch (err) {
    const msg = err && err.message ? err.message : String(err)
    const aborted = !!(err && (err.name === 'AbortError' || /abort/i.test(msg)))
    // 中断不视为失败：回到 ready 可继续用
    state = aborted ? 'ready' : 'failed'
    if (!aborted) loadError = msg
    return { ok: false, error: msg, aborted }
  }
}

/** 并发生成被挡下时给用户看的原话（渲染端直接显示，别在两处各写一句） */
const BUSY_MESSAGE = '本地模型一次只能处理一条生成，上一条还没结束。请稍等，或点「停止生成」后再试。'

/**
 * 是否有生成正在进行（含"已 abort、正在回滚状态"的那段尾巴）。
 * 供 IPC 层与档位切换共同判断，别各自去看 activeRun 的字段。
 */
function isGenerating() {
  return !!activeRun
}

/**
 * 等这次生成彻底收尾的上限。
 *
 * abort 之后 node-llama-cpp 一般几十毫秒内就会把 generateCompletion 拒掉，
 * 但这个"一般"不该变成"必然后果"：真遇上一个不理会中断的实现，
 * `cancel()` 会把 IPC 一直挂着，界面上的「停止生成」变成永久转圈 ——
 * 比原来的毛病更难查。到点就如实返回"已请求取消"，不装成已经收干净。
 */
const CANCEL_WAIT_MS = 3000

/**
 * 中止当前生成，并等它真的收尾。
 *
 * @returns {Promise<boolean>} 是否**确实中止了一次进行中的生成**
 *
 * 返回值必须可信：界面拿它决定报不报"已取消"。
 * 原先只要 controller 非空就返回 true，而它只在 cancel() 里被清空 ——
 * 一次生成正常跑完之后它仍然挂着，于是用户再点一下"停止"（或者点的是上一次
 * 请求的按钮）会得到一个 abort 在已结束信号上的空操作，却照样回报"已取消"。
 * 现在生成结束即撤下 run（见 llm:generate），这里再按 `signal.aborted`
 * 兜一层：信号已经中止过，就说明这一轮早已结束，不算取消。
 */
async function abortActiveGeneration() {
  const run = activeRun
  if (!run || run.controller.signal.aborted) return false
  try { run.controller.abort() } catch { /* 忽略：abort 本身失败也不该抛给 IPC */ }
  // 等它真的从 generating 里退出来再回话。不等的话，渲染端"停止→立刻重发"
  // 会撞上并发守卫：用户按了停止、又马上问了下一句，得到的却是一句
  // "上一条还没结束"，而他明明刚停过。
  let timer = null
  await Promise.race([
    run.settled,
    new Promise(resolve => { timer = setTimeout(resolve, CANCEL_WAIT_MS); timer.unref?.() })
  ])
  if (timer) clearTimeout(timer)
  return true
}

/** 取消当前生成（IPC 出口，语义见 abortActiveGeneration） */
async function cancel() {
  return abortActiveGeneration()
}

/**
 * 列出所有档位：元数据 + 安装状态 + 当前档位
 */
function listModels() {
  const tiers = scanTiers(modelRoots())
  return {
    ok: true,
    tiers,
    current: currentTierId,
    state,
    // 本机总内存由主进程给出（界面不自己算 os 信息），并**与档位判定的口径一致**：
    // 每个档位的 memoryOk 也是用它算的（见 ModelRegistry.meetsMemory）。
    totalMemoryGB: totalMemoryGB()
  }
}

/**
 * 切换档位：**先确认目标档真的装好了** → 释放旧会话 → 加载新档 → 失败则回滚原档。
 *
 * 原实现是"先改档位 + 先落偏好 + 先释放旧会话，然后才尝试加载"（注释还写着
 * "原档已释放，但渲染层可一键切回"）。两个问题：
 *   1) 目标档没装时，旧模型已经被释放，用户什么都没得到；
 *   2) 所谓"一键切回"走的是同一条切换接口，而那个接口当时是坏的（preload 传裸字符串、
 *      这里读 payload.id），根本切不回来 —— 只能重启应用。
 * 现在改成：缺文件就不动任何状态；加载失败则把原档重新加载回来，尽力保证
 * 用户始终有一个可用的本地模型。
 */
/**
 * 切档的**串行队列**（审计 M17）。
 *
 * `doSwitchModel` 里有两次 await（先释放旧会话、再加载新档），而 `isGenerating()`
 * 只挡得住"生成中"，挡不住**两次切档互相插队**。原先的坏结局（渲染层连点两个档位
 * 就能复现）：
 *   ① A 释放完旧会话、还没把 `currentTierId` 改成新档时，B 进来把档位改成了另一个；
 *   ② A 恢复执行，把 `currentTierId` 覆盖成自己那个，然后调 `ensureLoaded()` ——
 *      而 B 已经在加载中（`state === 'loading'`），于是 A 拿到一句"模型加载中"，
 *      **把它当成一次失败的切换**；
 *   ③ A 走回滚分支，把 `currentTierId` 改回**旧的**档位，还 `writePref()` 把它写进偏好；
 *   ④ 最终 session 里加载的是 B 那一档，`state` 说 ready，`currentTierId` 是旧档，
 *      偏好文件是旧档 —— 三者互不一致，下次启动加载的又是另一个。
 *
 * 修法是**排队而不是拒绝**：拒绝第二次点击会让"用户最后点的那一档"不生效，
 * 那是另一种意外；排队则保证每次切换都跑在干净的状态上，最后点的那一档生效。
 * 队列用 `.then` 接而不是 await 串起来，所以某一档加载失败也不会把后面的堵死
 * （`doSwitchModel` 自己不抛，失败以 `{ok:false}` 返回）。
 */
let switchChain = Promise.resolve()

/** @param {any} id */
function switchModel(id) {
  const queued = switchChain.then(() => doSwitchModel(id), () => doSwitchModel(id))
  // 链本身只记"上一次跑完了"，不携带结果，也不因为失败而断链
  switchChain = queued.then(() => {}, () => {})
  return queued
}

/** @param {any} id */
async function doSwitchModel(id) {
  /** @type {any} */
  const tier = getTierMeta(id)
  if (!tier) return { ok: false, error: `未知档位：${id}` }

  /**
   * 生成中不许切档。
   *
   * 原实现会在下面 `session.dispose()` 掉**正在被这次生成使用的**完成对象：
   * 生成要么当场抛错（用户看到"模型加载失败"，而真正的原因是刚才切了档），
   * 要么在旧会话上继续吐字、然后 `state` 被切换流程改成 loading/ready ——
   * 而 generate 的 finally 又把 state 写回 ready，两个状态机互相覆盖，
   * 界面显示的档位与实际在跑的那个不是同一个。
   * 这里不排队、不自动取消：用户点「切换」时想的是"换成另一个档"，
   * 悄悄把他正在看的那段生成掐掉才是更坏的选择。如实说一句，让他自己决定。
   */
  if (isGenerating()) {
    return {
      ok: false,
      error: '模型正在生成内容，请先点「停止生成」或等它结束，再切换档位（当前档位未改动）',
      info: modelInfo,
      state,
      current: currentTierId,
      switched: false
    }
  }

  if (id === currentTierId && (state === 'ready' || state === 'generating')) {
    return { ok: true, info: modelInfo, state, current: currentTierId, switched: false }
  }

  // 前置校验：目标档的模型文件必须真的在。此步没有任何副作用，
  // 失败时直接返回、保持当前档位原样（这是"别让用户丢掉可用模型"的第一道保障）。
  const target = /** @type {any} */ (scanTiers(modelRoots()).find((/** @type {any} */ t) => t.id === id))
  if (!target || !target.installed) {
    return {
      ok: false,
      error: `档位「${tier.name}」尚未安装（缺少模型文件 ${tier.file}），已保持当前档位不变`,
      info: modelInfo,
      state,
      current: currentTierId,
      switched: false
    }
  }

  const prevTierId = currentTierId

  if (session.loaded && session.tierId !== id) {
    const released = await session.dispose()
    if (released && !released.ok) {
      // 释放失败不再静默：旧模型可能仍占着内存，日志里要能查到
      console.warn('[模型] 释放旧档会话时部分对象失败：', released.errors.join('；'))
    }
  }
  currentTierId = id
  state = 'idle'
  loadError = ''
  modelInfo = null

  const r = await ensureLoaded()

  if (!r.ok) {
    const failure = r.error || ''
    // 回滚：把档位指针改回原档，并尽力重新加载它。
    // 不这么做的话，用户会因为一次失败的切换而彻底失去本地模型能力。
    if (prevTierId && prevTierId !== id) {
      currentTierId = prevTierId
      state = 'idle'
      loadError = ''
      modelInfo = null
      await ensureLoaded() // 尽力而为；若也失败则 state=failed 且 loadError 带原因
    }
    writePref()
    return { ok: false, error: failure, info: modelInfo, state, current: currentTierId, switched: false }
  }

  // 只有真正加载成功才落偏好：偏好是"下次启动加载哪个档"的依据，
  // 写在一个跑不起来的档位上会让下次启动直接失败。
  writePref()
  return { ok: true, error: '', info: modelInfo, state, current: currentTierId, switched: true }
}

/**
 * 注册 IPC（由主进程 registerIpc 调用）
 *
 * assertTrusted 由调用方传入，本文件**不再自己复制一份**：来源校验的规则只有一处定义，
 * 复制一份就多一处会漂移的地方（徐工那份副本就是这么产生的）。忘传时启动即失败，
 * 而不是静默地跑一个没有来源校验的引擎。
 * @param {{ipcMain: any, assertTrusted: any}} deps
 */
function registerLlmIpc({ ipcMain, assertTrusted }) {
  if (typeof assertTrusted !== 'function') {
    throw new Error('registerLlmIpc 必须传入 assertTrusted（来源校验不可省）')
  }
  // F5：档位解析从模块加载期推迟到这里（whenReady 之后），启动关键路径不再付这笔磁盘 IO
  currentTierId = resolveCurrentTierId()

  ipcMain.handle('llm:status', (/** @type {any} */ event) => { assertTrusted(event); return getStatus() })

  ipcMain.handle('llm:load', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const r = await ensureLoaded()
    return { ok: r.ok, error: r.error || '', info: modelInfo, state }
  })

  ipcMain.handle('llm:generate', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)

    /**
     * 兼容三种入参形状：
     *   字符串 'xxx'                                —— 最早的裸传
     *   { prompt: 'xxx', requestId }                —— 正确形状
     *   { prompt: { prompt: 'xxx', context, ... } } —— 本项目曾出现过的**双重包装**
     *      （preload 写死了 `{ prompt }`，而 Ai.vue 传进去的本身就是对象）
     * 最后一层必须下钻：否则 String(对象) 得到 '[object Object]'，模型收到垃圾输入、
     * 界面照样显示"处理完成"—— 与徐工那个"无论问什么都回同一句"是同族的静默失效。
     *
     * 另外：主进程**只接受 prompt**。context / privacyMode 一律不接受 ——
     * 脱敏必须发生在渲染层的第一层结论，主进程不应看到未脱敏名单。
     */
    const raw = typeof payload === 'string'
      ? payload
      : (payload && typeof payload.prompt === 'object' && payload.prompt !== null
        ? payload.prompt.prompt
        : (payload && payload.prompt))
    // G-4：这里只做防滥用的上限（不是模型上下文预算）。真正的裁剪在 ModelSession
    // 里按 token 做、并保留头尾 —— 以前按 4000 字符从尾部截断，正好切掉 Agent
    // 尾部的「用户问题 + JSON：」，模型于是开始瞎答。
    const prompt = String(raw || '').slice(0, 200000)
    if (!prompt) return { ok: false, error: '提示词为空' }

    const requestId = payload && typeof payload === 'object' ? String(payload.requestId || '') : ''
    // 生成模式（narrate / structured / qa）由渲染端显式指定；未传沿用 narrate（历史行为）。
    const mode = payload && typeof payload === 'object' ? String(payload.mode || 'narrate') : 'narrate'
    // 快速模式：只有明确传 true 才关闭思考段。默认仍保留思考，
    // 空回答重试 / 简单闲聊可以主动走这条更快的路。
    const noThink = !!(payload && typeof payload === 'object' && payload.noThink === true)

    /**
     * 并发守卫（放在 ensureLoaded 之前，连"懒加载那几秒"也算在忙里）。
     *
     * 上面那段 requestId 的注释提到"两次生成交错时增量会串到对方的气泡里" ——
     * 那是渲染端乐观的假设。主进程这一侧从来没有拒绝过并发：单会话的 llama
     * 上下文被两条 generateCompletion 轮流用，输出的字混成一段，而
     * `cancel()` 手里只有后一条的信号，前一条既停不下来也不会有人等它。
     * 现在第二次调用直接如实拒绝，理由写清楚；`busy: true` 让渲染端能区分
     * "模型坏了"和"你手快了点两下"。
     */
    if (activeRun) {
      return { ok: false, error: BUSY_MESSAGE, busy: true, aborted: false }
    }

    const controller = new AbortController()
    /** @type {any} */
    let settle
    const settled = new Promise(resolve => { settle = resolve })
    activeRun = { controller, settled }

    // F6：按时间窗聚合再推。node-llama-cpp 每 token 触发一次 onTextChunk，
    // qa 档上限 1536 token 就是 1536 条 IPC 消息 —— 渲染层事件风暴，气泡
    // 重排被放大。40ms 的窗口肉眼看仍是"逐字流"，IPC 次数降约两个数量级。
    // 结束/取消时在 finally 里强制清缓冲，任何残字都不会丢。
    // v2.4：思考段走独立的 `llm:thinking` 通道（Qwen3 双段输出），同样聚合，
    // 与回答段分开推 —— 渲染层才能"先出思考、再出结论"。
    const FLUSH_MS = 40
    const makeSender = (/** @type {any} */ channel) => {
      let buf = ''
      /** @type {any} */
      let timer = null
      const flush = () => {
        if (timer) { clearTimeout(timer); timer = null }
        if (!buf) return
        const text = buf
        buf = ''
        if (!event.sender.isDestroyed()) {
          event.sender.send(channel, { text, requestId })
        }
      }
      return {
        push(/** @type {any} */ chunk) {
          buf += chunk
          if (!timer) timer = setTimeout(flush, FLUSH_MS)
        },
        flush
      }
    }
    const progress = makeSender('llm:progress')
    const thinking = makeSender('llm:thinking')
    const send = (/** @type {any} */ chunk) => progress.push(chunk)
    const sendThinking = (/** @type {any} */ chunk) => thinking.push(chunk)
    let r
    try {
      // mode 是 IPC 载荷里来的字符串；`generate` 声明的是三个字面量的联合。
      // 引擎对认不出的值本来就容错（modePrompt 对非 structured 一律回落到叙述提示），
      // 所以这里标注一下类型，不额外加校验分支。
      r = await generate(prompt, send, controller.signal, /** @type {any} */ (mode), sendThinking, noThink)
    } finally {
      // 生成一结束（正常跑完／报错／被取消）就把 run 撤下来。
      // 留着它，之后任何一次 cancel() 都会命中一个已经结束的生成并谎报"已取消"；
      // 而"忙"这个标志也必须同时清掉，否则引擎就永远接不了下一条生成了。
      // settle() 放在最后：cancel() 等的正是"连状态回滚都做完"的那一刻。
      if (activeRun && activeRun.controller === controller) activeRun = null
      progress.flush()
      thinking.flush()
      settle()
    }
    if (!event.sender.isDestroyed()) {
      event.sender.send('llm:done', { ...r, requestId })
    }
    return r
  })

  // 注意是 async：cancel 要等这次生成真的收尾（见 abortActiveGeneration），
  // 渲染端 await 完这一条就能立刻重发，不会撞上并发守卫。
  ipcMain.handle('llm:cancel', async (/** @type {any} */ event) => { assertTrusted(event); return { ok: await cancel() } })

  ipcMain.handle('llm:listModels', (/** @type {any} */ event) => { assertTrusted(event); return listModels() })

  ipcMain.handle('llm:switchModel', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    /**
     * 兼容两种入参形状：`{ id }` 与裸字符串 `'plus'`。
     *
     * 原来是 `String(payload && payload.id || '')`，只认对象；而 preload 传的是
     * 裸字符串，于是 `.id` 恒为 undefined → 每次都返回"缺少档位 id"，
     * **整个档位切换功能从未成功过**（本机 userData 里也从来没有 model-pref.json）。
     * preload 已按 `{ id }` 修正，这里同时兼容裸值，避免两侧契约再次漂移时又变成静默失效。
     */
    const id = typeof payload === 'string' || typeof payload === 'number'
      ? String(payload)
      : String((payload && payload.id) || '')
    if (!id) return { ok: false, error: '缺少档位 id' }
    return switchModel(id)
  })
}

/**
 * 安装/启动自检（环境变量 EDU_LLM_VERIFY=1 触发）：
 * 加载模型 + 生成一次测试文本 + 校验数字不变量，结果写入 userData/llm-verify.json。
 * 正式交付功能：安装后首次启动可做健康自检；也用于自动化验证打包产物。
 *
 * 这也是验证"打包后 node-llama-cpp 原生二进制是否真的可用"的唯一手段 ——
 * 开发机 node_modules 完整、永远复现不了打包缺失。
 */
async function runSelfVerify() {
  /** @type {Record<string, any>} */
  const result = {
    at: new Date().toISOString(),
    state: 'pending',
    ok: false,
    faithful: false,
    loadMs: null,
    generateMs: null,
    text: '',
    error: '',
    tierId: currentTierId
  }
  try {
    const t0 = Date.now()
    const loaded = await ensureLoaded()
    result.loadMs = Date.now() - t0
    if (!loaded.ok) {
      result.state = 'failed'
      result.error = loaded.error || '模型加载失败'
    } else {
      // 教育域样例：同时压数字不变量（42/6/2/4/15/3/76.4/88）与姓名/班级保真（计算机1班）
      const conclusion = '【计算机1班】共 42 人，重点关注 6 人（一级 2 人、二级 4 人），本月谈话 15 人次，逾期任务 3 项，上学期平均得分率 76.4%，及格率 88%。'
      const tg = Date.now()
      const r = /** @type {any} */ (await generate(buildNarrateTestPrompt(conclusion), null, new AbortController().signal))
      result.generateMs = Date.now() - tg
      if (!r.ok) {
        result.state = 'failed'
        result.error = r.error || '生成失败'
      } else {
        // 清洗小模型常见的序号化输出（(1)(2)… / 要点X… / 编号循环），再校验数字不变量
        const text = normalizeNarrated(r.text)
        const src = new Set((conclusion.match(/-?\d+(?:\.\d+)?/g) || []))
        const gen = new Set((text.match(/-?\d+(?:\.\d+)?/g) || []))
        const violated = [...gen].filter((n) => !src.has(n))
        result.state = 'ready'
        // ok = 链路健康（加载 + 非空生成），是安装验收口径
        result.ok = text.length > 0
        // faithful = 数字保真（尽力而为；小模型偶发幻觉时由叙述层自动回退，不阻断产品）
        result.faithful = violated.length === 0
        result.text = text
        if (!result.ok) result.error = '生成文本为空'
        else if (!result.faithful) result.error = `数字保真未达标（模型新造数字：${violated.join(',')}，叙述层将自动回退规则叙述）`
      }
    }
  } catch (err) {
    result.state = 'failed'
    result.error = err && err.message ? err.message : String(err)
  }
  try {
    const out = path.join(app.getPath('userData'), 'llm-verify.json')
    fs.writeFileSync(out, JSON.stringify(result, null, 2), 'utf8')
  } catch (err) {
    result.error += `（写验证文件失败：${err.message}）`
  }
  return result
}

/** @param {any} conclusion */
function buildNarrateTestPrompt(conclusion) {
  const persona = currentPersona()
  return [
    `你是${persona.platformName}的数据叙述助理。请把下面这段已经核实的结论，逐条复述要点，改写成几句通顺的中文说明，给${persona.audience}看。`,
    '要求：只润色表达、逐条复述，禁止新增、删减或改写任何数字、姓名、班级、日期、比例等事实；原结论中的数字与姓名必须原样保留。',
    '重要：不要使用任何序号、编号或项目符号（如 加括号的编号、第一、其一），直接按要点自然连成通顺的话。',
    '重要：不要提到原结论中没有的任何学生、班级或数值。',
    '原结论如下：',
    conclusion
  ].join('\n')
}

/** 与渲染进程 narrateValidators.normalizeNarrated 一致：剥 prompt 复读、序号与循环，压缩空白 */
/** @param {any} text */
function normalizeNarrated(text) {
  const s = String(text || '')
  const echoIdx = s.lastIndexOf('改写结果')
  const body = echoIdx >= 0 ? s.slice(echoIdx + 4) : s
  return dedupeLoop(body)
    .replace(/[（(]\s*\d+\s*[)）]/g, '')
    .replace(/(要点[一二三四五六七八九十\d]+|第[一二三四五六七八九十\d]+[点项])[：:，,、\s]*/g, '')
    .replace(/[一二三四五六七八九十]{1,3}[、.．]/g, '')
    .replace(/(^|[：:，,、\n])\s*\d+[.．、]\s*/g, '$1')
    .replace(/(要点如下|口语化的中文说明|改写结果)[：:，,]?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 压缩小模型常见的循环重复输出：找到首个长句的第二次出现位置并截断 */
/** @param {any} text */
function dedupeLoop(text) {
  const t = String(text || '').trim()
  if (t.length <= 60) return t
  const firstClause = t.slice(0, 40)
  const secondIdx = t.indexOf(firstClause, 20)
  if (secondIdx > 20) return t.slice(0, secondIdx).trim()
  return t
}

/**
 * 退出前释放模型会话。
 *
 * ModelSession 的注释一直写着"切档/退出前调用"，但主进程此前只挂了
 * window-all-closed → app.quit()，**退出路径从来没有人调用过它**，
 * 旧模型的 context/mmap 只能等进程结束由系统回收。这里补上，
 * 并把失败汇总成日志（不再静默）。
 */
async function disposeSession() {
  if (!session.loaded) return { ok: true, errors: [] }
  // 退出路径也先掐掉进行中的生成：dispose() 会拆掉它正在用的完成对象，
  // 让它在退出过程中抛一个无主的错（走到这里进程都要结束了，没人接得住）。
  await abortActiveGeneration()
  const r = await session.dispose()
  state = 'idle'
  modelInfo = null
  if (r && !r.ok) {
    console.warn('[模型] 退出时释放会话部分失败：', r.errors.join('；'))
  }
  return r || { ok: true, errors: [] }
}

/**
 * 「删除下载副本」之前的释放钩子 —— 由 modelManager.deleteModel 在 rmSync **之前**调用。
 *
 * 为什么必须有这一步：llama.cpp 会把 GGUF 内存映射进进程，文件仍被映射时 Windows 上
 * 删除必然失败，报 `EPERM, Permission denied`。只要会话不先释放，"删除模型"就永远失败，
 * 且失败发生在 fs 层，界面只能显示一句"删除失败"，看不出是模型还在内存里。
 *
 * 与 disposeSession 的分工：那个是**退出路径**（不碰档位指针，进程都要结束了）；
 * 这个是**删除路径**，必须顺带把指针挪到"删完之后仍然存在的档位"上，
 * 否则删除当前档位后 currentTierId 会指向一个不存在的档位。
 *
 * @param {string} id 即将被删除下载副本的档位
 * @param {{willRemain?: boolean}} opts willRemain=true 表示删掉这份副本后该档位**依然可用**
 *        （随包里还有一份只读副本）——此时只需卸载，指针不用动。
 * @returns {Promise<{released:boolean, ok:boolean, current:string|null, wasCurrent:boolean,
 *   aborted?:boolean}>}
 *   aborted 表示这次释放撞上了正在进行的生成而被中止（实现一直在返回，类型原先漏了）。
 */
async function releaseTierForRemoval(id, { willRemain = false } = {}) {
  const wasCurrent = currentTierId === id
  let released = false
  let ok = true

  /**
   * 删档位之前先把进行中的生成掐掉。
   *
   * 不掐的话，下面的 session.dispose() 会拆掉这次生成正在用的完成对象：
   * generate 抛出的错会以"模型加载失败"的样子回到界面，而真正的原因是
   * "我删掉了它正在用的那个模型" —— 与切档被拦下是同一个坑的两个入口，
   * 只是这里不能拒绝（文件必须被解除映射才能删），只能先中止再释放。
   * abortActiveGeneration 是有上限的等待，不会把删除流程挂死。
   */
  const aborted = await abortActiveGeneration()

  // 加载中的会话如果就是这一档，它映射的正是即将被删的那个文件 —— 必须先卸载。
  if (session.loaded && session.tierId === id) {
    const r = await session.dispose()
    released = true
    if (r && !r.ok) {
      // 释放失败不再静默：文件可能仍被占用，调用方要靠这个结果如实告诉用户
      ok = false
      console.warn('[模型] 删除档位前释放会话部分失败（文件可能仍被占用）：', r.errors.join('；'))
    }
    state = 'idle'
    modelInfo = null
    loadError = ''
  }

  // 随包副本还在 → 档位没有消失，指针原地不动，下次生成会自动从只读那份重新加载。
  if (willRemain) return { released, ok, aborted, current: currentTierId, wasCurrent }

  let current = currentTierId
  if (wasCurrent) {
    // 重选档位必须按"删完之后仍然在的档位"来算，两处都不能省：
    //   · 不能直接用 scanTiers(modelRoots()) 的结果 —— 此刻文件还在磁盘上，被删的档位仍报 installed；
    //   · 不能把过滤后的数组原样交给 autoSelectTier —— 它在"一个都没装"时也会返回一个
    //     档位 id（见 ModelRegistry 注释），于是指针又回到刚被删掉的档位上。
    const remaining = scanTiers(modelRoots()).filter((/** @type {any} */ t) => t.installed && t.id !== id)
    current = remaining.length ? autoSelectTier(remaining) : null
    currentTierId = current
    state = 'idle'
    loadError = ''
    modelInfo = null
    // 指针变了就要落盘：偏好是"下次启动加载哪个档"的依据，留着旧值会让下次启动
    // 直接去加载一个已经不存在的档位。
    writePref()
  }
  return { released, ok, aborted, current, wasCurrent }
}

module.exports = {
  registerLlmIpc,
  getStatus,
  resolveCurrentTierId,
  ensureLoaded,
  runSelfVerify,
  listModels,
  switchModel,
  disposeSession,
  releaseTierForRemoval
}
