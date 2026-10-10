/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 教育工作台 - 模型会话管理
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

/** 自定义停止词。node-llama-cpp 命中它时可能把 trigger 的一段**尾巴**留在输出里。 */
const STOP_TRIGGER = '<|im_end|>'

/**
 * 清掉停止词残片。
 *
 * 量到的问题：实测跑十几轮 0.5B，偶发一次输出末尾是 `||im_end|>` —— 也就是 trigger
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
  return s.replace(/\|+$/g, '').trim()
}

class ModelSession {
  constructor() {
    this.llama = null       // node-llama-cpp Llama 实例（进程级共享）
    this.tier = null        // 当前档位元数据（ModelRegistry TIERS 条目）
    this.tierId = null      // 当前档位 id
    this.model = null
    this.context = null
    this.completion = null
  }

  get loaded() {
    return !!this.completion
  }

  /**
   * 加载指定档位（幂等：同档位已加载则直接返回；换档先释放旧会话）。
   * @param {object} tier 档位元数据（含 file/contextSize）
   * @param {string} filePath GGUF 绝对路径
   * @returns {Promise<{ok: true, tierId: string}>}
   */
  async load(tier, filePath) {
    if (this.loaded && this.tierId === tier.id) return { ok: true, tierId: tier.id }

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

    this.model = await this.llama.loadModel({ modelPath: filePath })
    this.context = await this.model.createContext({ contextSize: tier.contextSize || 1024 })
    this.completion = new LlamaCompletion({ contextSequence: this.context.getSequence() })
    this.tier = tier
    this.tierId = tier.id
    return { ok: true, tierId: tier.id }
  }

  /**
   * 生成文字（流式回调 onChunk），参数按当前档位元数据取值。
   * @param {string} prompt 已组装的模型输入（含 chat 模板）
   * @param {(text: string) => void} onChunk
   * @param {AbortSignal} signal
   * @param {{ maxTokens?: number }} [opts] maxTokens 覆盖档位默认值
   *        （自由问答想多给输出额度时传，缺省仍用档位值）
   * @returns {Promise<{ok: true, text: string, tierId: string}>}
   */
  async generate(prompt, onChunk, signal, opts = {}) {
    if (!this.loaded) return { ok: false, error: '模型未加载' }
    const tier = this.tier || {}
    const res = await this.completion.generateCompletion(prompt, {
      maxTokens: opts.maxTokens || tier.maxTokens || 128,
      temperature: tier.temperature !== undefined ? tier.temperature : 0.2,
      topP: 0.9,
      customStopTriggers: [STOP_TRIGGER],
      onTextChunk: (text) => {
        if (typeof onChunk === 'function') onChunk(text)
      },
      signal
    })
    return {
      ok: true,
      text: trimStopResidue(res),
      tierId: this.tierId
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

module.exports = ModelSession
module.exports.trimStopResidue = trimStopResidue
module.exports.STOP_TRIGGER = STOP_TRIGGER
