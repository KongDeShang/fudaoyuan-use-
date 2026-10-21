/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 把 `source` 的内容**整体**盖到 `target` 上 —— 先清空，再赋值。
 *
 * 为什么不直接 `Object.assign(target, source)`：那样**清不掉 source 里没有的键**。
 * 上一次编辑留下的 `studentId`、上一次新增选过的「状态」会跟着进下一条新记录，
 * 而表单上既没有这个字段、界面上也没有任何提示 —— 属于"存进去了但没人知道"。
 * （EditorModal.resolveIdKeys 的注释里记过同一个坑的另一半。）
 *
 * 为什么 `target` 里的值要按「先删后写」而不是「写空串」：
 * 空串会让 `formData.status === ''` 落在一个 el-select 上，看着像"选了一个空选项"；
 * 删掉才是真的没有，v-model 读出来是 undefined，与从没填过完全一样。
 *
 * 两个对象都是 Vue 的响应式对象，`delete` 与赋值在 Proxy 底下都是响应式的，
 * 所以这一步既改了值、也会把依赖它的模板唤醒。
 */
/** @param {any} target
 * @param {any} source */
export function resetFormTo(target, source) {
  if (!target) return target
  for (const key of Object.keys(target)) delete target[key]
  Object.assign(target, source || {})
  return target
}
