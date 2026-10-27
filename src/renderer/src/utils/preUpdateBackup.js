/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 更新前备份与一键回滚（批次六 · 8a）。
 *
 * ## 这一层负责什么
 *
 * 主进程那侧（main/preUpdateBackup.js）只会"把给它的 payload 写成一个文件"和
 * "把某个文件名读回来" —— 数据在**渲染层**手里（store），文件内容也只能由这里拼。
 * 所以这个模块是三件事的唯一落点：
 *
 *   ① 安装前把当前数据备份下来（`makePreUpdateBackup`），并在备份成功之后才
 *      调安装（`installUpdateWithBackup`）；
 *   ② 列出有哪些可以回滚的份（`listPreUpdateBackups`）；
 *   ③ 真的回滚（`rollbackFromPreUpdate`）—— 走的是**和「导入数据」完全同一条**
 *      校验/迁移/落盘链（analyzeBackup / validateBackup / applyBackup），
 *      不另写一份"恢复"逻辑。
 *
 * ③ 复用导入链是刻意的：备份文件就是导出格式，回滚就是导入一份特定文件。
 * 单独写一条恢复路径意味着"什么算一份合格的数据"有两个定义，而它们一定会漂移。
 */
import { ElMessage, ElMessageBox } from 'element-plus'
import { buildBackupPayload, applyBackup } from './backup'
import { buildImportReport, autoBackupFlow } from './backupFlow'
import {
  isElectron,
  preUpdateWriteNative,
  listPreUpdateNative,
  readPreUpdateNative
} from './ebridge'
import { readableIpcError } from './ipcError'
import { installUpdate } from './updaterClient'

