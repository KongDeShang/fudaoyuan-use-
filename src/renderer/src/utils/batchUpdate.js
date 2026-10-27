/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 批量改**已有记录**的那一步。
 *
 * 与 `batchEntry.js`（多选学生 → 每人**新生成**一条）是一对：那边是"加 N 条"，
 * 这边是"把 N 条一起改成某个样子"。两者的差别只在落库那一步的语义，而
 * **最容易错的地方是同一个**：
 *
 *   · 要改的是选中的那 N 条，一条不多一条不少 —— 循环里写错成按姓名匹配、
 *     或者把 `ids` 当成索引，会静默改到别的记录头上（条数还是对的）。
 *   · **先把 N 条都算齐、再一起落库**：中途抛错时不会留下"前 20 条改了、
 *     后 20 条没改"的半批。这是 `applyBatchEntry` 那条注释里的同一件事。
 *   · 日志记**一条汇总**（带 `count`），不是每条一行 ——
 *     改了 40 条就刷 40 行一模一样的日志，用户真正要找的那条反而被淹掉。
 *   · 一条都没变时不落库、不记日志、也不弹"成功"：那种"成功"会让用户以为
 *     自己改生效了（`useCrud.onSubmit` 对"编辑但零变更"的处理与此一致）。
 *
 * 与 `applyBatchEntry` 的一处刻意不同：这里**顺带留一份可撤销的台账**。
 * 批量改动一次动几十上百条，是全应用最容易"手一抖"的操作，而"批量撤销"
 * 这件事项目里已经有了 —— `undoImportMerge` 认的台账正好就是
 * `{ addedIds, updated: [{ id, before }] }`，批量改只要把 `addedIds` 留空即可。
 * 复用那条链路而不是另造一套：日志页的按钮、store 的回退、加上"已撤销"盖戳
 * 全是现成的，另写一份必然漂移。
 */
import { logChangeTo, diffObjects } from './operationLog'
import { getMutationService } from '../stores/mutation'

/** 台账快照：深拷贝（同 useCrud 的删除快照 / importRows 的 snapshot） */
function snapshot(/** @type {any} */ record) {
  try {
    return JSON.parse(JSON.stringify(record))
  } catch (_) {
    return { ...record }
  }
}

/** 一批改动在日志里怎么念（导出给调用方复用，避免各页各写一句话） */
/** @param {{label:any, count:any, patch:any, fieldLabel:any}} o */
export function batchUpdateDetail({ label, count, patch, fieldLabel }) {
  const labelOf = typeof fieldLabel === 'function' ? fieldLabel : (/** @type {any} */ k) => k
  const changed = Object.keys(patch || {})
    .map((/** @type {any} */ k) => `${labelOf(k)}改为「${patch[k]}」`)
    .join('、')
  return `批量修改 ${count} 条${label ? label : ''}记录：${changed}`
}

/**
 * 把一份 patch 应用到选中的记录上。
 *
 * @param {Record<string, any>} store     Pinia store（按集合名取数组，并调 markDirty）
 * 选项写成**一条内联形状**：属性式（`o.collection` 那些）在签名是 `= {}` 时，
 * TS 会报「少 collection/ids/patch」—— 而那些字段本来就只在真调用时才有。
 *
 * @param {{collection?:string, ids?:string[], patch?:object, label?:string,
 *   fieldLabel?:Function, detail?:string}} [o]
 *   collection 是集合名（同时用作 markDirty 的键）；ids 是选中的记录 id；
 *   patch 是要一起改成的字段（只认这里给出的键）；label 是这类记录叫什么（「考勤」），
 *   只用在日志文案里；fieldLabel 是 (key) => 中文名，不给就原样用 key；
 *   detail 覆盖日志那一行的话。
 * ⚠️ 第二参数必须在类型上有一行 `@param {object} o` ——
 * 只有 `o.collection` / `o.ids` 这种限定名时，TS 报的是
 * 「Qualified name 'o.ids' is not allowed without a leading '@param {object} o'」，
 * 而且第一个 `o.x` 会被错配到第一个参数（store）上。
 *
 * @returns {{updated:number, records:object[], missing:number, changed:boolean}}
 *   `missing` = 选中的 id 里有几条已经不在库里（在别处被删了）。
 *   `updated` = 真正发生了变化的条数（值本来就一样的那些不算）。
 */
