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
 * @param {string} [def.policyCategory] - 这个模块对应的政策库分类（批次七 · 7E）。
 *   填了才在顶栏出现「政策依据」入口，取 POLICY_CATEGORIES 里的一个值 ——
 *   写一个库里不存在的分类，入口点过去就是"筛选出 0 条"，看着像库空了。
 *   **只在真有这个模块的规矩时才填**：谈心谈话、家长联系这类没有成文规定可依的，
 *   不填就是不出现，而不是出现一个点进去什么都没有的入口。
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
 * 按路径找这个域（批次七 · 7E 顶栏的「政策依据」要问"我现在在哪一页"）。
 *
 * 认的是 `/${id}`，与 getMenus 给的菜单 path 是同一个口径 —— 两处各算一遍，
 * 迟早有一处会认不出某个域的入口。
 */
export function domainAt(path) {
  const p = String(path || '')
  return getDomains().find(d => `/${d.id}` === p) || null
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