/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 旧数据检测与恢复（批次六 · 8b）—— 界面这一侧的全部逻辑。
 *
 * ## 什么时候出声
 *
 * 只有一个前提：**库里一条数据都没有**（`hasAnyRows` 说没有），而且数据库本身
 * 是好的（dbReady 且无 dbError）。
 *
 *   · 库里有数据 → 一次扫描都不发。用户在用着，突然弹一个"要不要用这份覆盖"
 *     的框是最糟的打扰，而且答"是"就是不可逆的整库替换。
 *   · 库打不开（dbError）→ 也不出声。那是另一个问题（界面顶上有红条在说），
 *     这时候让用户"恢复一份"只会把两件事搅在一起。
 *
 * ## 恢复用的是哪条路
 *
 * 与「导入数据」**完全同一条**：读取 → analyzeBackup/validateBackup/applyBackup，
 * 确认框里就是那份标准的导入报告（哪些栏目、各多少条、缺了什么、会被整体替换）。
 * 这里不另写任何"恢复"逻辑 —— 备份文件就是导出格式，恢复就是导入一份特定文件。
 *
 * **不做"恢复前先备份当前数据"那一步**（8a 的回滚有这一步，这里刻意没有）：
 * 能走到这一个流程，前提就是库里空的 —— 把一份空数据备份出去，只会覆盖掉
 * 「最新备份.json」里那份可能正要被恢复的东西。自动备份那条路现在也有了
 * 空库守卫（backupFlow.autoBackupFlow），两处是同一个判断。
 *
 * ## 「忽略」记在哪
 *
 * 记在 localStorage 的一个独立键上，不进 settings、不进备份包：
 * 它描述的是"这台机器上的这个文件我不想再被问了"，不是用户的数据。
 * 键里带着文件的大小与修改时间 —— 同一份文件内容变了（比如自动备份又写了一次
 * 新数据进去），会重新问一遍；没变过的就一直安静。
 */
import { ElMessage, ElMessageBox } from 'element-plus'
import { applyBackup, hasAnyRows, labelOf } from './backup'
import { buildImportReport } from './backupFlow'
import { isElectron, scanRecoverableNative, readRecoverableNative } from './ebridge'
import { readableIpcError } from './ipcError'

/** 忽略清单的落点。带 `:data:` 中缀，与 store 的键族保持一致（一眼能看出是本地状态而非配置） */
const DISMISS_KEY = 'edu-workbench:data:recovery-dismissed'
/** 忽略清单最多记多少条 —— 一个会被无限写大的键迟早变成另一类问题 */
const DISMISS_MAX = 50

/** 候选的唯一标识：同一份文件**内容变了**（大小或时间变了）就该重新问一次 */
export function candidateKey(/** @type {any} */ item) {
  return [item?.kind || '', item?.dir || '', item?.name || '', item?.bytes ?? '', Math.round(Number(item?.mtimeMs) || 0)]
    .join('|')
}

/** 读忽略清单（坏了就当空的：这个键只是"别再问了"，读不出来不该影响启动） */
export function readDismissed() {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}')
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch (_) {
    return {}
  }
}

/** 记一条"别再问了"。写不进去不影响这次浏览 —— 大不了下次再问一遍 */
export function dismissCandidate(/** @type {any} */ item) {
  try {
    const next = { ...readDismissed(), [candidateKey(item)]: new Date().toISOString() }
    const entries = Object.entries(next).sort((a, b) => String(b[1]).localeCompare(String(a[1])))
    localStorage.setItem(DISMISS_KEY, JSON.stringify(Object.fromEntries(entries.slice(0, DISMISS_MAX))))
    return true
  } catch (_) {
    return false
  }
}

/** 用户把「忽略」撤回来（设置页/下一次检测要重新看到它） */
export function clearDismissed() {
  try {
    localStorage.removeItem(DISMISS_KEY)
  } catch (_) {
    /* 清不掉就留着，只是多问一次 */
  }
}

/** 一类文件在界面上的名字。只此一份 —— 主进程给的是 kind，不是中文 */
export function kindLabel(/** @type {any} */ kind) {
  if (kind === 'latest') return '最新备份'
  if (kind === 'rotated') return '自动备份（历史）'
  if (kind === 'pre-update') return '更新前备份'
  return '备份文件'
}

/**
 * 一份候选的内容概况 → 一句人话。
 *
 * 主进程刻意不认识任何业务键名（见 recoverScan.summarize），它只报
 * "最多的几栏 + 条数"；中文名在这里用 `labelOf` 翻 —— 备份集合清单只有
 * backup.js 那一份，主进程再抄一份就是第二个定义。
 */
