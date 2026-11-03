/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 模型会话管理
 *
 * 职责：管理"当前档位"模型的完整生命周期——加载（懒）、生成、释放。
 *   - 换档时先释放旧会话，再加载新档（内存不被两份模型占用）；
 *   - getLlama 运行时实例进程级共享，不随会话释放（避免反复初始化）；
 *   - 本模块只做 llama.cpp 层操作（loadModel / createContext / generate / dispose），
 *     叙述 prompt 组装与数字不变量校验分别在 llmEngine / llmClient 层，职责分离。
 *
 * 仅主进程使用（node-llama-cpp 在渲染进程会崩溃）。
 * 铁律：skipDownload 禁止联网下载二进制；离线不足即报错，不静默挂起。
 */
const fs = require('fs')
const { fitPromptByTokens } = require('./promptBudget')

/** 自定义停止词。node-llama-cpp 命中它时可能把 trigger 的一段**尾巴**留在输出里。 */
const STOP_TRIGGER = '<|im_end|>'

/**
 * v2.4 · Qwen3 思考标记。
 *
 * Qwen3-Instruct 的对话格式与 Qwen2.5 同为 ChatML（im_start/im_end），但**思考模式是
 * 显式触发的**：assistant 前缀后注入 `<|thinking_start|>`，模型才进入思考 →
 * `<|thinking_end|>` 后输出正式回答。实测（Qwen3-4B Q4_K_M，node-llama-cpp 3.22）：
 *   不注入标记 → 模型输出空（首 token 即 `<|im_end|>` 被停止词截断）或格式乱；
 *   注入标记 → 先输出**真实、逐步的思考过程**，再输出条理化的回答。
 * 因此本文件所有生成都按"思考 + 回答"两段切分，思考段交给 onThinking，回答段照旧。
 */
const THINKING_END = '<|thinking_end|>'

/**
 * 清掉停止词残片。
 *
 * 量到的问题：实测跑十几轮小模型，偶发一次输出末尾是 `||im_end|>` —— 也就是 trigger
 * 少了个开头 `<` 的残片。它不含数字、长度也够，**两道校验都判 PASS**，于是会原样
 * 显示在 AI 助手的回答气泡里，用户看到一串 JSON 味的乱码。
 *
 * 原来只有 `.replace(/\|+$/g, '')`，只吃"末尾一长串竖线"，对这种以 `>` 结尾的残片
 * 完全无效。残片一定是 trigger 的**后缀**（node-llama-cpp 只可能从前面截），所以
 * 按"最长的 trigger 后缀"裁剪是精确的，不会误伤正文 —— 正文里出现 `<|im_end|>`
 * 后缀的概率可以忽略，真出现也是该删的。
 *
 * @param {string} text
 * @param {string} trigger
 */
function trimStopResidue(text, trigger = STOP_TRIGGER) {
  let s = String(text || '')
  // ① 完整 trigger 直接删（理论上不该出现，出现即是漏网）
  if (s.includes(trigger)) s = s.split(trigger).join('')
  // ② 尾部残片：从长到短试 trigger 的后缀，命中即裁掉
  for (let n = trigger.length - 1; n > 0; n--) {
    if (s.endsWith(trigger.slice(trigger.length - n))) {
      s = s.slice(0, s.length - n)
      break
    }
  }
  // ③ 裁完可能露出 trigger 之前的余料（实测 `||im_end|>` 裁成 `…。|`），收尾再吃一遍
  const userCut = s.search(/<<\s*\/?user/i)
  if (userCut >= 0) s = s.slice(0, userCut)
  s = s.replace(/^\s*assistant\s*(?:\r?\n|$)/i, '')
  s = s
    .replace(/\|+$/g, '')
    // Qwen3 在个别小模型/截断样本里会吐出 <<end>>.end. 或 <</user 残片。
    // 这些都是特殊 token 的变体，不可能是自然正文。
    .replace(/(?:<<\/?end>>\.?(?:end\.)?|\.end\.)+/gi, '')
    .replace(/<\|[^|]{1,20}\|>/g, '')
    .trim()
    .replace(/\s+assistant\s*$/i, '')
    .replace(/[<>]+$/g, '')
  return /^assistant$/i.test(s) ? '' : s
}

