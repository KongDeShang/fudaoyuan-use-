/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 路由门控（批次 0 · P-03）
 *
 * 整页的功能（政策库、画像这种是一个页签的就不走这里）在路由上标一个
 * `meta.featureFlag`，进不去就别进去 —— 让人打开一个空页面、或者一个
 * 到处是灰按钮的页面，比直接说清楚"这是哪一档的功能"更糟。
 *
 * 判定本身抽成 `featureGuardDecision` 这种**不依赖 vue-router** 的纯函数：
 * 守卫是要紧路径，而"守卫到底会不会拦、拦下来去哪"必须能直接测
 * （tests/routeGuard.test.js），不能靠"跑起来点一下看看"。
 *
 * ⚠️ 批次 0 **没有给任何路由挂 meta.featureFlag** —— 这一批不许改变功能行为。
 * 批次一起给新页面挂，那时守卫才开始真的拦人。
 */
import { useTierStore } from './tierStore'
import { promptUpgrade } from './upgradeGuide'

/** 被拦下来去哪儿：首页。不弹"404"，也不留在原地转圈 */
export const DENIED_REDIRECT = '/home'

/**
 * @param {Object} to vue-router 的 to（只用它的 meta）
 * @param {Function} check (key) => checkFeature 的结果
 * @returns {{allow:boolean, key?:string, fallback?:string, requiredTierName?:string, redirect?:string}}
 */
export function featureGuardDecision(to, check) {
  const t = /** @type {any} */ (to)
  const key = t && t.meta && t.meta.featureFlag
  if (!key) return { allow: true }
  const r = check(key)
  if (r.ok) return { allow: true }
  return {
    allow: false,
    key,
    fallback: r.fallback,
    requiredTierName: r.requiredTierName,
    redirect: DENIED_REDIRECT
  }
}

/**
 * 把守卫装到 router 上。调用点在 router/index.js —— 装在**路由定义之后**，
 * 这样它拿到的是最终那张路由表。
 */
/** @param {any} router */
export function installFeatureGuard(router) {
  router.beforeEach((/** @type {any} */ to) => {
    const store = useTierStore()
    const d = featureGuardDecision(to, (/** @type {any} */ k) => store.check(k))
    if (d.allow) return true
    // 弹窗**不 await**：导航不该等一个要用户点确定的框。
    // 24 小时节流在 promptUpgrade 里，这里每次都调不会变成每次弹。
    promptUpgrade(String(d.key || ''))
    return { path: d.redirect }
  })
}
