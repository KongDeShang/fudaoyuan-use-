/**
 * 首页「继续搭建」步骤：只从真实数据推导，不落库、不新增字段。
 * 两个版本共用一份实现，差异只在 singleClass 的一组步骤。
 */
import { backupStateOf } from './backup'

/** @param {any} store @param {{ singleClass?: boolean }} [opts] */
export function buildHomeSetupSteps(store, { singleClass = false } = {}) {
  const s = store || {}
  const settings = s.settings || {}
  const count = (key) => (Array.isArray(s[key]) ? s[key].length : 0)
  const hasName = Boolean(settings.userName || settings.counselor)
  const backup = backupStateOf(settings)
  const hasBackup = Boolean(backup && backup.everSucceeded)
  const cadre = settings.cadreWorkspace && typeof settings.cadreWorkspace === 'object'
    ? String(settings.cadreWorkspace.name || '')
    : ''

  if (singleClass) {
    return [
      { key: 'workspace', label: '核对本班信息与班级职务', done: Boolean(cadre), to: '/settings?tab=profile', cta: '去核对' },
      { key: 'students', label: '导入本班学生名单', done: count('students') > 0, to: '/students' },
      { key: 'attendance', label: '录一次考勤', done: count('attendance') > 0, to: '/attendance' },
      { key: 'talk', label: '记一次谈话', done: count('talks') > 0, to: '/talks' },
      { key: 'task', label: '建一条待办', done: count('tasks') > 0, to: '/tasks' },
      { key: 'backup', label: '完成一次加密备份', done: hasBackup, to: '/settings?tab=data', cta: '去备份' }
    ]
  }

  return [
    { key: 'profile', label: '填写姓名与学校', done: hasName, to: '/settings?tab=profile', cta: '去填写' },
    { key: 'students', label: '导入学生名单', done: count('students') > 0, to: '/students' },
    { key: 'timetable', label: '补充课表', done: count('timetable') > 0, to: '/timetable' },
    { key: 'scores', label: '录入成绩', done: count('scores') > 0, to: '/scores' },
    { key: 'talk', label: '记一次谈话', done: count('talks') > 0, to: '/talks' },
    { key: 'task', label: '建一条待办', done: count('tasks') > 0, to: '/tasks' },
    { key: 'backup', label: '完成一次加密备份', done: hasBackup, to: '/settings?tab=data', cta: '去备份' }
  ]
}

/** 是否值得展示「继续搭建」：已经导入学生、但还有未完成项。 */
export function shouldShowHomeSetup(store, opts = {}) {
  if (!store || !Array.isArray(store.students) || store.students.length === 0) return false
  return buildHomeSetupSteps(store, opts).some(step => !step.done)
}
