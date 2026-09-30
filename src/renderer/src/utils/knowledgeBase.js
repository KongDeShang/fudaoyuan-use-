/**
 * 知识库检索
 * 参考矿山智工 knowledgeBase.js
 * 本地政策/制度文档的关键词检索
 */

/**
 * 创建知识库
 * @returns {Object} { add, search, remove, clear }
 */
export function createKnowledgeBase() {
  const entries = []

  /**
   * 添加知识条目
   * @param {Object} entry
   * @param {string} entry.id - 唯一 ID
   * @param {string} entry.title - 标题
   * @param {string} entry.content - 内容
   * @param {string} entry.category - 分类
   * @param {string[]} entry.tags - 标签
   */
  function add(entry) {
    const existing = entries.findIndex(e => e.id === entry.id)
    const record = {
      ...entry,
      keywords: extractKeywords(entry.title + ' ' + (entry.content || '') + ' ' + (entry.tags || []).join(' '))
    }
    if (existing >= 0) {
      entries[existing] = record
    } else {
      entries.push(record)
    }
  }

  /**
   * 搜索
   * @param {string} query - 查询文本
   * @param {Object} options
   * @param {string} options.category - 按分类过滤
   * @param {number} options.limit - 最大返回数
   * @returns {Object[]} 匹配结果
   */
  function search(query, options = {}) {
    const { category, limit = 10 } = options
    const queryKeywords = extractKeywords(query)
    if (!queryKeywords.length) return []

    let results = entries
      .map(entry => {
        let score = 0
        for (const qk of queryKeywords) {
          if (entry.keywords.includes(qk)) score += 1
          if (entry.title.includes(qk)) score += 3
          if ((entry.tags || []).some(t => t.includes(qk))) score += 2
        }
        return { ...entry, score }
      })
      .filter(e => e.score > 0)

    if (category) {
      results = results.filter(e => e.category === category)
    }

    results.sort((a, b) => b.score - a.score)
    return results.slice(0, limit)
  }

  function remove(id) {
    const idx = entries.findIndex(e => e.id === id)
    if (idx >= 0) entries.splice(idx, 1)
  }

  function clear() { entries.length = 0 }

  return { add, search, remove, clear, getAll: () => [...entries] }
}

/**
 * 提取关键词（简单分词）
 */
function extractKeywords(text) {
  if (!text) return []
  // 中文按字/词拆分 + 英文按空格拆分
  const chinese = text.match(/[一-龥]{2,}/g) || []
  const english = text.match(/[a-zA-Z]{3,}/g) || []
  return [...new Set([...chinese, ...english.map(w => w.toLowerCase())])]
}