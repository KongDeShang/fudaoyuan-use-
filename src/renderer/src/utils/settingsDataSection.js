/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 参与 npm run typecheck（见 tsconfig.json 的说明）

import { ref, computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getStorageInfo, openPath, chooseBackupDirNative } from './ebridge'
import { formatBytes } from './formatBytes'
import { autoBackupFlow, exportMigrationBackupFlow } from './backupFlow'
import { listPreUpdateBackups, rollbackFromPreUpdate } from './preUpdateBackup'
import { backupStateOf } from './backup'
import { migrationBackupInfo, peekMigrationBackupInfo, clearMigrationBackup } from './migrationBackup'
import { readableIpcError } from './ipcError'
import { relativeTime } from './dates'

/**
 * 设置页「数据与存储」区（数据目录明细 / 自动备份 / 迁移前留底 / 更新前备份）。
 *
 * 2026-10-29 B-1：整块从 Settings.vue 搬出 —— 纯搬移，不改任何行为；
 * Settings.vue 只留外壳与 tab 路由，各栏 ctx 由这里的工厂函数一次成型。
 *
 * @param {{ store:any, isElectronMode:boolean, logSettingsChange:Function }} deps
 */
export function createSettingsDataSection({ store, isElectronMode, logSettingsChange }) {
// ===== 数据与存储（批次五 · 7b）=====
const storageInfo = ref(/** @type {any} */ (null))
const storageBusy = ref(false)
const storageError = ref('')
const storageLastResult = ref(/** @type {any} */ (null))
/** userData 绝对路径。即使明细统计失败也要显示得出路径 —— 它是这张卡最要紧的一行。 */
const userDataPath = ref('')

const storagePathText = computed(() => storageInfo.value?.userDataDir || userDataPath.value || '')

/**
 * 目录名 → 人话。**认不出来就原样显示目录名**，不猜 ——
 * 这些名字来自 Electron 自己的约定与本应用的落点，谁也不能保证下次升级不多出一个。
 * 编一个像模像样的中文名比显示原名更糟：用户到时候按这个名字去资源管理器里找，找不到。
 */
const STORAGE_LABELS = /** @type {Record<string, string>} */ ({
  IndexedDB: '业务数据',
  'Local Storage': '浏览器本地存储',
  'Session Storage': '会话存储',
  models: '本地模型文件',
  backups: '自动备份',
  diagnostics: '运行报告',
  logs: '操作记录',
  'Crashpad': '崩溃收集',
  'blob_storage': '临时文件'
})
/** @param {string} name */
function storageLabel(name) {
  return STORAGE_LABELS[name] || name
}

async function loadStorageInfo() {
  if (!isElectronMode) return { ok: false, error: '非 Electron 环境' }
  storageBusy.value = true
  storageError.value = ''
  try {
    const r = await getStorageInfo()
    if (r && r.ok) {
      storageInfo.value = r
      storageLastResult.value = { ...r, finishedAt: Date.now() }
      return r
    } else {
      // 失败时**清掉旧明细**：留着上一轮的体积数字，等于把过期数据当现在的显示
      storageInfo.value = null
      if (r && r.userDataDir) userDataPath.value = r.userDataDir
      storageError.value = (r && r.error) || '读取数据目录失败'
      storageLastResult.value = { ok: false, error: storageError.value, finishedAt: Date.now() }
      return { ok: false, error: storageError.value }
    }
  } catch (e) {
    storageInfo.value = null
    storageError.value = `读取数据目录失败：${(e && e.message) || e}`
    storageLastResult.value = { ok: false, error: storageError.value, finishedAt: Date.now() }
    return { ok: false, error: storageError.value }
  } finally {
    storageBusy.value = false
  }
}

/** 打开数据目录。主进程的 shell.openPath 失败时返回错误字符串（成功返回空串），要如实报出来。 */
async function openDataDir() {
  const dir = storagePathText.value
  if (!dir) return
  try {
    const err = await openPath(dir)
    if (err) ElMessage.error(`打开文件夹失败：${readableIpcError(err)}`)
  } catch (e) {
    ElMessage.error(`打开文件夹失败：${readableIpcError(e)}`)
  }
}

// ===== 自动备份（F1 目录 / F2 固定入口 / F5 失败可见）=====
const backupBusy = ref(false)
const defaultBackupDir = ref('')

const hasCustomBackupDir = computed(() => !!store.settings?.backupDir)
/** 展示用路径：用户选过就显示它，否则显示真实的默认目录（而不是一句"默认"） */
const backupDirDisplay = computed(() =>
  store.settings?.backupDir || defaultBackupDir.value || '应用数据目录下的 backups 文件夹'
)

/**
 * 备份状态一行 —— F5 的落点。
 *
 * 判定与首页卡片（useDashboard.backupStatus）保持一致：只有**失败晚于最后一次成功**
 * 才算"现在没有可用的新备份"。用户手动导出成功不算数，那只说明他存出去了一个文件，
 * 不代表自动备份写进得去那个目录。
 */
const backupState = computed(() => {
  // G-1：锁定态下敏感集合为空，自动备份会被跳过；这一行必须说清原因，
  // 否则用户看到"上次备份：很久以前"会以为备份坏了。
  if (store.cryptoLocked) {
    return { tone: 'warn', text: '锁定态：自动备份已暂停（解锁后恢复）' }
  }

  const s = backupStateOf(store.settings)

  if (s.failing) {
    const base = s.everSucceeded ? `上次成功：${relativeTime(s.lastBackupAt)}` : '从未成功备份过'
    return { tone: 'fail', text: `上次自动备份：失败 ❌ ${s.error || '未知原因'}（${base}）` }
  }
  if (!s.everSucceeded) {
    // 指向的按钮得是**卡面上真看得见**的那一个：批次六把原先那排平铺的按钮收进
    // 「详情与更多操作」之后，这句话还在说"点上面的「立即备份一次」"—— 那个按钮
    // 已经折起来了，人照着点只会找不到（截图复查抓到的）。
    return { tone: 'idle', text: '上次自动备份：还没备份过 —— 距上次成功超过 1 天会自动备份；想现在留一份，点上面的「完整备份（含全部数据）」' }
  }
  return { tone: 'ok', text: `上次自动备份：${relativeTime(s.lastBackupAt)} ✅` }
})

async function chooseBackupDir() {
  const before = store.settings
  const r = await chooseBackupDirNative()
  if (r?.canceled) return
  if (!r?.ok) {
    ElMessage.error(`无法使用该目录：${r?.error || '未知原因'}`)
    return
  }
  store.settings = { ...store.settings, backupDir: r.dir }
  store.markDirty('settings')
  logSettingsChange(before, store.settings, '修改备份目录')
  ElMessage.success(`备份目录已改为：${r.dir}`)
}

/**
 * 恢复默认备份目录。
 *
 * 补二次确认（批次九）：它就在「选择目录」旁边，误点一下备份位置就换了，
 * 而用户看不出发生了什么（提示只有一行 toast）。
 * 说明里必须写清**已有的备份文件不会动** —— 不写的话，看到"恢复默认"
 * 很容易理解成"清掉现在这个目录里的东西"。
 */
async function resetBackupDir() {
  try {
    await ElMessageBox.confirm(
      '备份目录会回到默认位置。已经备份好的文件仍留在原来的文件夹里，不会被删除；' +
      '以后新的自动备份会写到默认位置。',
      '恢复默认备份目录',
      { type: 'warning', confirmButtonText: '恢复默认', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 取消：什么都不做
  }
  const before = store.settings
  const next = { ...store.settings }
  delete next.backupDir
  store.settings = next
  store.markDirty('settings')
  logSettingsChange(before, next, '恢复默认备份目录')
  ElMessage.success('已恢复为默认备份目录')
}

/**
 * 立刻备份一次。
 * 存在的理由就是 F5：失败了要能**马上重试**，而不用等下一次启动；
 * 换完目录也该有个当场验证"这个盘真的写得进去"的手段。
 */
async function runBackupNow() {
  backupBusy.value = true
  try {
    const r = await autoBackupFlow(store)
    if (r?.ok) {
      ElMessage.success(`已备份到：${r.path}`)
      return
    }
    if (r?.canceled) return
    ElMessage.error(`备份失败：${r?.error || '未知原因'}`)
  } catch (e) {
    ElMessage.error(`备份失败：${e?.message || e}`)
  } finally {
    backupBusy.value = false
  }
}

// ===== 迁移前留底（M3：从独立卡缩进「数据与存储」）=====
//
// 迁移失败的重试 / 当前数据导出已经在 App.vue 的全局提示条里常驻；设置页只保留
// “升级前自动留底”这一份旧数据的导出和清理，而且只在本机确实有留底或留底异常时显示。
const migrationBackupBusy = ref(false)
const migrationBackup = ref(peekMigrationBackupInfo())

const showMigrationBackupRow = computed(() => (
  !!migrationBackup.value && migrationBackup.value.reason !== 'none'
))

const migrationBackupText = computed(() => {
  const b = migrationBackup.value
  if (!b) return ''
  if (b.ok) {
    return `升级前自动留底：${relativeTime(b.at)} · ${formatBytes(b.bytes)} · ${b.rows} 条记录`
  }
  if (b.reason === 'corrupt') return `升级前留底读不出来：${b.error || '内容损坏'}`
  if (b.reason === 'unavailable') return `读不到升级前留底：${b.error || '本机存储不可用'}`
  return ''
})

async function loadMigrationBackup() {
  migrationBackup.value = await migrationBackupInfo()
}

async function exportMigrationBackup() {
  migrationBackupBusy.value = true
  try {
    await exportMigrationBackupFlow()
  } finally {
    migrationBackupBusy.value = false
  }
}

/** 清除留底。不可撤销，所以要问一次，并且说清"清了就没了"。 */
async function clearMigrationBackupAsk() {
  try {
    await ElMessageBox.confirm(
      '清掉之后，这次升级之前的原样数据在本机就再也找不到了。'
      + '如果只是想省点空间，建议先「导出」存成文件再清。确定清除吗？',
      '清除升级前的自动备份',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  migrationBackupBusy.value = true
  try {
    if (await clearMigrationBackup()) {
      await loadMigrationBackup()
      ElMessage.success('已清除迁移前的留底')
    } else {
      // 清不掉也要如实说 —— 否则用户以为清了，下次打开设置页它又在那儿
      ElMessage.error('清除失败：本机存储用不了（可能是隐私模式或磁盘只读）')
    }
  } finally {
    migrationBackupBusy.value = false
  }
}

// ===== 更新前备份与回滚（批次六 · 8a）=====
//
// 「更新前自动留一份 + 出问题能回到更新之前」。列表本身只有文件名、版本、日期、
// 体积（主进程 stat 就有，不用读文件）；**里面到底有多少学生、多少条记录**
// 要到点「回滚到这份」时才读出来 —— 那一刻的确认框里会列出全部栏目与条数
// （复用导入前那份报告），那一屏才是真正让人看清楚"这一份是什么"的地方。
const preUpdate = ref(/** @type {any} */ (null))        // null = 还没问过；{ ok, dir, items, keepMax, ... }
const preUpdateBusy = ref(false)
const preUpdateError = ref('')
const rollingBack = ref('')        // 正在回滚的那一份文件名（按钮转圈用）
// 批次六：列表默认收起。卡面留一行"有 N 份更新前备份 ▸"，因为它才是
// "更新出问题后能不能回到从前"这件事在页面上的唯一提示 ——
// 折进详情里就等于告诉用户"这台机器上没有后路"。
const preUpdateOpen = ref(false)

const preUpdateLabel = computed(() => {
  // 还不知道有几份时用中性说法，别先说"还没有"再改成"有 3 份"
  // —— 那一下闪烁读起来像"刚才那份备份丢了"。
  if (preUpdateBusy.value && !preUpdate.value) return '更新前备份：读取中…'
  const n = preUpdate.value?.items?.length || 0
  if (!n) return '更新前备份：还没有'
  return `更新前备份：有 ${n} 份 ${preUpdateOpen.value ? '▴' : '▾'}`
})

function togglePreUpdate() {
  preUpdateOpen.value = !preUpdateOpen.value
}

async function loadPreUpdateBackups() {
  if (!isElectronMode) return
  preUpdateBusy.value = true
  preUpdateError.value = ''
  try {
    const r = await listPreUpdateBackups()
    if (r.ok) {
      preUpdate.value = r
    } else {
      // 失败时清掉旧列表：留着上一轮的几份，用户会以为它们还在、可以回滚
      preUpdate.value = null
      preUpdateError.value = r.error || '读取更新前备份失败'
    }
  } finally {
    preUpdateBusy.value = false
  }
}

/** 20261005 → 2026-10-05。解不出来就原样显示，不猜一个日期出来。
 * @param {any} date
 */
function preUpdateDateText(date) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(date || ''))
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(date || '')
}

/** 文件名里那个版本是**被替换掉的那一版**，所以读作"v1.2.0 更新之前"
 * @param {any} version
 */
function preUpdateVersionText(version) {
  const v = String(version || '')
  return !v || v === 'unknown' ? '版本未知' : `v${v} 更新之前`
}

/** @param {any} item */
async function rollbackTo(item) {
  rollingBack.value = item.name
  try {
    const r = await rollbackFromPreUpdate(store, item.name)
    // 取消不算失败，不必提示；成功的话回到更新前那份数据了，列表也要刷一次
    // —— 回滚会整体换掉 settings，而列表里的可见性并不依赖它，真正要刷的是
    // "回滚之后数据变了"这件事在页面上的其它数字（学生数等由 store 驱动，自动跟）。
    if (r.ok) loadPreUpdateBackups()
  } finally {
    rollingBack.value = ''
  }
}

  return {
    storageInfo, storageBusy, storageError, storageLastResult, userDataPath, storagePathText, storageLabel, loadStorageInfo, openDataDir,
    backupBusy, defaultBackupDir, hasCustomBackupDir, backupDirDisplay, backupState, chooseBackupDir, resetBackupDir, runBackupNow,
    migrationBackupBusy, migrationBackup, showMigrationBackupRow, migrationBackupText, loadMigrationBackup, exportMigrationBackup, clearMigrationBackupAsk,
    preUpdate, preUpdateBusy, preUpdateError, rollingBack, preUpdateOpen, preUpdateLabel, togglePreUpdate, loadPreUpdateBackups, preUpdateDateText, preUpdateVersionText, rollbackTo
  }
}
