/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 数据规范化统一导出
 *
 * 这里**没有** normalizeAttendance：那份文件零调用方，而且它往 `status` / `date`
 * 这套字段规范化 —— 那是旧 schema，全项目没有任何写入方写它（写入方写的是
 * `type` / `startDate` / `endDate`）。所以它不是"定义好了等接线"，而是
 * "接上去就会**造出**字段漂移"：它会把本来读得对的记录规范化成读不到的键。
 * 读考勤记录请用 `utils/attendanceFields.js`（本次修复新增，同一份语义只此一处）。
 */
export { normalizeStudent, studentIdentityKey } from './student'
export { normalizeTask } from './task'
export { normalizeTalk } from './talk'
// 日程（store.node）：新增与编辑共用一份，顺带把老记录的 date 落定成
// startDate/endDate（读时回落、编辑时落定，见该文件顶部）
export { normalizeSchedule } from './schedule'
// 年级/民族的写法归一。normalizeStudent 内部已经在用它们；这里再导出，
// 是给"表单里即时归一"（EditorModal 的字段 normalize 钩子）与数据体检用 ——
// 同一份规则只此一处，别在页面里另写一个「汉→汉族」的对照表。
export { normalizeGrade, normalizeNation, isStandardGrade, isStandardNation, optionsWith } from './dict'