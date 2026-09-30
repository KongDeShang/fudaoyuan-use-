/**
 * 持久化层 — 内存 ↔ 数据库行映射
 * 参考矿山智工 persistence.js 的依赖注入模式
 */
import * as db from '../utils/database'
import { now } from '../utils/dates'

export const LOG_WINDOW = 500

export function createPersistence(ctx) {
  const {
    students, attendance, dorm, leave, pcontact, stay, discipline,
    warnhelp, scores, zongce, finance, honor, comp, compAwards,
    party, org, focus, psych, meeting, safety,
    tasks, talks, node,
    graduate, policy, material, learning,
    settings, custom, seatPlan, logs, conversations,
    dbReady, dbError, loading
  } = ctx

  function toRow(value) {
    return value === undefined ? null : value
  }

  // ===== 内存 → 数据库行 =====

  function studentsToRows() {
    const stamp = now()
    return (students.value || []).map(s => ({
      id: s.id,
      student_no: toRow(s.studentNo),
      name: toRow(s.name),
      gender: toRow(s.gender),
      class_name: toRow(s.class),
      major: toRow(s.major),
      department: toRow(s.department),
      phone: toRow(s.phone),
      email: toRow(s.email),
      id_card: toRow(s.idCard),
      enroll_year: toRow(s.enrollYear),
      level: toRow(s.level),
      status: s.status || '在读',
      tags_json: JSON.stringify(s.tags || []),
      focus: toRow(s.focus),
      focus_level: toRow(s.focusLevel),
      dorm_room: toRow(s.dormRoom),
      hometown: toRow(s.hometown),
      emergency_contact: toRow(s.emergencyContact),
      emergency_phone: toRow(s.emergencyPhone),
      political_status: toRow(s.politicalStatus),
      join_date: toRow(s.joinDate),
      notes: toRow(s.notes),
      custom_fields_json: JSON.stringify(s.customFields || {}),
      created_at: s.createdAt || stamp,
      updated_at: stamp
    }))
  }

  function tasksToRows() {
    const stamp = now()
    return (tasks.value || []).map(t => ({
      id: t.id,
      title: toRow(t.title),
      duty: toRow(t.duty),
      source: toRow(t.source),
      class_scope: toRow(t.classScope),
      due_date: toRow(t.dueDate),
      priority: t.priority || 'P1',
      status: t.status || 'todo',
      notes: toRow(t.notes),
      completed_at: toRow(t.completedAt),
      created_at: t.createdAt || stamp,
      updated_at: stamp
    }))
  }

  function talksToRows() {
    const stamp = now()
    return (talks.value || []).map(t => ({
      id: t.id,
      date: toRow(t.date),
      student_id: toRow(t.studentId),
      student_name: toRow(t.studentName),
      way: t.way || '面谈',
      topic: toRow(t.topic),
      content: toRow(t.content),
      assessment: toRow(t.assessment),
      measures: toRow(t.measures),
      follow_up: t.followUp ? 1 : 0,
      follow_up_date: toRow(t.followUpDate),
      follow_up_done: t.followUpDone ? 1 : 0,
      created_at: t.createdAt || stamp,
      updated_at: stamp
    }))
  }

  function attendanceToRows() {
    const stamp = now()
    return (attendance.value || []).map(a => ({
      id: a.id,
      date: toRow(a.date),
      student_id: toRow(a.studentId),
      student_name: toRow(a.studentName),
      status: a.status || '到校',
      notes: toRow(a.notes),
      created_at: a.createdAt || stamp
    }))
  }

  function logsToRows() {
    const list = (logs.value || []).slice(0, LOG_WINDOW)
    return list.map((log, index) => ({
      id: log.id || String(list.length - index),
      timestamp: log.timestamp || now(),
      action: toRow(log.action),
      target: toRow(log.target),
      detail: toRow(log.detail),
      actor: toRow(log.actor)
    }))
  }

  // ===== 落盘 =====

  let saveTimer = null

  async function saveNow() {
    if (!dbReady.value) return false
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
    try {
      const written = await db.persist()
      return written
    } catch (error) {
      dbError.value = `保存失败：${error.message}`
      console.error('[数据库] 保存失败', error)
      return false
    }
  }

  function scheduleSave() {
    if (!dbReady.value) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => { saveNow() }, 600)
  }

  function persistAll() {
    if (!dbReady.value) return
    db.replaceAll({
      students: studentsToRows(),
      tasks: tasksToRows(),
      talks: talksToRows(),
      attendance: attendanceToRows(),
      logs: logsToRows()
      // 其他表后续补充
    })
    scheduleSave()
  }

  // ===== 数据库行 → 内存 =====

  function safeJson(raw, fallback) {
    if (!raw) return fallback
    try {
      const parsed = JSON.parse(raw)
      return typeof parsed === 'object' ? parsed : fallback
    } catch { return fallback }
  }

  async function hydrateFromDb() {
    // 学生
    const studentRows = db.all('students')
    students.value = studentRows.map(row => ({
      id: row.id,
      studentNo: row.student_no || '',
      name: row.name || '',
      gender: row.gender || '',
      class: row.class_name || '',
      major: row.major || '',
      department: row.department || '',
      phone: row.phone || '',
      email: row.email || '',
      idCard: row.id_card || '',
      enrollYear: row.enroll_year || '',
      level: row.level || '',
      status: row.status || '在读',
      tags: safeJson(row.tags_json, []),
      focus: row.focus || '',
      focusLevel: row.focus_level || '',
      dormRoom: row.dorm_room || '',
      hometown: row.hometown || '',
      emergencyContact: row.emergency_contact || '',
      emergencyPhone: row.emergency_phone || '',
      politicalStatus: row.political_status || '',
      joinDate: row.join_date || '',
      notes: row.notes || '',
      customFields: safeJson(row.custom_fields_json, {}),
      createdAt: row.created_at || '',
      updatedAt: row.updated_at || ''
    }))

    // 任务
    const taskRows = db.all('tasks')
    tasks.value = taskRows.map(row => ({
      id: row.id,
      title: row.title || '',
      duty: row.duty || '',
      source: row.source || '',
      classScope: row.class_scope || '',
      dueDate: row.due_date || '',
      priority: row.priority || 'P1',
      status: row.status || 'todo',
      notes: row.notes || '',
      completedAt: row.completed_at || '',
      createdAt: row.created_at || '',
      updatedAt: row.updated_at || ''
    }))

    // 谈话
    const talkRows = db.all('talks')
    talks.value = talkRows.map(row => ({
      id: row.id,
      date: row.date || '',
      studentId: row.student_id || '',
      studentName: row.student_name || '',
      way: row.way || '面谈',
      topic: row.topic || '',
      content: row.content || '',
      assessment: row.assessment || '',
      measures: row.measures || '',
      followUp: !!row.follow_up,
      followUpDate: row.follow_up_date || '',
      followUpDone: !!row.follow_up_done,
      createdAt: row.created_at || '',
      updatedAt: row.updated_at || ''
    }))

    // 考勤
    const attendRows = db.all('attendance')
    attendance.value = attendRows.map(row => ({
      id: row.id,
      date: row.date || '',
      studentId: row.student_id || '',
      studentName: row.student_name || '',
      status: row.status || '到校',
      notes: row.notes || '',
      createdAt: row.created_at || ''
    }))

    // 日志
    const logRows = db.all('logs')
    logs.value = logRows.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))).map(row => ({
      id: row.id,
      timestamp: row.timestamp || '',
      action: row.action || '',
      target: row.target || '',
      detail: row.detail || '',
      actor: row.actor || ''
    }))

    // 设置
    const settingsRow = db.queryOne("SELECT value FROM meta WHERE key = 'settings'")
    if (settingsRow) {
      try { settings.value = JSON.parse(settingsRow.value) } catch { settings.value = {} }
    }
  }

  return {
    toRow,
    studentsToRows, tasksToRows, talksToRows, attendanceToRows, logsToRows,
    saveNow, scheduleSave, persistAll,
    safeJson, hydrateFromDb
  }
}