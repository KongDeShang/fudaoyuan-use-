/**
 * 域注册中心 — 统一管理菜单和路由
 * 参考矿山智工 registry.js 的设计
 */

const domains = []

/**
 * 注册一个业务域
 * @param {Object} def - 域定义
 * @param {string} def.id - 域 ID（唯一标识）
 * @param {string} def.label - 显示名称
 * @param {string} def.icon - Element Plus 图标名
 * @param {string} def.group - 所属分组
 * @param {number} [def.order=0] - 排序权重
 * @param {Object[]} [def.routes] - 路由定义
 * @param {Function} [def.badge] - 角标计算函数
 */
export function registerDomain(def) {
  if (domains.some(d => d.id === def.id)) return // 防重复注册
  domains.push({
    order: 0,
    routes: [],
    badge: null,
    ...def
  })
}

/**
 * 获取所有域（按 group + order 排序）
 */
export function getDomains() {
  return [...domains].sort((a, b) => {
    const groupOrder = getGroupOrder(a.group) - getGroupOrder(b.group)
    if (groupOrder !== 0) return groupOrder
    return (a.order || 0) - (b.order || 0)
  })
}

/**
 * 获取分组菜单（供 App.vue 侧边栏使用）
 */
export function getMenus() {
  const groups = new Map()
  for (const d of getDomains()) {
    if (!groups.has(d.group)) {
      groups.set(d.group, { name: d.group, items: [] })
    }
    groups.get(d.group).items.push({
      path: `/${d.id}`,
      label: d.label,
      icon: d.icon,
      badge: d.badge ? d.badge() : null,
      pin: false
    })
  }
  return [...groups.values()]
}

/**
 * 获取所有路由（供 Router 使用）
 */
export function getRoutes() {
  return domains.flatMap(d => d.routes || [])
}

/**
 * 分组排序优先级
 */
function getGroupOrder(group) {
  const order = {
    '工作台': 1,
    '学生事务': 2,
    '学业与资助': 3,
    '党团与关怀': 4,
    '就业与资料': 5,
    '系统': 6
  }
  return order[group] ?? 99
}