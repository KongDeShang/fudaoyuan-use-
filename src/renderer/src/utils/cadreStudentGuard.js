/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 班委端单班工作区的「学生必须来自本班名册」校验（C · 2026-11-02）。
 *
 * 背景：班委端列表按「当前绑定班」过滤（`store.classOf(studentName)`）。
 * 手输一个名册外的名字，记录能存进去，但会被单班筛选过滤掉——看起来就像
 * "新增没反应"。所以在保存前拦一道，把原因说清；辅导员端（多班）不受影响。
 *
 * @param {{roster:any[], studentName?:string, studentNo?:string, boundClass?:string, singleClass?:boolean}} input
 * @returns {{ok:true} | {ok:false, message:string}}
 */
export function cadreStudentSaveCheck({ roster, studentName, studentNo, boundClass, singleClass }) {
  if (!singleClass) return { ok: true }
  const name = String(studentName || '').trim()
  if (!name) return { ok: true } // 必填校验由表单负责（标红 + 摘要）
  if (!Array.isArray(roster) || !roster.length) {
    return { ok: false, message: '本班还没有学生名册：请先到「学生档案」导入或添加学生，再来录入记录' }
  }
  const matched = roster.some(
    (s) => s.name === name || (String(studentNo || '').trim() && s.studentNo === String(studentNo).trim())
  )
  if (matched) return { ok: true }
  return { ok: false, message: `「${name}」不在本班名册里：请从名册选择，或先到「学生档案」添加该生` }
}
