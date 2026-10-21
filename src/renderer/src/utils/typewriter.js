/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 逐字打字引擎
 *
 * 将字符串逐字注入到 reactive 对象的 content 属性。
 * HTML 标签整体注入（保证 <span class="x">A</span> 不会被拆散），纯文本部分逐字出现。
 *
 * 长文保护：超过 maxTypedChars 个字符后，剩余内容一次性填入 ——
 * 打字动画只覆盖开头一小段（兼顾"正在输出"的体感），长回答不会让用户干等十几秒。
 *
 * 用法：
 *   const msg = reactive({ content: '' })
 *   await typewriterHTML(msg, '本月共完成 15 人次谈话。', { charDelay: 18, scrollToBottom })
 *
 * ⚠️ 本项目约定：叙述层输出的是**纯文本**（模型只润色，不产标签），
 * 因此界面用 `{{ msg.content }}` 渲染、**不用 v-html** —— 模型输出永远不走 v-html。
 * 这里保留 HTML 分词只是为了将来渲染富文本结论时有现成的能力，不是现在就依赖它。
 *
 * 附带修好的一个无障碍缺口：本函数会读 `prefers-reduced-motion`（见下），
 * 而 Ai.vue 里原有的 `.typing-indicator` 是纯 CSS keyframes，不尊重该偏好。
 */

/**
 * 将 HTML 拆为 token 序列：标签（整体注入）和纯文本（逐字注入）
 * @param {string} html
 * @returns {Array<{type: 'tag'|'text', content: string}>}
 */
export function tokenizeHTML(html) {
  const tokens = []
  const tagRe = /<[^>]+>/g
  let lastIdx = 0
  let match

  while ((match = tagRe.exec(html)) !== null) {
    // 标签前的纯文本
    if (match.index > lastIdx) {
      tokens.push({ type: 'text', content: html.slice(lastIdx, match.index) })
    }
    // 标签本身
    tokens.push({ type: 'tag', content: match[0] })
    lastIdx = match.index + match[0].length
  }

  // 尾部剩余文本
  if (lastIdx < html.length) {
    tokens.push({ type: 'text', content: html.slice(lastIdx) })
  }

  return /** @type {any} */ (tokens)
}

/**
 * 逐字将内容写入 reactive 对象的 content 属性
 *
 * 时序（2.3.1）：先 `startDelay`（默认 0，给"思考过程逐条展开"留出时间，
 * 展开完才开始打字），再逐字输出；遇到换行或句末标点（。！？；）时按
 * `paragraphPause` 停顿一拍 —— 结论是"逐字逐段"长出来的，不是匀速吐字。
 *
 * @param {{ content: string }} msg - Vue reactive 对象
 * @param {string} html - 完整内容
 * @param {object} opts
 * @param {number} [opts.charDelay=18] - 每个字符间隔（ms），0 表示无延迟（无障碍模式）
 * @param {number} [opts.maxTypedChars=200] - 逐字打字的字符数上限，超出部分一次性填入
 * @param {number} [opts.startDelay=0] - 开始打字前的等待（ms），等待期间可被取消
 * @param {number} [opts.paragraphPause=160] - 换行 / 句末标点后的停顿（ms）
 * @param {function} [opts.scrollToBottom] - 每次内容更新后调用
 * @param {AbortSignal} [opts.signal] - 可选的取消信号
 * @returns {Promise<void>}
 */
export function typewriterHTML(msg, html, opts = {}) {
  const {
    charDelay = 18,
    maxTypedChars = 200,
    scrollToBottom,
    signal,
    startDelay = 0,
    paragraphPause = 160
  } = opts

  // charDelay 为 0 或系统设置了"减少动态效果"时直接填入
  if (charDelay <= 0 || (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    msg.content = html
    scrollToBottom?.()
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    const tokens = tokenizeHTML(html)
    let buffer = ''
    let tokenIdx = 0
    let charIdx = 0
    let typedChars = 0
    let cancelled = false
    /** startDelay 等待是否已结束（等待期间被取消要立刻收尾，不能干等） */
    let started = false

    if (signal) {
      signal.addEventListener('abort', () => {
        cancelled = true
        if (!started) {
          flushRest()
          resolve()
        }
      }, { once: true })
    }

    /**
     * 把剩余内容拼进 buffer（长文快进 / 取消时用）。
     *
     * 当前这个 token **可能已经打了一半** —— 字符数先到上限就是这种情况。
     * 要接的是它**剩下的那截**（`slice(charIdx)`），不是整个 token：整个拼上去会把
     * 已经打出来的前半段再复制一遍。无标签的长结论是**一个**大 text token，
     * 一走快进就会变成"前半段 + 全文"，看着像内容重复了一倍。
     * 标签 token 的 charIdx 恒为 0（逐字只在 text 分支里推进），slice 出来就是它本身。
     */
    function flushRest() {
      if (tokenIdx < tokens.length) {
        buffer += tokens[tokenIdx].content.slice(charIdx)
        tokenIdx++
      }
      for (let i = tokenIdx; i < tokens.length; i++) {
        buffer += tokens[i].content
      }
      msg.content = buffer
      scrollToBottom?.()
    }

    function tick() {
      if (cancelled) {
        // 取消时直接填入剩余内容
        flushRest()
        resolve()
        return
      }

      if (tokenIdx >= tokens.length) {
        resolve()
        return
      }

      const token = tokens[tokenIdx]

      if (token.type === 'tag') {
        // 标签整体注入，不延迟、不计入打字字数
        buffer += token.content
        tokenIdx++
        msg.content = buffer
        tick()
      } else if (typedChars >= maxTypedChars) {
        // 超过打字上限：剩余全部直接填入，避免长回答让用户干等
        flushRest()
        resolve()
      } else {
        // 纯文本逐字注入
        buffer += token.content[charIdx]
        charIdx++
        typedChars++
        msg.content = buffer
        scrollToBottom?.()

        // 当前 token 处理完毕
        if (charIdx >= token.content.length) {
          tokenIdx++
          charIdx = 0
        }

        // 换行 / 句末标点后多停一拍，让结论"一段一段"出现（而不是匀速吐字）
        const ch = token.content[charIdx - 1] || ''
        const atSentenceEnd = ch === '\n' || '。！？；'.includes(ch)
        setTimeout(tick, atSentenceEnd ? paragraphPause : charDelay)
      }
    }

    if (startDelay > 0) {
      setTimeout(() => {
        started = true
        if (cancelled) {
          flushRest()
          resolve()
          return
        }
        tick()
      }, startDelay)
    } else {
      started = true
      tick()
    }
  })
}

/*
 * 取消能力说明：不需要另做 createTypewriter 之类的包装层。
 * typewriterHTML 本身就接受 opts.signal，调用方直接传 AbortSignal 即可 ——
 * 中间那层包装只是把同一个 signal 包了一遍，没有增加任何东西。
 */
