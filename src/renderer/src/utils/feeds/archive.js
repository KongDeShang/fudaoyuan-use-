/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 把采集到的条目处置掉：归档进政策库 / 忽略（批次八 · 10c）。
 *
 * 计划里 10c 是「通知卡片的三个动作」，10d 是「一键归档入政策库」，读起来像是
 * 两件事：先在通知上"归档"，再把归档的东西送进政策库。但**在 10d 之前，
 * 一个不写政策库的「归档」按钮能做的事和「忽略」完全一样** —— 两个名字一件事，
 * 而用户点了「归档」之后去政策库找不到它，会以为归档没生效。
 * 所以这里就是归档的落点：10c 写一条政策记录（标题 / 发布日期 / 原文链接 /
 * 来源说明），10d 再接上「把正文与附件也抓下来，让它可被检索」。
 *
 * ── 为什么分类留空、状态留空 ──────────────────────────────────────────
 * 计划写的是「分类按源类型映射」。但那三种源类型（政策文件 / 竞赛通知 /
 * 通知公告）和八个政策分类（学生管理 / 资助政策 / 就业政策 / …）**不是同一个
 * 维度**：一条"关于评选优秀学生干部的通知"属于学生管理还是党团建设？映射表
 * 怎么写都是编的，而分类是会进筛选、进统计、进 AI 出处的字段。
 * 空分类落在库里的「未分类」那一格，用户点开自己归 —— 界面上给的正是那一格的
 * 直达链接（见 POLICY_UNCLASSIFIED_TO）。
 *
 * 状态同理留空（＝「未标注」）。policy.js 里写着：给一批来历不明的政策盖上
 * 「现行」的章，等于替用户做了一个他没做过的判断。归档进来的东西正是这一类。
 *
 * 这个文件是纯的：不弹提示、不认路由（提示留给视图，判据留在这里好单测）。
 */
import { uid, today } from '../dates'
import { logChangeTo } from '../operationLog'
import { CATEGORY_UNCLASSIFIED } from '../policy'
import { createMutationService } from '../../stores/mutation'

/**
 * 归档之后去哪儿找它。
 *
 * 和「分类留空」是同一件事的两面：写进去时没给分类，就得给出一条**直达那一格**
 * 的路，否则用户看完提示还得自己在库里翻。所以这条路由和归档逻辑放在一起 ——
 * 落点变了而链接没变，是那种要等到用户点进去才发现的不一致。
 */
export const POLICY_UNCLASSIFIED_TO = { path: '/policy', query: { category: CATEGORY_UNCLASSIFIED } }

/**
 * 这一条能不能归档。
 *
 * 判据是**标题非空**：政策库的列表按标题辨认一份文件、编辑弹窗里标题必填，
 * 一条没有标题的记录进去就是一张没头没尾的卡片（Policy.vue 里为这件事
 * 专门写过注释）。
 *
 * 采集侧目前**产生不出**空标题的条目 —— extract.js 的兜底链是
 * 标题选择器 → 行里第一个链 → 整行的文字，两头都没有时那一行根本不成其为
 * 一条条目（`!title && !url` 直接跳过）。这一点是拿畸形行在真页面上量出来的，
 * 不是读代码推的（当时用的是临时探针，不入库）。
 *
 * 所以界面上的「归档」按钮不挂这个判据：挂了也是一道永远为真的门，
 * 而它旁边那句"这条不能归档"就成了永远不该出现的死代码。判据留在这一处，
 * 真被拒的时候由 archiveFeedItem 的 reason 说话。
 */
export function canArchive(item) {
  return !!String((item && item.title) || '').trim()
}

/** 这条条目的归档去向（那条政策记录），没有就返回 null */
export function archivedPolicyOf(store, item) {
  const id = item && item.policyId
  if (!id) return null
  return (store && Array.isArray(store.policy) ? store.policy : []).find((p) => p && p.id === id) || null
}

/** 来源那一句人话。「来源已删除」与 Feeds 页上那一列用的是同一个说法 */
function sourceText(item, sourceName) {
  return String(sourceName || (item && item.sourceName) || '').trim() || '（来源已删除）'
}

/**
 * 归档一条采集条目：在政策库里建一条记录，并把它标成已归档。
 *
 * @returns {{ ok: boolean, record?: object, already?: boolean, reason?: string }}
 *
 * 不抛：调用方是按钮，按钮的失败也得说得出话。返回 { ok:false, reason }。
 */