/**
 * qa 模式输出上限：按档位上下文**动态**给足，既不再写死一个会掐断长回答的数，
 * 也不让「提示词 + 输出」超上下文窗（超了 node-llama-cpp 会报错或静默丢字）。
 *
 *   maxTokens = clamp(contextSize − 提示词估算 − 余量, [floor, cap])
 *
 * 提示词估算取中文经验值（约 1 字 ≈ 0.8 token），宁可估高（给输出留够、绝不超窗）。
 * 抽成纯函数放在这里（而非 llmEngine 内联）：llmEngine 顶层 require 了 electron，
 * 单测里 import 不动它；这一份没有 electron 依赖，可以直接钉住。
 */
/** @param {any} contextSize @param {any} promptLength */
function qaMaxTokens(contextSize, promptLength, { reserve = 256, cap = 4096, floor = 512 } = {}) {
  const ctx = Number(contextSize) || 2048
  const promptTokens = Math.ceil((Number(promptLength) || 0) * 0.8)
  return Math.max(floor, Math.min(ctx - promptTokens - reserve, cap))
}

/**
 * 把模型全文切成思考段 / 回答段（v2.4 · Qwen3 双段输出）。
 *
 * 不闭合（没有 `<|thinking_end|>`）时按"全是思考、没有回答"处理 —— 这是异常出口，
 * 调用方（llmEngine）会把这个事实如实报给上层，而不是假装拿到了完整回答。
 *
 * 回答段清洗 `<|im_start|>`：Qwen3 在思考结束后会重新开启一条消息
 * （输出 `<|im_start|>assistant\n` 再接正文），这个标记不属于正文 ——
 * 实测见 .tmp-model/test-e2e.mjs：answer 开头出现 `<|im_start|>`。
 *
 * @param {string} full 生成全文（含标记）
 * @returns {{ thinking: string, answer: string }}
 */
function splitThinking(full) {
  const s = String(full || '')
  const i = s.indexOf(THINKING_END)
  if (i < 0) return { thinking: s, answer: '' }
  return {
    thinking: s.slice(0, i),
    answer: trimStopResidue(s.slice(i + THINKING_END.length))
      .replace(/<\|im_start\|>assistant/g, '')
      .replace(/<\|im_start\|>/g, '')
      .trim()
  }
}

/** @typedef {{ thinking?: string, answer?: string }} ThinkingSplits */

class ModelSession {
  constructor() {
    /** @type {any} */
    this.llama = null       // node-llama-cpp Llama 实例（进程级共享）
    /** @type {any} */
    this.tier = null        // 当前档位元数据（ModelRegistry TIERS 条目）
    /** @type {any} */
    this.tierId = null      // 当前档位 id
    /** @type {any} */
    this.model = null
    /** @type {any} */
    this.context = null
    /** @type {any} */
    this.completion = null
  }

  /**
   * 2.3.4 · F8：判 `model || completion` 而不是只判 completion。
   * load 的链路是 loadModel → createContext → LlamaCompletion，createContext 中途
   * 抛错时 model 已在、completion 还没建 —— 旧判定下 loaded=false，llmEngine 的
   * switchModel 与 disposeSession 都会跳过释放，旧 GGUF 的 mmap 一直占着（8B 档
   * 约 4-5GB 虚拟内存）直到下一次成功 load 或进程退出。
   */
  get loaded() {
    return !!(this.model || this.completion)
  }

