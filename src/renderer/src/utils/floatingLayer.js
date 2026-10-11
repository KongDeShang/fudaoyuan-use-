/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * Element Plus 的浮层都是 **teleport 到 body** 的：下拉菜单、日期面板、
 * 气泡与提示、对话框、抽屉 —— 它们画在屏幕上、看上去属于某个组件，
 * 在 DOM 里却是 body 的直接子节点。
 *
 * 于是「点组件外部就收起来」这类监听会把"点自己家的下拉菜单"当成点了外面。
 * 学生档案抽屉就是这么坏的：抽屉没有遮罩，靠一个 document 级 pointerdown
 * 判断点在不在抽屉里，白名单原先只写了 `.el-overlay` / `.el-drawer` ——
 * 点「导出档案」里那一项时，菜单在 body 下、不在白名单里，抽屉先一步关掉，
 * 菜单跟着消失（审查 C7）。
 *
 * 判断依据是这套选择器：
 *   .el-popper   —— 下拉菜单 / 日期面板 / 气泡 / 提示（EP 的浮层内容都有这个类）
 *   .el-overlay  —— 对话框、抽屉、确认框的外层容器
 *   .el-drawer   —— 抽屉本体（`.el-overlay` 之外再留一份保险）
 *
 * 有意**不含** `.el-message`（右上角的提示条）：它不是可点的东西，
 * 点它等同于点了别处。
 */
export const FLOATING_SELECTOR = '.el-popper, .el-overlay, .el-drawer'

/**
 * target 是否落在浮层里（或浮层的子节点里）。
 *
 * @param {EventTarget|null} target 事件目标（一般是 e.target）
 * @returns {boolean}
 */
export function isFloatingLayer(target) {
  // `closest` 在 Element 上；event.target 的类型是 EventTarget（文本节点等也在其列），
  // 所以这里先按函数判一次再调（运行时本来就是这么防的），取值处标注一下类型。
  const el = /** @type {any} */ (target)
  return !!(target && typeof el.closest === 'function' && el.closest(FLOATING_SELECTOR))
}
