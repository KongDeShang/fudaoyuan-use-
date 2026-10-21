/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 任务记录规范化
 * 参考辅导员平台 data.js normTask
 */
import { uid, today } from '../dates'

/** @param {any} raw */
export function normalizeTask(raw) {
  return {
    id: raw.id || uid('task'),
    title: String(raw.title || '').trim(),
    duty: raw.duty || '',
    source: raw.source || '',
    classScope: String(raw.classScope || raw.class_scope || '').trim(),
    dueDate: raw.dueDate || raw.due_date || '',
    priority: ['P0', 'P1', 'P2'].includes(raw.priority) ? raw.priority : 'P1',
    status: ['todo', 'doing', 'done'].includes(raw.status) ? raw.status : 'todo',
    notes: String(raw.notes || '').trim(),
    completedAt: raw.completedAt || raw.completed_at || '',
    createdAt: raw.createdAt || raw.created_at || today(),
    updatedAt: raw.updatedAt || raw.updated_at || today()
  }
}