  /**
   * 运行信息（G-4）：上下文大小与 GPU offload 层数。
   * 以前这两项只能靠猜 —— 8B 的 8192 上下文被 4000 字符卡住也看不出来。
   * @returns {{contextSize:number|null, gpuLayers:number|null, tierId:string|null}|null}
   */
  runtimeInfo() {
    if (!this.loaded) return null
    const contextSize = Number(this.context && this.context.contextSize) || null
    const gpuLayers = this.model && typeof this.model.gpuLayers === 'number' ? this.model.gpuLayers : null
    return { contextSize, gpuLayers, tierId: this.tierId }
  }

  /**
   * 加载指定档位（幂等：同档位已加载则直接返回；换档先释放旧会话）。
   * @param {{id?:string, file?:string, contextSize?:number, maxTokens?:number,
   *   temperature?:number}} tier 档位元数据（id/file/contextSize/maxTokens/temperature[/temperatureByMode]）
   *   形状写在类型里而不是说明里：只写 `{object}` 时 `tier.id` / `tier.file` 全都取不到。
   * @param {string} filePath GGUF 绝对路径
   * @returns {Promise<{ok: true, tierId: string}>}
   */
  async load(tier, filePath) {
    if (this.loaded && this.tierId === tier.id) return { ok: true, tierId: /** @type {string} */ (tier.id) }

    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error(
        `模型文件不存在：${filePath || tier.file}\n` +
        `（请将 GGUF 放入 resources/models/${tier.id}/ 或 userData/models/${tier.id}/，再到「本地模型」页切换）`
      )
    }

    // 换档：先释放旧会话，避免两份模型同时占用内存
    await this.dispose()

    // node-llama-cpp 是 ESM-only 包，commonjs 主进程必须用动态 import
    const { getLlama, LlamaCompletion } = await import('node-llama-cpp')
    // skipDownload：node-llama-cpp 默认会在找不到本地预编译二进制时联网下载。
    // 本应用承诺"全离线"，一旦走到那条路径就不只是违背承诺，而是在内网/无网机器上
    // 静默挂起直到超时。这里明确禁止联网：二进制缺失就如实报错，宁可不加载模型。
    this.llama = this.llama || await getLlama({ skipDownload: true })

