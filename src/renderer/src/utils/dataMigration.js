/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 启动时的**数据结构迁移**（批次五 · 7c）。
 *
 * 解决的问题：用户装了新版本，而库里躺着旧结构的数据 —— 旧字段名、旧键位置、
 * 少一个集合。以前这件事没有任何机制兜着，只能靠代码里到处写 `data.x || []`
 * 硬扛；一旦某个版本真改了形状，用户看到的就是"我的数据怎么少了一半"。
 *
 * ## 与 backup.js 的关系（**很重要，别另起一套**）
 *
 * 版本号与升级函数**没有第二份**：本文件直接用 `backup.js` 的 `SCHEMA_VERSION`
 * 与 `SCHEMA_MIGRATIONS`。同一件事（"这份数据是什么形状"）有两套版本号，
 * 结果必然是"导出时说 v2、启动时说 v3"。
 *
 * 但**版本号存放的位置**与备份文件不同，这不是疏忽：
 *   · 备份文件放在**根上**（`{ version, schemaVersion, students, … }`）——
 *     它是整份文件，一读一写。
 *   · 库里的数据放在 **`settings.schemaVersion`** —— 因为 appStore 的落盘是
 *     **按字段合并**的（`saveToStorage(parts)` 只把列出的字段并进既有 blob，
 *     其它根级键它永远不会写）。版本号若放在库的根上，**根本落不了盘**，
 *     于是每次启动都以为"还没迁移过"，迁移会反复跑。
 *     放进 settings 就跟着 settings 这一个字段一起写下去，天然可靠。
 *
 * ## 三条契约
 *
 * ① **不改动传进来的对象**。迁移在副本上做，全部分支成功才返回新数据；
 *    失败时调用方手里那份原数据一个字节都没动 —— "回滚"因此是结构上成立的，
 *    不是靠事后再改回来。
 * ② **每个 `up` 必须幂等**。版本号缺失按 v1 处理（与 backup.js 同口径），
 *    而"缺失"包含"这份库是引入本机制之前写的、其实已经是新形状"这种情况 ——
 *    那时迁移会被多跑一次，幂等是它不出事的唯一保证。
 *    现有 `SCHEMA_MIGRATIONS[1]` 就是幂等的样板：键名搬过一次之后再跑，
 *    判断条件已经不成立，直接原样返回。
 * ③ **先备份再迁移**。`backup` 钩子抛错就**不迁移** —— 宁可不迁，也不在
 *    没有退路的情况下动用户的数据。
 */
import { SCHEMA_VERSION, SCHEMA_MIGRATIONS } from './backup'

/** 库里的版本号存在这个字段上（见文件头对存放位置的说明） */
export const DATA_VERSION_FIELD = 'schemaVersion'

/**
 * 读出库里的数据版本。
 *
 * 缺失 → 1：与 backup.js 的 `migrateBackup` 同一口径。**不要**改成
 * "缺失就当最新" —— 那等于宣布"旧库永远不用迁移"，而旧库正是这里要救的东西。
 */
export function dataVersionOf(/** @type {any} */ data) {
  const v = Number(data && data.settings && data.settings[DATA_VERSION_FIELD])
  return Number.isFinite(v) && v >= 1 ? Math.floor(v) : 1
}

/**
 * 算出要跑哪几步：从 from 一路排到 to，只取登记过的升级函数。
 *
 * 中间缺函数就停下（不跳过）—— 跳过等于把数据从 v1 直接当 v4 用，
 * 而缺函数这件事只可能是"改了 SCHEMA_VERSION 却忘了补升级函数"，
 * 那是个必须当场暴露的开发错误，不是能糊过去的运行时状态。
 */
/** @param {number} from @param {any} [migrations] */
export function planMigration(from, to = SCHEMA_VERSION, migrations = SCHEMA_MIGRATIONS) {
  const steps = []
  for (let v = from; v < to; v++) {
    const up = migrations[v]
    if (!up) break
    steps.push({ from: v, to: v + 1, up })
  }
  return steps
}

/** 给数据盖上版本号（返回新对象，不动传进来的那份） */
export function withDataVersion(/** @type {any} */ data, /** @type {number} */ version) {
  return { ...data, settings: { ...(data.settings || {}), [DATA_VERSION_FIELD]: version } }
}

