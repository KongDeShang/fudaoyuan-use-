/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 谈话记录规范化
 * 参考辅导员平台 data.js normTalk
 */
import { uid, today } from '../dates'

/** @param {any} raw */
export function normalizeTalk(raw) {
  return {
    id: raw.id || uid('talk'),
    date: raw.date || today(),
    studentId: raw.studentId || raw.student_id || '',
    studentName: String(raw.studentName || raw.student_name || '').trim(),
    way: raw.way || '面谈',
    topic: String(raw.topic || '').trim(),
    content: String(raw.content || '').trim(),
    assessment: String(raw.assessment || raw.judge || '').trim(),
    measures: String(raw.measures || '').trim(),
    followUp: asBool(raw.followUp || raw.follow_up || false),
    followUpDate: raw.followUpDate || raw.follow_up_date || '',
    followUpDone: asBool(raw.followUpDone || raw.follow_up_done || false),
    createdAt: raw.createdAt || raw.created_at || today(),
    updatedAt: raw.updatedAt || raw.updated_at || today()
  }
}

/**
 * 「需回访 / 已完成」这类布尔开关归一。
 *
 * 页面手录传来的是真布尔；批量导入、AI 写工具传来的可能是「是/否」「1/0」
 * 甚至「true/false」这些字符串。不归一的话，导入一行「否」会存成**真值字符串**
 * —— `talkStats` 按 truthy 数「待回访」，一条明明不用回访的谈话会被当成待回访。
 */
/** @param {any} v */
function asBool(v) {
  if (typeof v === 'boolean') return v
  const s = String(v ?? '').trim().toLowerCase()
  if (['1', 'true', 'yes', 'y', '是', '有', '需'].includes(s)) return true
  if (['0', 'false', 'no', 'n', '否', '无', '不需要', '不需'].includes(s)) return false
  return !!v
}
