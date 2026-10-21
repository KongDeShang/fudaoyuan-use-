// @ts-check

/**
 * 学生姓名解析（T3-C2）：姓名只做显示，关联必须落到唯一 studentId。
 * 同名多命中时返回 ambiguous，由调用方要求用户选人 —— 绝不取第一条。
 *
 * @param {string} name
 * @param {Array<{id?:any,name?:string}>} students
 * @returns {{ student: any|null, status: 'valid'|'missing'|'ambiguous', count: number }}
 */
export function resolveStudent(name, students = []) {
  const n = String(name == null ? '' : name).trim()
  if (!n) return { student: null, status: 'missing', count: 0 }
  const matches = (Array.isArray(students) ? students : [])
    .filter(s => s && String(s.name == null ? '' : s.name).trim() === n)
  if (matches.length === 1) return { student: matches[0], status: 'valid', count: 1 }
  if (matches.length > 1) return { student: null, status: 'ambiguous', count: matches.length }
  return { student: null, status: 'missing', count: 0 }
}

/**
 * 写路径统一入口：唯一命中才返回学生；同名只能报错。
 * @param {any} store
 * @param {string} name
 * @returns {{ student?: any, error?: string }}
 */
export function studentTarget(store, name) {
  const r = resolveStudent(name, (store && store.students) || [])
  if (r.status === 'ambiguous') {
    return { error: '学生「' + String(name) + '」有 ' + r.count + ' 位同名，请先在学生档案中确认具体是谁' }
  }
  if (!r.student) return { error: '学生「' + String(name) + '」不在档案里' }
  return { student: r.student }
}
