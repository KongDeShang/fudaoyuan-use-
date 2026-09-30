/**
 * 老师傅模式（叙述风格）
 * 参考矿山智工 masterPersona.js
 * 将 AI 响应转换为经验丰富的辅导员口吻
 */

const PREFIXES = [
  '小同学，',
  '同学你好，',
  '这个问题啊，',
  '说到这个，',
  '我在高校工作这些年，',
  ''
]

const CONNECTORS = [
  '其实呢，',
  '怎么说呢，',
  '你听我说，',
  '据我了解，',
  '一般来说，',
  ''
]

const SUFFIXES = [
  '你好好琢磨琢磨。',
  '有什么不明白的随时问我。',
  '希望能帮到你。',
  '咱们一起努力。',
  '加油！',
  ''
]

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }

/**
 * 转换为老师傅口吻
 * @param {string} text - 原始文本
 * @param {Object} options
 * @param {boolean} options.enabled - 是否启用
 * @returns {string} 转换后的文本
 */
export function applyMasterPersona(text, options = {}) {
  const { enabled = true } = options
  if (!enabled || !text) return text

  // 不转换列表/表格等结构化内容
  if (text.includes('|') || text.includes('```') || text.startsWith('- ')) {
    return text
  }

  const prefix = pick(PREFIXES)
  const connector = pick(CONNECTORS)

  // 只在开头添加口吻词，保持内容完整
  return `${prefix}${connector}${text}`
}

/**
 * 检测是否应使用老师傅模式
 */
export function shouldUseMaster(text) {
  // 询问类问题适合老师傅口吻
  const patterns = [/怎么/, /如何/, /为什么/, /是什么/, /能不能/, /可以吗/]
  return patterns.some(p => p.test(text))
}