    // F8：任一步失败都即时自清理 —— model/context 建到一半的会话必须在这里
    // 释放掉，不能等下一次"成功的 load"路过 dispose 才顺手带走（那是 mmap 泄漏）。
    try {
      this.model = await this.llama.loadModel({ modelPath: filePath })
      this.context = await this.model.createContext({ contextSize: tier.contextSize || 1024 })
      this.completion = new LlamaCompletion({ contextSequence: this.context.getSequence() })
    } catch (error) {
      await this.dispose()
      throw error
    }
    this.tier = tier
    this.tierId = tier.id
    return { ok: true, tierId: /** @type {string} */ (tier.id) }
  }

  /**
   * 生成文字（流式回调 onChunk / onThinking），参数按当前档位元数据取值。
   * @param {string} prompt 已组装的模型输入（含 chat 模板与 thinking_start 标记）
   * @param {(text: string) => void} onChunk 回答段增量（逐字/逐块）
   * @param {AbortSignal} signal
   * @param {{ maxTokens?: number, onThinking?: (text: string) => void, noThink?: boolean, mode?: string }} [opts]
   *   maxTokens 覆盖档位默认值；onThinking 接收**思考段**增量（Qwen3 双段输出，
   *   思考段在 `<|thinking_end|>` 之前，回答段之后 —— 见文件头 splitThinking 说明）
   *   noThink 为真时模型输入不带 thinking 标记，输出整段都按回答正文处理
   *   mode 为生成模式（structured / narrate / qa），仅用于按模式取采样温度
   * 返回写成带可选字段的**单一形状**：实现里有"模型未加载"那条失败返回，
   * 而原先只声明了成功那一支，于是那条 return 报「false 不能赋给 true」。
   *
   * @returns {Promise<{ok:boolean, text?:string, thinking?:string, tierId?:string, hitLimit?:boolean, error?:string}>}
   */
  async generate(prompt, onChunk, signal, opts = {}) {
    if (!this.loaded) return { ok: false, error: '模型未加载' }
    // V-3：TS5.9 在此处不采纳构造器里 this.tier 的 @type {any} 声明，
    // `this.tier || {}` 被收窄为 '{}' 而报 TS2339；显式断言恢复档位元数据形状。
    const tier = /** @type {any} */ (this.tier) || {}
    const onThinking = typeof opts.onThinking === 'function' ? opts.onThinking : null
    const noThink = !!opts.noThink
    const maxOutput = opts.maxTokens || tier.maxTokens || 128

    // G-4：按 token 预算裁剪，保留头尾（系统说明 + 当前问题/输出格式），
    // 不再让调用方按字符硬截断。未加载模型或拿不到 tokenizer 时原样返回。
    const fitted = fitPromptByTokens({
      prompt,
      tokenize: this.model && typeof this.model.tokenize === 'function'
        ? (/** @type {string} */ text) => this.model.tokenize(text)
        : undefined,
      detokenize: this.model && typeof this.model.detokenize === 'function'
        ? (/** @type {number[]} */ tokens) => this.model.detokenize(tokens)
        : undefined,
      contextSize: this.context && this.context.contextSize,
      maxOutput
    })
    const promptText = fitted.prompt

    /**
     * 快速模式（noThink）：Qwen3 的 `/no_think` 输入会直接产出回答段。
     * 这条路径没有 `thinking_end` 标记，不能再套 splitThinking ——
     * 否则整段正文会被当成“思考”，上层拿到的 text 是空串。
     */
    if (noThink) {
      const res = await this.completion.generateCompletionWithMeta(promptText, {
        maxTokens: maxOutput,
        temperature: ModelSession.temperatureFor(tier, opts.mode),
        topP: 0.9,
        customStopTriggers: [STOP_TRIGGER],
        onTextChunk: typeof onChunk === 'function' ? onChunk : undefined,
        signal
      })
      return {
        ok: true,
        text: trimStopResidue(res.response),
        thinking: '',
        tierId: this.tierId,
        hitLimit: !!(res.metadata && res.metadata.stopReason === 'maxTokens')
      }
    }

    // v2.4 状态机：流式切分思考段 / 回答段。
    // onTextChunk 是逐块回调，`<|thinking_end|>` 可能横跨两块，所以用缓冲区拼接，
    // 在缓冲里找结束标记；标记前的累积文本按思考段交付，标记后的残片转回答段首块。
    let mode = 'thinking'
    let thinkingBuf = ''
    // 用 WithMeta 而不是 generateCompletion：后者只回字符串，丢掉了 stopReason ——
    // 而 stopReason === 'maxTokens' 正是“回答被输出上限掐断”的**权威**信号（比在
    // 渲染层按“结尾没句号 + 长度贴上限”猜可靠得多）。拿到它，上层才能给「继续写」。
    const res = await this.completion.generateCompletionWithMeta(promptText, {
      maxTokens: maxOutput,
      temperature: ModelSession.temperatureFor(tier, opts.mode),
      topP: 0.9,
      customStopTriggers: [STOP_TRIGGER],
      onTextChunk: (/** @type {any} */ text) => {
        if (mode === 'thinking') {
          thinkingBuf += text
          const idx = thinkingBuf.indexOf(THINKING_END)
          if (idx >= 0) {
            const thinking = thinkingBuf.slice(0, idx)
            const rest = thinkingBuf.slice(idx + THINKING_END.length)
            mode = 'answer'
            thinkingBuf = ''
            if (onThinking && thinking) onThinking(thinking)
            // rest 可能是 Qwen3 思考后重开消息的 `<|im_start|>assistant\n` 残片，清洗后才是正文
            if (rest && typeof onChunk === 'function') {
              onChunk(rest.replace(/<\|im_start\|>assistant/g, '').replace(/<\|im_start\|>/g, ''))
            }
          }
        } else if (typeof onChunk === 'function') {
          onChunk(text)
        }
      },
      signal
    })
    // 思考段没闭合就结束了（maxTokens 截断 / 异常停止）：残余思考也要交付，
    // 否则用户看到的思考过程少一截，而 `splitThinking` 判定整段都是思考 —— 一致。
    if (mode === 'thinking' && thinkingBuf) {
      if (onThinking) onThinking(thinkingBuf)
      thinkingBuf = ''
    }
    const split = splitThinking(res.response)
    return {
      ok: true,
      text: split.answer,
      thinking: split.thinking,
      tierId: this.tierId,
      // maxTokens 截断：模型还有话没说完就被输出上限掐断（见文件头 STOP_TRIGGER 附近说明）
      hitLimit: !!(res.metadata && res.metadata.stopReason === 'maxTokens')
    }
  }

  /**
   * 释放当前会话（切档/删除/退出前调用）。
   *
   * 顺序与错误处理是刻意的：
   *   · **先置空引用再 dispose**（引用先摘掉，但 targets 里留着对象本身）。
   *     原实现先把三个引用清成 null 再逐个 dispose —— 那样 dispose 抛错时既不知道
   *     是哪个对象失败、也没有任何地方能看到它，会话泄漏（旧模型内存不释放）完全
   *     不可观测，而本文件开头"切档时先释放旧会话，内存不被两份模型占用"的保证
   *     也就无从验证。
   *   · 单个对象释放失败不阻塞其余对象，但**汇总成 errors 返回**，由调用方决定是否记日志。
   *     不再用空 catch 把失败吞掉。
   */
  async dispose() {
    const targets = [
      ['completion', this.completion],
      ['context', this.context],
      ['model', this.model]
    ]
    this.completion = null
    this.context = null
    this.model = null
    this.tier = null
    this.tierId = null

    const errors = []
    for (const [name, t] of targets) {
      if (t && typeof t.dispose === 'function') {
        try {
          await t.dispose()
        } catch (error) {
          errors.push(`${name}: ${error && error.message ? error.message : error}`)
        }
      }
    }
    return { ok: errors.length === 0, errors }
  }
}

