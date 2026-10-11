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
    followUp: raw.followUp || raw.follow_up || false,
    followUpDate: raw.followUpDate || raw.follow_up_date || '',
    followUpDone: raw.followUpDone || raw.follow_up_done || false,
    createdAt: raw.createdAt || raw.created_at || today(),
    updatedAt: raw.updatedAt || raw.updated_at || today()
  }
}