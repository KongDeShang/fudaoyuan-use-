/**
 * 备份与恢复 —— 单一数据源
 *
 * 收敛前存在两个独立实现（Settings.vue 的 exportData/importData 与
 * Backup.vue 的 buildPayload/applyImportData），造成两个真实缺陷：
 *
 *   1. 字段集不一致 —— 设置页缺 zongce / custom / seatPlan / logs / conversations，
 *      从设置页导出再导入会**静默丢字段**。
 *   2. 导入只改内存不落盘 —— 两条路径都是 `store[key] = data[key]`，从不触发
 *      markDirty，而 flushNow() 在 pendingParts 为空时直接返回，
 *      于是提示"导入成功"、重启后数据全丢。
 *
 * 现在导出/导入/校验/落盘全部走这里，两个页面只负责选文件与提示。
 */

export const BACKUP_VERSION = '1.0.0'

/**
 * 备份**数据结构**版本，与 BACKUP_VERSION（应用版本号）是两回事。
 *
 * 应用版本每次发版都变，但备份结构可能几个月不动 —— 拿它做迁移判断会天天误报。
 * 这里只在集合增删、字段改名这类"旧文件读进来会错"的时候 +1，
 * 并在 SCHEMA_MIGRATIONS 里补一条升级函数。
 *
 * v1 → v2：补 timetable / comp_works / alumni 三个集合，
 *          并把两个驼峰键名搬回下划线（见 SCHEMA_MIGRATIONS[1]）。
 */
export const SCHEMA_VERSION = 2

/**
 * 集合的中文名 —— 只此一份。
 *
 * 导入前的"这份备份没有 X/Y/Z"报告要逐项点名，设置页的数据统计也要显示中文，
 * 两边各写一份就会漂移（正是本文件开头写的"两个独立实现"老毛病）。
 * 表里没有的键由 labelOf() 退回键名本身，不会显示成 undefined。
 */
export const COLLECTION_LABELS = {
  students: '学生档案', attendance: '考勤记录', dorm: '宿舍管理', leave: '假期动向',
  pcontact: '家长联系', stay: '校外住宿', discipline: '记过处分', warnhelp: '学业预警',
  scores: '成绩记录', zongce: '综合测评', timetable: '课表', finance: '家庭困难',
  honor: '评优榜样', comp: '科创竞赛', comp_awards: '竞赛获奖', comp_works: '科创成果',
  party: '党团发展', org: '班团组织', focus: '重点学生', psych: '心理摸排',
  meeting: '主题班会', safety: '安全事件', alumni: '往届毕业生', tasks: '工作任务',
  talks: '谈话记录', node: '日程表', graduate: '毕业生就业', policy: '政策文件',
  material: '材料归档', learning: '学习资料', logs: '操作日志', conversations: 'AI 对话记录',
  settings: '系统设置', custom: '自定义字段', seatPlan: '座位表'
}

/** 取中文名，表里没有就退回键名 */
export function labelOf(key) {
  return COLLECTION_LABELS[key] || key
}

/** 数组型集合字段。顺序即导出顺序，也是导入时的还原顺序。 */
export const BACKUP_COLLECTIONS = [
  'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
  'warnhelp', 'scores', 'zongce', 'timetable', 'finance', 'honor', 'comp', 'comp_awards',
  'party', 'org', 'focus', 'psych', 'meeting', 'safety', 'comp_works', 'alumni',
  'tasks', 'talks', 'node',
  'graduate', 'policy', 'material', 'learning',
  'logs', 'conversations'
]

/** 对象型字段 */
export const BACKUP_OBJECTS = ['settings', 'custom', 'seatPlan']

/**
 * 构建完整备份包（字段集取并集，不再有"设置页会丢字段"的问题）
 * @param {Object} store - useAppStore() 实例
 */
export function buildBackupPayload(store) {
  const payload = {
    version: BACKUP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString()
  }
  for (const key of BACKUP_COLLECTIONS) {
    payload[key] = store[key] ?? []
  }
  for (const key of BACKUP_OBJECTS) {
    payload[key] = store[key] ?? {}
  }
  return payload
}

/**
 * 各版本的数据结构升级函数。键是**来源版本**，函数把它升到 +1。
 *
 * 迁移只做"旧键名/旧结构搬新位置"这类**形状**调整，绝不替用户填数据。
 * 备份里没有的集合就是没有 —— 按 D9（整体替换 + 导入前明确报告）如实告诉用户
 * "导入后这一栏会被清空"，而不是偷偷补一个空数组装作无事发生。
 */
