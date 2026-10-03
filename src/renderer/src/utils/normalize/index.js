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