export function summarizeText(/** @type {any} */ item) {
  if (!item?.ok || !item.summary) return ''
  const { rows, top } = item.summary
  if (!rows) return '这一份里没有任何记录'
  const parts = top.map((/** @type {any} */ e) => `${labelOf(e.key)} ${e.n} 条`)
  const rest = rows - top.reduce((/** @type {any} */ s, /** @type {any} */ e) => s + e.n, 0)
  return `共 ${rows} 条记录：${parts.join('、')}${rest > 0 ? ` 等（还有 ${rest} 条在其他栏目）` : ''}`
}

/**
 * 扫一遍可恢复的数据。
 *
 * 三个计数必须分开，它们说的是三件不同的事，混起来界面就会说假话：
 *   · `items`  —— 现在该列出来的（已经去掉"忽略过"的）；
 *   · `hidden` —— 被用户忽略过的条数（要说出来，否则他会以为文件没了）；
 *   · `truncated` —— 因为**超出上限**而根本没读的条数（界面据此说"还有 N 份更旧的"）。
 *
 * `truncated` 不能用 `total - items.length` 去算：那样"用户点了忽略"会被
 * 说成"更旧的被自动清理了" —— 一句会让人白等文件的假话（探针抓到的）。
 *
 * @returns {Promise<{ok:boolean, reason?:string, items:Array<any>, total:number,
 *                    listed:number, hidden:number, truncated:number, dirs:string[], error?:string}>}
 *   reason: 'browser' 非 Electron / 'not-ready' 数据库没就绪 / 'has-data' 库里有数据
 */
export async function scanForRecovery(/** @type {any} */ store) {
  const empty = { ok: false, items: [], total: 0, listed: 0, hidden: 0, truncated: 0, dirs: [] }
  if (!isElectron()) return { ...empty, reason: 'browser' }
  if (!store?.dbReady || store?.dbError) return { ...empty, reason: 'not-ready' }
  // 有数据就整个不扫：这一步放在 IPC 之前，连"这台机器上有哪些备份文件"
  // 都不去读 —— 用户在用着的时候，这个功能应当完全不存在。
  if (hasAnyRows(store.getSnapshot())) return { ...empty, reason: 'has-data' }

  let r
  try {
    r = await scanRecoverableNative()
  } catch (e) {
    return { ...empty, ok: false, error: readableIpcError(e) }
  }
  if (!r?.ok) return { ...empty, error: r?.error || '检测失败' }

  const listed = (r.items || []).length
  const dismissed = readDismissed()
  const items = (r.items || []).filter((/** @type {any} */ it) => !dismissed[candidateKey(it)])
  const total = Number(r.total) || listed
  return {
    ok: true,
    items,
    total,
    listed,
    hidden: listed - items.length,
    truncated: Math.max(0, total - listed),
    dirs: r.dirs || []
  }
}

/**
 * 恢复某一份。
 *
 * 读的是**现在磁盘上的那一份**（按 token 重新读），不是扫描时那份快照 ——
 * 从扫描到用户点这一下之间，自动备份完全可能又写了一份新的进去。
 * 于是确认框里显示的、以及真正导入的，都是此刻的内容，不会出现
 * "报告说的是 12 名学生、导进来的却是 300 名"这种事。
 */
export async function restoreFromRecovery(/** @type {any} */ store, /** @type {any} */ item) {
  let read
  try {
    read = await readRecoverableNative(item?.token)
  } catch (e) {
    return { ok: false, error: readableIpcError(e) }
  }
  if (!read?.ok) {
    const error = read?.error || '未知原因'
    ElMessage.error(`读取「${item?.name || '这份备份'}」失败：${error}`)
    return { ok: false, error }
  }

  try {
    await ElMessageBox.confirm(
      buildImportReport(store, read.data, { action: '恢复' }),
      '恢复这些数据',
      {
        type: 'warning',
        dangerouslyUseHTMLString: true,
        customClass: 'import-report-box',
        confirmButtonText: '确定恢复',
        cancelButtonText: '取消'
      }
    )
  } catch (_) {
    return { ok: false, canceled: true }
  }

  const applied = /** @type {any} */ (await applyBackup(store, read.data))
  if (!applied.ok) {
    ElMessage.error(`恢复失败：${applied.error}`)
    return { ok: false, error: applied.error }
  }
  const migratedNote = applied.migration?.steps?.length
    ? `（这份备份是 v${applied.migration.fromVersion} 的，已升级）`
    : ''
  ElMessage.success(`已恢复 ${applied.stats.students} 名学生${migratedNote}`)
  return { ok: true, stats: applied.stats }
}
