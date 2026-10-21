/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { defineStore } from 'pinia'
import { computed } from 'vue'
import { pruneLogs } from '../utils/operationLog'
import { undoImportMerge } from '../utils/studentImport'
import { removeUnusedCustomFields } from '../utils/studentCustomFields'
import { createPersistence } from './persistence/store'
import { createRecordSlices } from './slices/records'
import { createStudentSlice } from './slices/students'
import { createSystemSlice } from './slices/system'
import { createSnapshot } from './snapshot'
import { createLifecycle } from './lifecycle'

let persistenceRef = null

/**
 * 全局应用状态
 * 参考辅导员平台 DB 容器 + 矿山智工 appStore
 */
export const useAppStore = defineStore('app', () => {
  const {
    students, attendance, dorm, leave, pcontact, stay, discipline,
    warnhelp, courses, scores, zongce, timetable, finance, honor, comp, compAwards, compWorks,
    party, org, focus, psych, meeting, safety, tasks, talks, node,
    graduate, alumni, policy, feedSources, feedItems, workSummaries
  } = createRecordSlices()

  const {
    settings, custom, seatPlan, logs, conversations, drafts,
    profileRequest, profileSection, globalProfileId, classFocus,
    dbReady, dbError, saveError, storageDegraded, migrationResult, loading, dataRevision
  } = createSystemSlice()

  const migrationError = computed(() =>
    migrationResult.value && migrationResult.value.ok === false ? migrationResult.value.error || '' : ''
  )

  const SNAPSHOT_REFS = {
    students, attendance, dorm, leave, pcontact, stay, discipline, warnhelp,
    courses, scores, zongce, timetable, finance, honor, comp,
    comp_awards: compAwards, comp_works: compWorks,
    party, org, focus, psych, meeting, safety, tasks, talks, node,
    graduate, alumni, policy, feedSources, feedItems,
    settings, custom, seatPlan, logs, conversations, drafts, workSummaries
  }

  let lifecycle = null
  const { getSnapshot, restoreFromSnapshot } = createSnapshot({
    refs: SNAPSHOT_REFS,
    flushNow: (...args) => lifecycle.flushNow(...args),
    markRestored: (parts) => lifecycle.markRestored(parts)
  })

  const persistence = createPersistence({
    getSnapshot,
    setStorageDegraded: (v) => { storageDegraded.value = v }
  })
  persistenceRef = persistence

  lifecycle = createLifecycle({
    refs: SNAPSHOT_REFS,
    persistence,
    getSnapshot,
    state: { dbReady, dbError, saveError, migrationResult, loading, dataRevision }
  })
  const { markDirty, flushNow, initStore, saveNow, destroyStorage, retryMigration, canonicalPart } = lifecycle

  const studentSlice = createStudentSlice({ students, alumni, markDirty })
  const { studentNames, classList } = studentSlice

  const DATA_REFS = SNAPSHOT_REFS

  /**
   * 撤销一次删除（B9）：把日志里存着的那条记录原样放回去。
   *
   * 之前删就是真删：`confirmDelete` 从数组里 splice 掉就没了，日志里只留
   * 一句"删了张伟的处分"—— 没有任何地方能把它拿回来。误删一条录了一学期的
   * 记录，只能靠备份，而备份是"最近一次"，中间的手动改动跟着一起回退。
   *
   * 现在删除时会把记录快照随日志一起存下来（见 useCrud 的 undoDelete），
   * 这里负责放回去：**优先插回原来的位置**（列表顺序对用户是有意义的），
   * 位置越界（中间又删了别的）就追加到末尾。
   *
   * 恢复本身也记一条日志，动作词是「恢复」—— 不然"删了又撤销"在日志里
   * 看不出发生过什么。
   *
   * @param {string} logId 那条删除日志的 id
   * @returns {{ok:boolean, reason?:string}}
   */
  function restoreDeleted(logId) {
    const log = logs.value.find(l => l && l.id === logId)
    const u = log && log.undoDelete
    if (!u || !u.collection || !u.record) {
      return { ok: false, reason: '这条日志里没有可恢复的记录' }
    }
    const target = DATA_REFS[canonicalPart(u.collection)]
    if (!target || !Array.isArray(target.value)) {
      return { ok: false, reason: `找不到数据集合 ${u.collection}，无法恢复` }
    }
    // 同 id 已在列表里 → 多半已经恢复过一次，别放两份进去
    if (u.record.id && target.value.some(r => r && r.id === u.record.id)) {
      return { ok: false, reason: '这条记录已经在列表里了' }
    }
    const at = Number.isInteger(u.index)
      ? Math.min(Math.max(u.index, 0), target.value.length)
      : target.value.length
    target.value.splice(at, 0, u.record)
    markDirty(canonicalPart(u.collection))
    // 在这条删除日志上盖个戳：日志页据此把「撤销删除」换成「已撤销」。
    // 不盖的话按钮会一直在，再点一次只会得到一句"这条记录已经在列表里了" ——
    // 明明成功了却看起来像没成功。
    log.restoredAt = new Date().toISOString()
    markDirty('logs')
    addLog({
      module: log.module,
      action: '恢复',
      target: log.target,
      detail: `恢复 ${log.module || ''} · ${log.target || ''}`.trim(),
      source: 'manual'
    })
    return { ok: true }
  }

  /**
   * 撤销一次导入（D2）：把这次导入新增的删掉、被覆盖的还原成导入前的样子。
   *
   * 与 `restoreDeleted` 是两件事：那条是"放回一条被删的记录"，这条是"整体回退
   * 一次批量写入"。导错文件（表头串了列、选错学期的名单）以前无路可退 ——
   * 备份是"最近一次"，中间的手动改动会跟着一起退。现在导入时把台账
   * （`undoImport`，见 studentImport.js）随日志一起存下来，这里照它回退。
   *
   * 真正的回退逻辑在 `undoImportMerge`（纯函数、有单测）；这里只负责
   * 找到日志、拿到集合、落盘、记一笔「恢复」。导入页上那个"撤销这次导入"
   * 的按钮走的是**同一个** `undoImportMerge`，不是一个入口一套逻辑。
   *
   * @param {string} logId 那次「导入」日志的 id
   * @returns {{ok:boolean, reason?:string, removed?:number, restored?:number, customFieldsRemoved?:number, customFieldsKept?:number, collections?:string[]}}
   */
  function restoreImport(logId) {
    const log = logs.value.find(l => l && l.id === logId)
    const u = log && log.undoImport
    // 「批量修改」留的也是这个形状的台账（见 utils/batchUpdate.js），只是
    // 没有新增、只还原被覆盖的字段。文案要跟着它对上，别把一次批量改动
    // 说成"导入" —— 用户没导入过任何东西。
    const isBatch = !!(u && (u.kind === 'batch' || u.kind === 'multi'))
    const jobs = u && u.journals && typeof u.journals === 'object'
      ? Object.entries(u.journals).map(([collection, journal]) => ({ collection, journal }))
      : (u?.collection ? [{ collection: u.collection, journal: u.journal }] : [])
    if (!jobs.length) {
      return { ok: false, reason: '这条日志里没有可回退的导入台账' }
    }
    // 先确认所有集合都在，再开始回退。多集合操作不能出现“前两个退完了、
    // 第三个才发现集合不存在”的半截状态。
    const prepared = []
    for (const job of jobs) {
      const part = canonicalPart(job.collection)
      const target = DATA_REFS[part]
      if (!target || !Array.isArray(target.value)) {
        return { ok: false, reason: `找不到数据集合 ${job.collection}，无法回退` }
      }
      prepared.push({ ...job, part, target })
    }

    let removed = 0
    let restored = 0
    let missing = 0
    const collections = []
    for (const job of prepared) {
      const r = undoImportMerge(job.target.value, job.journal)
      removed += r.removed
      restored += r.restored
      missing += r.missing
      if (r.removed || r.restored) {
        collections.push(job.collection)
        markDirty(job.part)
      }
    }
    if (!removed && !restored) {
      return {
        ok: false,
        reason: missing
          ? (isBatch ? '这批记录已经不在了（可能已被删除或改动过）' : '这次导入的记录已经不在了（可能已被删除或改动过）')
          : '没有可回退的内容'
      }
    }
    let customFieldsRemoved = 0
    let customFieldsKept = 0
    const studentJob = jobs.find(j => j.collection === 'students')
    if (studentJob && Array.isArray(studentJob.journal?.customFieldsCreated)) {
      const fields = removeUnusedCustomFields(settings.value, students.value, studentJob.journal.customFieldsCreated)
      customFieldsRemoved = fields.removed.length
      customFieldsKept = fields.kept.length
      if (customFieldsRemoved) {
        settings.value = fields.settings
        markDirty('settings')
      }
    }
    // 同 restoreDeleted：盖戳 → 日志页把按钮换成「已撤销」，不然再点一次只会
    // 得到一句"已经不在了"，明明成功了却看起来像没成功。
    log.restoredAt = new Date().toISOString()
    markDirty('logs')
    addLog({
      module: log.module,
      action: '恢复',
      detail: u.kind === 'multi'
        ? `撤销${u.label || '跨集合操作'}：删掉新增 ${removed} 条、还原 ${restored} 条` +
          (missing ? `，另有 ${missing} 条已找不到` : '')
        : isBatch
          ? `撤销批量修改：${restored} 条已还原成改前的样子` +
            (missing ? `，另有 ${missing} 条已找不到` : '')
          : `撤销导入：删掉新增 ${removed} 条、还原 ${restored} 条` +
            (missing ? `，另有 ${missing} 条已找不到` : ''),
      source: 'manual'
    })
    return {
      ok: true,
      removed,
      restored,
      customFieldsRemoved,
      customFieldsKept,
      collections
    }
  }

  /**
   * 添加操作日志。
   *
   * 批次四 · 4A 起：`actor` 缺省时补上当前用户（设置页那个姓名），并按
   * 保留天数裁一边。裁剪放在**写入这一处**，是因为它是唯一保证会经过的地方 ——
   * 分散到"读的时候裁一次、导出的时候再裁一次"，迟早有一条路忘了裁。
   */
  function addLog(entry, options = {}) {
    const log = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      actor: settings.value?.userName || settings.value?.counselor || '本机用户',
      ...entry
    }
    logs.value.unshift(log)
    logs.value = pruneLogs(logs.value, {
      retentionDays: settings.value?.logsRetentionDays
    })
    if (!options.silent) {
      markDirty('logs')
    }
    // 返回这条日志：调用方拿到 id 才能把"撤销这次导入"这类台账再挂回来
    return log
  }

  return {
    // 数据
    students, attendance, dorm, leave, pcontact, stay, discipline,
    warnhelp, courses, scores, zongce, timetable, finance, honor, comp, compAwards, compWorks,
    party, org, focus, psych, meeting, safety,
    tasks, talks, node,
    graduate, alumni, policy, feedSources, feedItems,
    settings, custom, seatPlan, logs, conversations, drafts, workSummaries,
    // 别名
    comp_awards: compAwards,
    comp_works: compWorks,
    // 状态
    dbReady, dbError, saveError, storageDegraded, migrationError, migrationResult, loading,
    dataRevision,
    profileRequest,
    profileSection,
    globalProfileId,
    classFocus,
    // 派生
    classList,
    studentNames,
    // 方法
    markDirty, flushNow, saveNow, initStore, retryMigration,
    getSnapshot, restoreFromSnapshot, addLog, restoreDeleted, restoreImport, destroyStorage,

    studentLabel: studentSlice.studentLabel,
    studentByName: studentSlice.studentByName,
    classOf: studentSlice.classOf,
    genderOf: studentSlice.genderOf,
    /**
     * 跨页面打开学生档案：其他模块点击学生姓名时调用，
     * 学生档案页 watch 到 profileRequest 后自动打开对应档案抽屉。
     */
    requestProfile(studentId) {
      profileRequest.value = { id: studentId, at: Date.now() }
    },
    /**
     * 跨页请求「看这个班的学生」（首页「我的班级」卡片）。
     *
     * 发完信号自己 push('/students') 是调用方的事 —— store 不认识路由。
     * `at` 不是给消费方用的，是让**同一个班连点两次**也能触发 watch
     * （对象换了引用），否则第二次点等于没反应。
     */
    requestClassFocus(className) {
      classFocus.value = className ? { className, at: Date.now() } : null
    },
    /**
     * 全局档案请求：由 App.vue 顶层 watch 消费并打开全局全息档案抽屉。
     * 比 requestProfile 更稳——不依赖目标页组件是否已挂载/缓存的时序。
     *
     * @param {string} studentId
     * @param {string} [section] 打开后直接定位到哪个栏目（批次一 1C）。
     *   走的是既有的 `profileSection` 通路（"动态行点进去跳到那个页签"用的就是它），
     *   这里不另立一个字段 —— 抽屉里两套"跳到某页签"的机制必然有一套先过时。
     *   抽屉**已经开着**时同样有效：抽屉那边 watch 了 profileSection 本身，见其注释。
     */
    openGlobalProfile(studentId, section) {
      if (section) profileSection.value = section
      globalProfileId.value = studentId
    },

    graduateStudents: studentSlice.graduateStudents
  }
})

/**
 * 测试钩子：影子库是 persistence 闭包里的状态，用例之间需要重置。
 * 生产代码不调用。
 */
export function _testResetPersistenceState() {
  if (persistenceRef) persistenceRef.resetState()
}
