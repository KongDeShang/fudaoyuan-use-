/**
 * 流式打字机效果
 * 参考矿山智工 typewriter.js
 */

/**
 * 创建打字机实例
 * @param {Object} options
 * @param {Function} options.onChunk - 每次输出一块时回调
 * @param {Function} options.onComplete - 完成时回调
 * @param {number} options.speed - 每字符间隔(ms)
 * @returns {Object} { start, stop, append }
 */
export function createTypewriter(options = {}) {
  const { onChunk, onComplete, speed = 30 } = options
  let buffer = ''
  let timer = null
  let running = false

  function tick() {
    if (!buffer.length) {
      running = false
      onComplete?.()
      return
    }

    // 一次输出 1-3 个字符，模拟自然打字
    const chunkSize = Math.min(Math.floor(Math.random() * 3) + 1, buffer.length)
    const chunk = buffer.slice(0, chunkSize)
    buffer = buffer.slice(chunkSize)

    onChunk?.(chunk)
    timer = setTimeout(tick, speed + Math.random() * 20)
  }

  return {
    /**
     * 追加文本（流式场景会多次调用）
     */
    append(text) {
      buffer += text
      if (!running) {
        running = true
        tick()
      }
    },

    /**
     * 立即显示所有剩余文本
     */
    flush() {
      clearTimeout(timer)
      if (buffer) {
        onChunk?.(buffer)
        buffer = ''
      }
      running = false
      onComplete?.()
    },

    /**
     * 停止
     */
    stop() {
      clearTimeout(timer)
      buffer = ''
      running = false
    },

    get isRunning() { return running }
  }
}