/**
 * 迁移一份**刚从持久化层读出来**的数据。
 *
 * @param {{settings?:Record<string, any>}|null} data  库里的原始数据（null = 全新安装，无数据）。
 *   这一层只碰 settings 里的版本号字段，其余原样搬运，所以形状只声明到 settings。
 * @param {object}   [opts]
 * @param {Function|null} [opts.backup]  迁移前的备份钩子：`async ({data,from,to,steps}) => void`，
 *                                  抛错即中止迁移。只有在**真要跑迁移步骤**时才调用。
 * @param {any} [opts.migrations] 升级函数表（默认就是 backup.js 那份）。
 *   类型给 `any` 是**故意的**：表里有哪些键由 backup.js 那份对象字面量决定，
 *   而它被推成 `{1:fn, 2:fn}` 这种精确形状 —— 写成 `Record<number, Function>`
 *   反而因为「少 1、少 2」不匹配。这里只是**透传**，不该重复声明那张表。
 * @param {number}   [opts.to]      目标版本（默认 SCHEMA_VERSION，测试里会传小数字）
 * @returns {Promise<{
 *   ok: boolean, kind: 'none'|'stamped'|'migrated'|'ahead'|'backup-failed'|'failed'|'unreadable',
 *   data: object|null,   // ok 时为可用的数据；失败时为 null（调用方继续用自己手里那份）
 *   from: number, to: number, steps: string[], changed: boolean, error: string,
 *   failedAt?: number  // kind='failed' 时卡在哪个版本上（「升级到 v<failedAt> 时失败」）
 * }>}
 *
 * `data: null` 配合 `ok:false` 的含义是"**用你原来那份**"，
 * 而不是"数据没了" —— 契约①保证了原来那份完好无损。
 */
export async function migrateLoadedData(data, { backup = null, migrations = SCHEMA_MIGRATIONS, to = SCHEMA_VERSION } = {}) {
  const base = { from: 0, to, steps: [], changed: false, error: '', data: null }

  if (data == null) {
    // 全新安装：没有数据，也就没有"旧结构"可言。不打版本号 ——
    // 第一条数据落盘时是当前版本写的，用不着迁。
    return { ...base, ok: true, kind: 'none', from: to }
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    return { ...base, ok: false, kind: 'unreadable', error: '本地数据的格式不是对象，无法判断版本' }
  }

  const from = dataVersionOf(data)
  if (from > to) {
    // 用户先跑了新版、又装回旧版。**不降级、也不改它** —— 只需警告，
    // 因为把新数据强行"拧回"旧结构，只会真的把数据弄坏。至少让他还能导出。
    return {
      ...base,
      ok: false,
      kind: 'ahead',
      from,
      error: `本地数据是更新版本的程序（v${from}）写入的，当前程序只认到 v${to}。`
    }
  }

  const steps = planMigration(from, to, migrations)

  // 升级链断档（评审 0.5）：planMigration 缺函数就停下（**不跳过**），所以 steps 可能
  // 只排到一半。这时绝不能按目标版本盖章 —— 那等于宣布「已经升到 v<to>」，此后每次
  // 启动都走「版本已对齐」那条捷径，被跳过的那一段永远不再执行，而数据其实还是旧结构。
  // 缺函数只可能是「改了 SCHEMA_VERSION 却忘了补升级函数」，是个必须当场暴露的开发
  // 错误：这里如实失败，数据一个字节都不动（契约①）。
  if (from + steps.length < to) {
    const missing = from + steps.length
    return {
      ...base,
      ok: false,
      kind: 'failed',
      from,
      steps: steps.map(s => `v${s.from}→v${s.to}`),
      error: `升级链断了：缺少 v${missing}→v${missing + 1} 的升级函数，已跳过迁移（数据未改动）`
    }
  }

  if (!steps.length) {
    // 能走到这里 = 版本已经对齐，或者升级函数表里缺这一步（见 planMigration 注释）
    const expected = from
    const stamped = Number(data.settings && data.settings[DATA_VERSION_FIELD])
    if (stamped === expected) return { ...base, ok: true, kind: 'none', from, data }
    // 只是没盖过章（引入本机制之前写的库）：补一个，让下次启动直接走上面那条捷径
    return { ...base, ok: true, kind: 'stamped', from, to: expected, changed: true, data: withDataVersion(data, expected) }
  }

  // 副本上做（契约①）。库里存的就是 JSON，克隆失败说明数据本身已经不可序列化，
  // 这种库不该被迁移流程继续蹂躏，直接交回去让用户导出留底。
  let draft
  try {
    draft = JSON.parse(JSON.stringify(data))
  } catch (e) {
    return { ...base, ok: false, kind: 'unreadable', from, error: `本地数据无法复制，已跳过迁移：${(e && e.message) || e}` }
  }

  if (typeof backup === 'function') {
    try {
      await backup({ data, from, to, steps: steps.map(s => `v${s.from}→v${s.to}`) })
    } catch (e) {
      return { ...base, ok: false, kind: 'backup-failed', from, error: `迁移前的备份没做成，已跳过迁移：${(e && e.message) || e}` }
    }
  }

  const done = []
  for (const step of steps) {
    try {
      /** @type {any} */
      const next = await step.up(draft)
      // up 允许原地改（返回 undefined）或返回新对象，两种都收
      draft = next && typeof next === 'object' ? next : draft
    } catch (e) {
      return {
        ...base,
        ok: false,
        kind: 'failed',
        from,
        failedAt: step.to,
        steps: done,
        error: `升级到 v${step.to} 时失败：${(e && e.message) || e}`
      }
    }
    done.push(`v${step.from}→v${step.to}`)
  }

  return { ...base, ok: true, kind: 'migrated', from, to, steps: done, changed: true, data: withDataVersion(draft, to) }
}