const SCHEMA_MIGRATIONS = {
  1: (data) => {
    const next = { ...data }
    // 早期导出代码直接把 store 上的属性名写进了文件，于是这两个集合是驼峰
    // （compAwards / compWorks），而库里、以及现在的导出都叫 comp_awards / comp_works。
    // 不搬的话，一份 v1 备份导入后会"看不见"这两个集合：
    // 报告里会平白多出两条"将被清空"，而用户明明导出过这些数据。
    for (const [from, to] of [['compAwards', 'comp_awards'], ['compWorks', 'comp_works']]) {
      if (next[to] === undefined && Array.isArray(next[from])) next[to] = next[from]
      delete next[from]
    }
    return next
  }
}

/**
 * 把备份升到当前结构版本。
 *
 * schemaVersion 缺失按 1 处理（v1 之前没有这个字段）。
 * 比本机更新的版本（用户拿新版应用导出的文件，在本机旧版里导入）**不做降级**，
 * 只是照原样标记 —— 宁可让用户拿到数据，也不因为他换过更新的版本就拒之门外。
 *
 * @returns {{data: Object, fromVersion: number, steps: string[]}}
 */
export function migrateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { data, fromVersion: 0, steps: [] }
  }
  const fromVersion = Number(data.schemaVersion) || 1
  const steps = []
  let current = data
  let v = fromVersion
  while (v < SCHEMA_VERSION) {
    const up = SCHEMA_MIGRATIONS[v]
    if (!up) break
    current = up(current)
    steps.push(`v${v}→v${v + 1}`)
    v += 1
  }
  return {
    data: { ...current, schemaVersion: Math.max(v, fromVersion) },
    fromVersion,
    steps
  }
}

/**
 * 备份体检：**只读**，不修改任何数据。导入前的报告靠它出数。
 *
 * missingCollections / missingObjects 是这份备份里**根本没有**的集合。
 * 按 D9，导入是整体替换 —— 缺什么，用户导入后那一栏就空了，
 * 所以必须在动手前逐项点名，而不是等导完了他自己去发现。
 *
 * @returns {{stats: Object, total: number, missingCollections: string[],
 *            missingObjects: string[], fromVersion: number, futureVersion: boolean}}
 */
export function analyzeBackup(data) {
  const d = (data && typeof data === 'object' && !Array.isArray(data)) ? data : {}
  const stats = {}
  let total = 0
  for (const key of BACKUP_COLLECTIONS) {
    const n = Array.isArray(d[key]) ? d[key].length : 0
    stats[key] = n
    total += n
  }
  const missingCollections = BACKUP_COLLECTIONS.filter(k => !Array.isArray(d[k]))
  const missingObjects = BACKUP_OBJECTS.filter(k => {
    const v = d[k]
    return !v || typeof v !== 'object' || Array.isArray(v)
  })
  const fromVersion = Number(d.schemaVersion) || 1
  return {
    stats,
    total,
    missingCollections,
    missingObjects,
    // 合并后的"导入后会空掉"清单。分开两份是为了能单独说清"集合缺了"和
    // "设置项缺了"，但报告要的是一份完整名单 —— 拼接放在这里做，
    // 免得散在界面层，哪天加了一类新字段就漏报。
    missing: [...missingCollections, ...missingObjects],
    fromVersion,
    futureVersion: fromVersion > SCHEMA_VERSION
  }
}

/**
 * 校验备份包形状。宽进严出：只要含至少一个可识别集合就接受，
 * 单个字段类型不对由 restoreFromSnapshot 逐个兜底成空数组/空对象。
 * @returns {{ok: boolean, error?: string}}
 */
export function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: '备份文件内容不是有效的对象' }
  }
  const recognized = BACKUP_COLLECTIONS.some(k => Array.isArray(data[k]))
  if (!recognized) {
    return { ok: false, error: '备份文件中未找到任何可识别的数据集合' }
  }
  return { ok: true }
}

/**
 * 应用备份 —— 写入内存并**等待落盘完成**后才返回。
 * 调用方必须 await，否则重启后数据不会回来。
 *
 * 迁移放在校验之前：v1 文件的 camelCase 键要先搬成下划线，
 * 否则 validateBackup 可能认为"一个集合都没有"而误判为损坏文件。
 *
 * @returns {Promise<{ok: boolean, error?: string, stats: Object, migration: Object}>}
 */
export async function applyBackup(store, data) {
  const migration = migrateBackup(data)
  const check = validateBackup(migration.data)
  if (!check.ok) {
    return { ok: false, error: check.error, stats: {}, migration }
  }

  const { stats } = analyzeBackup(migration.data)
  await store.restoreFromSnapshot(migration.data)
  return { ok: true, stats, migration }
}