export function applyBatchUpdate(store, { collection, ids, patch, label, fieldLabel, detail } = {}) {
  const keys = Object.keys(patch || {})
  if (!keys.length) throw new Error('applyBatchUpdate：patch 是空的（没有要改的字段）')

  const target = store && store[/** @type {string} */ (collection)]
  if (!Array.isArray(target)) {
    throw new Error(`applyBatchUpdate：数据集合 ${collection} 不存在`)
  }

  const wanted = new Set((Array.isArray(ids) ? ids : []).filter(Boolean))
  if (!wanted.size) return { updated: 0, records: [], missing: 0, changed: false }

  // 先把要改的算齐（含每条的改前快照与字段差异），再动任何一条 —— 中途出错
  // 也不会留下半批。同时这里就把"值本来就一样"的那些排除掉。
  //
  // 差异与快照都必须在**动之前**算：`Object.assign(record, patch)` 是就地改，
  // 改完再 `diffObjects(record, next)` 永远是空的（这条路径的第一次实现就是
  // 这么写的 —— 结果是整批改动落了库、日志一行没有，而且不报错）。
  const plan = []
  const seen = new Set()
  for (const record of target) {
    if (!record || !wanted.has(record.id)) continue
    seen.add(record.id)
    const next = { ...record, ...patch }
    const diff = diffObjects(record, next, { collection })
    if (!diff.length) continue
    plan.push({ record, diff, snapshot: snapshot(record) })
  }
  const missing = wanted.size - seen.size

  if (!plan.length) {
    // 一条都没变。不落库、不记日志，也不写"成功" —— 调用方据此提示
    // 「这些记录本来就是这些值」。
    return { updated: 0, records: [], missing, changed: false }
  }

  // 日志用的"改前/改后"样例：逐字段取**第一条真的改过这个字段的**记录。
  // 不同记录的原值可能不同（12 条里 10 条是「缺勤」、2 条是「迟到」），
  // 一行日志只能给一个代表值 —— 那句话本身已经说了"共 N 条"。
  // 只收真的变过的字段：把 patch 里那些"本来就等于目标值"的键也写进去，
  // 日志会多出一行「从空改成 X」的假改动。
  /** @type {Record<string, any>} */
  const before = {}
  for (const { diff } of plan) {
    for (const d of diff) if (!(d.field in before)) before[d.field] = d.old
  }
  /** @type {Record<string, any>} */
  const after = {}
  for (const field of Object.keys(before)) after[field] = /** @type {any} */ (patch)[field]

  // 台账：把每条改前的样子原样记下来，`undoImportMerge` 认这个形状
  // （`addedIds` 留空 = 这次没有新增，只把被覆盖的字段还原回去）。
  const journal = {
    addedIds: [],
    updated: plan.map(p => ({ id: p.record.id, before: p.snapshot }))
  }

  const mutation = getMutationService(store)
  const applied = mutation.applyBatch(
    plan.map(p => ({
      type: 'update',
      collection,
      id: p.record.id,
      patch,
      expectedRevision: p.record.revision
    })),
    { notifyAudit: false, reason: 'batch-update' }
  )
  if (!applied.ok) throw new Error(applied.conflict?.message || '批量修改失败')
  const records = applied.results.map((/** @type {any} */ item) => item.record)

  const text = detail || batchUpdateDetail({
    label, count: plan.length, patch, fieldLabel
  })

  logChangeTo(store, {
    collection,
    action: '编辑',
    // before 只带发生过变化的字段（日志页展开时显示"改前/改后"），
    // count 说清这一行代表了几条 —— 与 applyBatchEntry 的汇总日志同一个形状。
    before,
    after,
    count: plan.length,
    detail: text,
    extra: {
      operationIds: applied.operationIds,
      undoImport: { collection, journal, kind: 'batch' }
    }
  })
  return { updated: plan.length, records, missing, changed: true }
}
