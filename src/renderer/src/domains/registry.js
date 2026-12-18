/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 域注册中心 — 统一管理菜单和路由
 * 参考矿山智工 registry.js 的设计
 */

/** @type {any[]} */
const domains = []

/**
 * 当前构建的产品形态。
 *
 * `__APP_EDITION__` 由 Vite 在构建期注入；单测里也由 Vite 注入默认值。
 * 直接调用 registry 的 Node 脚本若没有注入，则回落到辅导员端。
 */
function currentEdition() {
  return typeof __APP_EDITION__ === 'string' ? __APP_EDITION__ : 'counselor'
}

/** 未声明 editions 的域默认两端可见；显式声明后只列在对应产品中。 */
export function domainVisibleForEdition(/** @type {any} */ def, edition = currentEdition()) {
  const editions = def && Array.isArray(def.editions) ? def.editions : null
  return !editions || editions.includes(edition)
}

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
 * @param {boolean} [def.hidden=false] - **不进侧边栏菜单，但照常有路由**
 *   （批次六：本地模型、数据体检搬进设置页之后留下的那个入口）。
 *   与"把视图从 domain 摘出去、手写进 router/index.js"的区别：那样做这个域
 *   就不再算一个域了（`domainAt()`、政策分类、快捷键表都找不到它），
 *   而这里只是不占侧边栏那一行 —— 路由、Alt+9、通知中心跳转全都照旧。
 * @param {boolean} [def.sidebarHidden=false] - **只不进侧栏，命令面板/标题/快捷键仍能找到**
 *   适合"侧栏已经有更自然入口"的页面（例如设置：侧栏底部齿轮）。
 *   与 hidden 的区别：hidden 之后 getMenus 不再返回它，命令面板也搜不到。
 * @param {string[]} [def.editions] - 这个域可见的产品形态。未声明时两端都可见。
 * @param {string} [def.featureFlag] - 这个模块整页属于哪一档（评审 0.8）。填了之后：
 *   ① 它下面的路由自动带上 `meta.featureFlag`，路由守卫据此拦截；
 *   ② 侧边栏/命令面板在当前档位不够时**不列出**这个入口（点了又被弹回来更困惑）。
 *   key 必须是 features/featureFlags.js 登记过的 —— 写错等于「永远没有」（checkFeature
 *   对认不出的 key 返回 ok:false），所以有测试盯着每一个 featureFlag 都是真 key。
 * @param {string} [def.policyCategory] - 这个模块对应的政策库分类（批次七 · 7E）。
 *   填了才在顶栏出现「政策依据」入口，取 POLICY_CATEGORIES 里的一个值 ——
 *   写一个库里不存在的分类，入口点过去就是"筛选出 0 条"，看着像库空了。
 *   **只在真有这个模块的规矩时才填**：谈心谈话、家长联系这类没有成文规定可依的，
 *   不填就是不出现，而不是出现一个点进去什么都没有的入口。
 */