export function archiveFeedItem(store, item, { sourceName = '' } = {}) {
  if (!store || !item) return { ok: false, reason: '没有可归档的条目' }
  if (!Array.isArray(store.policy) || !Array.isArray(store.feedItems)) {
    return { ok: false, reason: '数据还没准备好，稍后再试' }
  }
  if (!canArchive(item)) return { ok: false, reason: '这条没有标题，归档进政策库没法辨认' }

  // 已经归档过、而记录还在：不建第二条。用户点第二次（或者两个窗口各点一次）
  // 不该在政策库里留下两份一模一样的文件。
  const existing = archivedPolicyOf(store, item)
  if (existing) return { ok: true, already: true, record: existing }

  const day = today()
  const record = {
    title: String(item.title).trim(),
    // 分类 / 状态都留空，理由见文件头。空分类＝「未分类」，空状态＝「未标注」。
    category: '',
    status: '',
    issuer: '',
    docNo: '',
    date: String(item.date || ''),
    effectiveDate: '',
    tags: '',
    sourceUrl: String(item.url || ''),
    summary: '',
    content: '',
    // 出处写在这里而不是另加一个 source 字段：notes 是库里**已经会显示**的字段。
    // （10d 另加了 `source:{site,url,fetchedAt}` —— 那是给 AI 出处读的，
    //  与这句给人读的说明各司其职，不是同一件事写两遍。）
    //
    // 这一句**只记归档本身**（谁、什么时候）。以前这里还跟着「正文尚未抓取」，
    // 10d 接上自动抓取之后，那句话在抓成功时就成了记录里的一句假话 ——
    // 而备注是用户核对这条记录时会读的唯一一处。抓取结果由 enrich 接在后面。
    notes: `来自信息采集「${sourceText(item, sourceName)}」，${day} 归档。`,
    id: uid('pol'),
    createdAt: day
  }
  // 采集条目那一侧：状态改成已归档，并记下落在库里的是哪一条。
  const feedItem = (store.feedItems || []).find((x) => x && x.id === item.id)
  const mutation = store.mutations || createMutationService({
    getCollection: name => store[name],
    markDirty: part => store.markDirty?.(part),
    actor: () => store.settings?.userName || store.settings?.counselor || '本机用户',
    role: () => 'local',
    deviceId: () => 'local-browser',
    onAudit: entry => store.addLog?.(entry)
  })
  /** @type {Array<Record<string, any>>} */
  const operations = [{ type: 'create', collection: 'policy', record }]
  if (feedItem) {
    operations.push({
      type: 'update',
      collection: 'feedItems',
      id: feedItem.id,
      patch: { status: 'archived', policyId: record.id },
      expectedRevision: feedItem.revision
    })
  }
  const applied = mutation.applyBatch(operations, { notifyAudit: false, reason: 'feeds:archive' })
  if (!applied.ok) return { ok: false, reason: applied.conflict?.message || '归档失败' }
  const saved = applied.results[0].record
  item.status = 'archived'
  item.policyId = record.id

  // 操作日志：库里凭空多了一份文件，日志页写着「操作会自动记录」——
  // 自动归档当然也算一次操作，而且用户过两周回来问"这份是哪来的"，只有它能答。
  //
  // detail 走 extra 传（这是仓库里既有的传法，CompDetailDrawer / PolicyDetailDrawer
  // 都是这么写的）：buildLogEntry 最后会把 extra 的键并进日志条目，所以
  // extra.detail 覆盖掉的正是"模块名 · 标题"那句默认文案。而 extra 里**别的键**
  // 一个都不会被渲染 —— 日志页只读 action/module/detail/count/source/actor，
  // 加个 extra: { 来源: '…' } 等于没加，还会让人以为已经交代清楚了。
  // detail 里不再重复模块名：它左边那一列已经写着「政策智库」了。
  logChangeTo(store, {
    collection: 'policy',
    action: '添加',
    after: saved,
    extra: {
      detail: `${saved.title}（来自信息采集）`,
      operationIds: applied.operationIds
    }
  })

  return { ok: true, record: saved }
}

/**
 * 忽略一条采集条目。
 *
 * **不删**：用户还能回看自己忽略过什么，而"再也没见过这条"是另一回事 ——
 * 采回来了又不想归档，说明这条他看过并且不需要，把记录一起抹掉的话，
 * 下次翻列表他会想不起来当时为什么没管它。
 *
 * 「不再提醒」这件事其实不靠这个状态：去重是按标题+日期做的（见 increment.js），
 * 已经见过的 key 下次不会再被算成新条目。状态管的是**界面怎么呈现**：
 * 它不再是「待处理」，也就不再计入上面那句「还有 N 条没处理」。
 */
export function ignoreFeedItem(store, item) {
  if (!store || !item || !Array.isArray(store.feedItems)) return false
  const feedItem = store.feedItems.find((x) => x && x.id === item.id) || item
  feedItem.status = 'ignored'
  item.status = 'ignored'
  store.markDirty('feedItems')
  return true
}
