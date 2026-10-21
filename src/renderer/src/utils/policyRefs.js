/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 模块页顶部的「政策依据」入口（批次七 · 7E）。
 *
 * 每个业务模块在 domains/<id>/domain.js 里声明自己对应哪个政策分类；顶栏据此在
 * 面包屑旁边放一个入口，点了跳到 /policy 并把分类筛好 —— 到了那儿，列表本来就是
 * 按标题归组的，同一份文件的多个版本里标着「现行」的那一条就是主行（7B），
 * 也就是计划里说的「高亮现行版」。
 *
 * ── 一条硬规矩：没有就不出现 ──────────────────────────────────────
 * 这个入口**只在这一类下真的有文件时才出现**。7C 已经定过同一条：附件不在本机时
 * 把「用系统程序打开」收起来，因为让人去点一个必然报错、或者点进去什么都没有的
 * 东西，比什么都不说更糟。一个装在 14 个模块页上的入口，若其中 13 个点进去都是
 * 空列表，用户学到的是"这个按钮没用"，而它本来是这个功能最容易被发现的地方。
 *
 * 分类是自由的（旧记录里可能是任意文本），但**模块声明的那个必须是 POLICY_CATEGORIES
 * 里的一个** —— 这条由测试盯着（见 tests/policyRefs.test.js）。
 */

import { matchCategory } from './policy'

/**
 * 这个模块有没有政策依据可指。
 *
 * @param {{policyCategory?: string}} domain 域定义（见 domains/registry.js）
 * @param {Array<any>} records 政策库里的记录
 * @returns {{category: string, count: number, to: object}|null}
 *   `null` 表示**这一页不该出现这个入口**（没声明分类，或这一类下一份都没有）
 */
export function modulePolicyRef(domain, records) {
  const category = String((domain && domain.policyCategory) || '').trim()
  if (!category) return null
  const count = (records || []).filter(r => r && matchCategory(r, category)).length
  if (!count) return null
  return {
    category,
    count,
    // 只带分类：到了政策库之后，筛选、归组、现行版主行都是那边自己的事
    to: { path: '/policy', query: { category } }
  }
}