export function registerDomain(/** @type {any} */ def) {
  if (domains.some(d => d.id === def.id)) {
    // 防重复注册，但**要留痕**。静默 return 的代价是：两个模块文件不小心用了
    // 同一个 id（复制粘贴改一半最典型），后注册的那个被整个丢掉 —— 菜单里少一项、
    // 路由 404、页面上什么都没有，而控制台一个字都没有，只能靠人肉比对 id 找。
    // 这里报出 id 与 label，至少能一眼看出是"哪个域没进去"。
    console.warn(`[域注册] id「${def.id}」重复，已忽略后注册的「${def.label || '(无名称)'}」`)
    return
  }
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
export function getDomains({ edition = currentEdition() } = {}) {
  return domains.filter(d => domainVisibleForEdition(d, edition)).sort((a, b) => {
    const groupOrder = getGroupOrder(a.group) - getGroupOrder(b.group)
    if (groupOrder !== 0) return groupOrder
    return (a.order || 0) - (b.order || 0)
  })
}

/**
 * 获取分组菜单（供 App.vue 侧边栏使用）
 */
/**
 * 获取分组菜单（供侧边栏 / 命令面板 / 顶栏标题使用）。
 *
 * @param {object}   [opts]
 * @param {Function} [opts.allow] 当前档位下这个 featureFlag 可不可见。不传 = 全部可见
 *   （registry 不认识档位 store：判定只有 tierStore 一处，界面把它注进来）。
 * @param {Function} [opts.access] 当前登录身份能不能看这个域（features/accessControl）。
 *   不传 = 不做身份过滤（单测与构建期清单仍拿全量）。
 * @param {string}   [opts.edition] 当前产品形态；不传时使用构建期注入值。
 */
export function getMenus({ allow, access, edition = currentEdition() } = {}) {
  const groups = new Map()
  const canSee = typeof allow === 'function' ? allow : () => true
  const canOpen = typeof access === 'function' ? access : () => true
  for (const d of getDomains({ edition })) {
    // hidden 的域不出现在侧边栏（设置页里已经有一份同样的入口，占两行只会让人
    // 以为侧边栏那个和设置里那个不是一回事）。
    if (d.hidden) continue
    // 档位不够的入口不列出来（评审 0.8）：路由那边有守卫会拦，但「点得进去又被打回来」
    // 比一开始就不出现在菜单里更让人困惑。
    if (d.featureFlag && !canSee(d.featureFlag)) continue
    // 身份不够的入口同理：菜单直接不出现，路由守卫兜底。
    if (!canOpen(d.id)) continue
    if (!groups.has(d.group)) {
      groups.set(d.group, { name: d.group, items: [] })
    }
    groups.get(d.group).items.push({
      path: `/${d.id}`,
      label: d.label,
      icon: d.icon,
      badge: d.badge ? d.badge() : null,
      pin: false,
      featureFlag: d.featureFlag || null,
      sidebarHidden: d.sidebarHidden === true
    })
  }
  // 因档位被滤空的组不能留：那会渲染成一个只有标题的栏。
  // 不传 allow 时不可能出现空组（每个非 hidden 域都会加一项），所以这一步是无副作用的。
  return [...groups.values()].filter(g => g.items.length > 0)
}

/**
 * 按路径找这个域（批次七 · 7E 顶栏的「政策依据」要问"我现在在哪一页"）。
 *
 * 认的是 `/${id}`，与 getMenus 给的菜单 path 是同一个口径 —— 两处各算一遍，
 * 迟早有一处会认不出某个域的入口。
 */
export function domainAt(/** @type {any} */ path, { edition = currentEdition() } = {}) {
  const p = String(path || '')
  return getDomains({ edition }).find(d => `/${d.id}` === p) || null
}

/**
 * 获取所有路由（供 Router 使用）
 */
export function getRoutes({ edition = currentEdition() } = {}) {
  return getDomains({ edition }).flatMap(d => (d.routes || []).map((/** @type {any} */ r) => {
    // 每条路由带上所属域 id：访问守卫（features/accessControl）按它判定当前
    // 登录身份能不能进这一页。路由自己写的 meta 优先合并。
    const base = { ...r, meta: { domainId: d.id, ...(r.meta || {}) } }
    // 域上声明了 featureFlag 的，路由自动带上 meta —— 守卫按它拦（评审 0.8）。
    if (!d.featureFlag) return base
    return { ...base, meta: { ...base.meta, featureFlag: d.featureFlag } }
  }))
}

/**
 * 分组排序优先级
 *
 * 顺序按"日常用得多不多"排：工作台 → 学生事务 → 学业 → 党团关怀 →
 * 就业与资料 → 政策与信息 → 系统。**这个键必须与各 domain 里写的 group
 * 一字不差**：写错一个字不会报错，只会静默掉到末尾（?? 99）—— 之前那份
 * 名单里就没有「政策与信息」，两个入口一直沉在侧边栏最后。
 */
/** @param {any} group */
function getGroupOrder(group) {
  /** @type {Record<string, number>} */
  const order = {
    '工作台': 1,
    '学生事务': 2,
    '学业与资助': 3,
    '党团与关怀': 4,
    '就业与资料': 5,
    '班委协作': 6,
    // 政策智库与信息采集原先挂在「就业与资料」下（审查 D4）：一边是"查询用的
    // 依据"，一边是"把外部信息取回来"，都跟就业、跟班务资料不是一回事 ——
    // 找政策时不会想到去"就业"那一栏里翻。单列一组，名字就说清这一栏是干什么的；
    // 两个入口本来是一件事的两端（采集到的通知一键归档入政策库），同组相邻正好。
    '政策与信息': 7,
    '系统': 8
  }
  return order[group] ?? 99
}
