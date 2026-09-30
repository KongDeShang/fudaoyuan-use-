/**
 * 考勤记录规范化
 * 参考辅导员平台 data.js
 */
import { uid, today } from '../dates'

export function normalizeAttendance(raw) {
  return {
    id: raw.id || uid('att'),
    date: raw.date || today(),
    studentId: raw.studentId || raw.student_id || '',
    studentName: String(raw.studentName || raw.student_name || '').trim(),
    status: ['到校', '迟到', '请假', '缺勤'].includes(raw.status) ? raw.status : '到校',
    notes: String(raw.notes || '').trim(),
    createdAt: raw.createdAt || raw.created_at || today()
  }
}