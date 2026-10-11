/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { reactive } from 'vue'

/**
 * 视图状态共享（模块 B / E）
 *
 * 问题：Finance / Org / Psych / Honor 等「双视图」页面，viewMode / drillIn /
 * filterTerm 是各视图组件自己的 ref。同一个 store 的数据不会不同步，用户感知的
 * 「按班级和按等级数据不同步」其实是**筛选状态没跟着走**：在班级视图选了学期，
 * 切到等级视图时 filterTerm 仍是旧值（或空），两边看着就不是同一批数据。
 *
 * 解法：状态提到组件之外、按 domain 存一份。同一 domain 的所有视图实例读同一个
 * reactive 对象 —— 同页切换视图时筛选自然一致；组件卸载（切页）时状态也不销毁，
 * 回来还是离开前的筛选与视角（顺带完成「列表页状态保留」）。
 *
 * 注意：
 *   · 只存「可恢复的浏览状态」（筛选词、视角、钻取组），不存临时 UI 态
 *     （弹窗开没开、时间线选的是谁 —— 那些每次进来应该是干净的）。
 *   · 内存里每个 domain 只存一个小对象，不是把组件常驻，代价可忽略。
 *   · 用户明确要「重置」时（如筛选条件清空按钮）直接改状态本身即可。
 *   · 这里原来还有一个 `resetViewState(domain)`（删掉状态、下次重建 defaults），
 *     文件注释说它用于「毕业归档后换一批学生」——但全项目零调用：毕业归档之后
 *     视图状态**不会**被重置。目前没看出实际后果（钻取到的班级空了要自己退出来），
 *     所以先按死代码删掉；真要恢复「归档后清空浏览状态」，把这几行加回来即可。
 */

const states = new Map()

/**
 * 取某 domain 的共享视图状态；没有则按 defaults 初始化。
 *
 * @param {string} domain 页面域，如 'finance' / 'org' / 'psych' / 'honor'
 * @param {Object} defaults 初始状态（只在首次创建时生效）
 * @returns {Object} reactive 状态对象，模板直接 `v-model="ui.xxx"`
 */
export function useViewState(domain, defaults) {
  if (!states.has(domain)) {
    states.set(domain, reactive({ ...(defaults || {}) }))
  }
  return states.get(domain)
}
