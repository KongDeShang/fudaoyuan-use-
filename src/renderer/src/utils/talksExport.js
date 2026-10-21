/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 谈心谈话导出（P15）。
 *
 * 这个模块只做一件事：把一批谈话记录变成一张表。**范围由调用方给** ——
 * 页面传进来的是**当前筛选结果**，屏幕上是什么，文件里就是什么。
 *
 * 为什么单独拆出来：原来这段话写在 Talks.vue 的事件处理器里，而它读的是
 * `store.talks`（全库）。于是页面上筛到"3 月的计算机1班"，导出的却是全库
 * 两百多条，且**没有任何提示** —— 用户拿着这个文件做汇报，从第一行起就是错的，
 * 而文件本身看不出问题（表头、格式、编码全对）。同一份装配逻辑放在这里，
 * 既测得了，也让"导的是哪一批"变成一个有类型的事实（list 参数），
 * 而不是处理器里顺手写下的一个变量名。
 */

/** CSV 表头。列的顺序与下面装配行的顺序**必须一一对应**（同一个文件里改一处）。 */
export const TALK_EXPORT_HEADERS = [
  '日期', '学生', '班级', '方式', '主题', '内容', '研判', '措施', '需回访', '回访日期', '回访完成'
]

/** 一条谈话 → 一行。班级取学生档案（谈话记录上不存班级，班级会随分班变动）。 */
/** @param {any} store
 * @param {any} t */
export function talkExportRow(store, t) {
  const s = store.studentByName(t.studentName)
  return [
    t.date || '', t.studentName || '', (s && s.class) || '', t.way || '', t.topic || '',
    t.content || '', t.assessment || '', t.measures || '',
    t.followUp ? '是' : '否', t.followUpDate || '', t.followUpDone ? '已完成' : '未完成'
  ]
}

/**
 * 批量装配：{ headers, rows }，可直接交给 exportCSV。
 * @param {Object} store 用来查学生班级
 * @param {Array<any>} list **要导出的那一批**（页面给筛选结果，不是全库）
 */
export function buildTalkExport(store, list) {
  return {
    headers: TALK_EXPORT_HEADERS.slice(),
    rows: (Array.isArray(list) ? list : []).map(t => talkExportRow(store, t))
  }
}

/**
 * 导出提示里那句条数说明。
 *
 * 导出的比全库少时必须说清楚 —— 否则用户拿着一个"只有 3 条"的文件，
 * 最自然的理解是"记录丢了两百条"。少的那部分是被筛掉的，就说是被筛掉的。
 *
 * @param {number} exported 本次导出条数
 * @param {number} total 全库条数
 */
export function talkExportSummary(exported, total) {
  const n = Number(exported) || 0
  const all = Number(total) || 0
  if (n === all) return `共 ${all} 条`
  return `当前筛选后 ${n} 条（全部 ${all} 条）`
}