// 两个附属项挂在类上、再整体导出：`module.exports = X` 与 `module.exports.y = …` 混用，
// TS 报 TS2309（"导出赋值不能与其它导出元素同时使用"）。挂在类上运行时完全等价
// —— 调用方 `require('./ModelSession').trimStopResidue` 照旧拿得到。
ModelSession.trimStopResidue = trimStopResidue
ModelSession.qaMaxTokens = qaMaxTokens
ModelSession.STOP_TRIGGER = STOP_TRIGGER

/**
 * 按生成模式取采样温度（2026-11-03 批 1：温度从档位单值拆为按模式）。
 *
 * structured（查询 JSON / Agent 步骤）要确定性 → temperatureByMode.structured（低）；
 * qa / narrate（自由对话、叙述撰写）要表达 → 对应高档；未注明模式或档位没写
 * temperatureByMode 时回退 tier.temperature（老档位与既有单测的行为不变）。
 * 纯函数挂类上与 qaMaxTokens 同列，可单测。
 * @param {any} tier 档位元数据
 * @param {string} [mode] 生成模式（structured / narrate / qa）
 * @returns {number}
 */
function temperatureFor(tier, mode) {
  const byMode = tier && tier.temperatureByMode
  const picked = mode && byMode ? byMode[mode] : undefined
  if (typeof picked === 'number') return picked
  return tier && tier.temperature !== undefined ? tier.temperature : 0.2
}
ModelSession.temperatureFor = temperatureFor
module.exports = ModelSession