/** HTML 里要插值的东西一律先转义（错误信息里可能带着路径，路径里可能有 & 或 <） */
function esc(/** @type {any} */ s) {
  return String(s == null ? '' : s).replace(
    /[&<>"]/g,
    (/** @type {any} */ c) => (/** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }))[c]
  )
}

/**
 * 写一份更新前备份。
 *
 * **先落盘再取数据**：备份的应当是"安装那一刻磁盘上的那一份"。平时编辑是防抖写的，
 * 不补这一步，最后一两秒的改动会留在一个只存在于内存、马上要随进程一起消失的窗口里
 * —— 而回滚恰恰是要回到这个时间点。
 *
 * 落盘失败**不阻止备份**：payload 取自内存里的 store，那比磁盘上的还新；
 * 磁盘写不进去这件事由应用自己的「数据未能保存」提示负责说，这里不重复报，
 * 更不能因此把一份本来可用的备份丢掉。
 *
 * @returns {Promise<{ok:boolean, path?:string, dir?:string, name?:string, error?:string}>}
 */
export async function makePreUpdateBackup(/** @type {any} */ store) {
  try {
    await store.saveNow()
  } catch (e) {
    // saveNow 默认不抛（内部把失败记进 saveError），能走到这里说明出了别的问题。
    // 不能让它冒出去：那会让安装整个中断，而备份本身还是能做的。
    console.warn('[更新前备份] 落盘失败（备份仍会继续）：', e)
  }

  if (!isElectron()) {
    return { ok: false, error: '浏览器模式下没有更新前备份；这也是没有自动更新的那个环境' }
  }

  const payload = buildBackupPayload(store)
  let result
  try {
    result = await preUpdateWriteNative(payload)
  } catch (e) {
    return { ok: false, error: readableIpcError(e) }
  }
  if (!result?.ok) return { ok: false, dir: result?.dir, error: result?.error || '未知原因' }
  return { ok: true, path: result.path, dir: result.dir, name: result.name }
}

/**
 * 备份一次，成功才安装。
 *
 * 顺序不能反，也不能"先装、失败了再补"：`quitAndInstall` 会立刻结束进程，
 * 进程没了就再也没有第二次机会做这份备份。
 *
 * 备份失败时**直接放弃这次安装**并如实说明 —— 界面写着"更新前会自动留一份备份"，
 * 那就不能在没有备份的情况下把程序换掉，否则那句话就是假的。用户仍然可以
 * 「稍后重启」再试一次，或者先手动「导出全部数据」。
 */
export async function installUpdateWithBackup(/** @type {any} */ store) {
  const backup = await makePreUpdateBackup(store)
  if (!backup.ok) {
    return { ok: false, reason: 'backup-failed', error: backup.error || '未知原因', backup }
  }
  const r = await installUpdate()
  return { ...r, backup }
}

/**
 * 有哪些更新前备份可以回滚。
 *
 * 浏览器模式返回 `{ ok:false }` 而不是空列表：列表为空的意思是"还没更新过"，
 * 两者在界面上要说不同的话（见设置页的空态文案）。
 */
export async function listPreUpdateBackups() {
  if (!isElectron()) return { ok: false, items: [], error: '浏览器模式下没有这条通道' }
  try {
    const r = await listPreUpdateNative()
    return r?.ok ? r : { ok: false, items: [], error: r?.error || '未知原因' }
  } catch (e) {
    return { ok: false, items: [], error: readableIpcError(e) }
  }
}

/** 读一份更新前备份的内容（只在回滚流程里用；读的是文件名，不是路径） */
/** @param {any} name */
async function readPreUpdate(name) {
  try {
    const r = await readPreUpdateNative(name)
    return r?.ok ? r : { ok: false, error: r?.error || '未知原因' }
  } catch (e) {
    return { ok: false, error: readableIpcError(e) }
  }
}

/**
 * 回滚到某一份更新前备份。
 *
 * ## 动手之前先把**当前**数据存出去（与 7c「先备份再迁移」同一个道理）
 *
 * 回滚是整库替换，会把"更新之后这些天录的东西"全部换成更新之前的样子。
 * 用户点这一下的时候，心里想的是"新版本把我数据搞坏了"，但真实情况可能是
 * "新版本一切正常，只是我不习惯"。没有这一步，一次误点就是不可逆的。
 * 所以先按自动备份那条路把当前数据写一份出去 —— 失败也不拦着回滚
 * （人家的数据可能真的已经坏了，这时拦着不给救是最糟的），
 * 但**必须让用户知道"这一步没成，回滚后找不回来"**，再问一次。
 */
export async function rollbackFromPreUpdate(/** @type {any} */ store, /** @type {any} */ name) {
  const read = await readPreUpdate(name)
  if (!read.ok) {
    ElMessage.error(`读取更新前备份失败：${read.error}`)
    return { ok: false, error: read.error }
  }

  // 预览：复用导入前那份报告（哪些栏目有、哪些不在、将被整体替换），
  // 一个字两种说法都不必重写 —— 只是把动作名换成"回滚"。
  try {
    await ElMessageBox.confirm(
      buildImportReport(store, read.data, { action: '回滚' }),
      '回滚到更新前',
      {
        type: 'warning',
        dangerouslyUseHTMLString: true,
        customClass: 'import-report-box',
        confirmButtonText: '确定回滚',
        cancelButtonText: '取消'
      }
    )
  } catch (_) {
    return { ok: false, canceled: true }
  }

  const safe = await autoBackupFlow(store)
  if (!safe.ok && !safe.canceled) {
    try {
      await ElMessageBox.confirm(
        `<p>回滚前先把<b>当前</b>数据存一份出去，这一步没成功：</p>` +
        `<p class="import-report-warn">${esc(safe.error || '未知原因')}</p>` +
        '<p>继续回滚会把当前数据<b>整体替换</b>掉，之后找不回来。仍要继续吗？</p>',
        '当前数据还没存出去',
        {
          type: 'warning',
          dangerouslyUseHTMLString: true,
          confirmButtonText: '仍要回滚',
          cancelButtonText: '取消',
          confirmButtonClass: 'el-button--danger'
        }
      )
    } catch (_) {
      return { ok: false, canceled: true }
    }
  }

  const applied = /** @type {any} */ (await applyBackup(store, read.data))
  if (!applied.ok) {
    ElMessage.error(`回滚失败：${applied.error}`)
    return { ok: false, error: applied.error }
  }
  const migratedNote = applied.migration?.steps?.length
    ? `（这份备份是 v${applied.migration.fromVersion} 的，已升级）`
    : ''
  ElMessage.success(`已回滚，共恢复 ${applied.stats.students} 名学生${migratedNote}`)
  return { ok: true, stats: applied.stats, safety: safe.ok ? safe.path : '' }
}
