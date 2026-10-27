/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 跑一次采集检查（批次八 · 10b）。
 *
 * 这是 10a 那些零件**第一次被连起来**：
 *   feeds:fetch（主进程抓回来） → extractItems（渲染层用真 DOMParser 解析）
 *   → planNewItems（与已有条目比对） → 写进 store 的 feedItems
 *
 * 上一次检查的指纹记在源自己的 `lastHash` 上，检查时间记在 `lastChecked`。
 * 这两个字段和 `enabled` / `intervalDays` 一起，是 10a 特意**没有**画到界面上
 * 的那几个 —— 当时定时抓取还没接上，摆一个拨了不动的开关比缺字段更糟。
 * 现在它们有用了，于是它们也一起出现在界面上了。
 */
import { fetchFeedPage } from '../ebridge'
import { extractItems, validateRule, itemKey } from './extract'
import { contentHash, planNewItems } from './increment'
import { uid } from '../dates'

/**
 * 「多久检查一次」的可选项。
 *
 * 用**选**而不是让用户填数字，是 10e 那条「抓取间隔下限（默认 24h，
 * UI 不允许低于 6h）」最省事也最可靠的落实方式：下限成了选项本身的边界，
 * 不存在"填了 0 然后一天锤学校服务器一百次"这条路径，也就没有一条
 * 需要在保存时拦住并解释的规则。学校公告页一天最多更新几条，
 * 比 6 小时更勤没有意义。
 */
export const INTERVAL_OPTIONS = [
  { value: 0.25, label: '每 6 小时' },
  { value: 0.5, label: '每 12 小时' },
  { value: 1, label: '每天' },
  { value: 2, label: '每 2 天' },
  { value: 7, label: '每周' }
]

export const DEFAULT_INTERVAL_DAYS = 1
export const MIN_INTERVAL_DAYS = 0.25
export const MAX_INTERVAL_DAYS = 30

/**
 * 连续失败到这个数才出声（10e 的那条「连续失败提示」）。
 *
 * 取 3 是因为间隔最短 6 小时 —— 也就是最快也要 18 小时才凑够，
 * 足够把"学校临时维护"这类抖动排除掉，又不会让一条真的失效的规则
 * 拖上好几天才被说出来。阈值放在这里（而不是写在界面里）是因为
 * 它同时被自动心跳的提示和源列表上的状态行用着，两处必须是同一个数。
 */
export const FAIL_ALERT_STREAK = 3

/**
 * 连续抓不到时**该给的建议**（批次八 · 10e）。
 *
 * 为什么非得分档：以前不管什么原因，那一行都写着「请重新测试规则」。可
 * "对方把人机验证挂在了前面"与"我们的规则过期了"要做的事完全不同 ——
 * 前一种情况用户改半天规则也没用，因为规则本来就没写错，是我们**不绕过**反爬。
 * 给错建议比不给建议更糟：它让用户去改一个没错的东西，改坏了才是真出事。
 *
 * 判据只有这一处：源列表那一行与心跳的提示条说的是同一句话（10e 之前它们
 * 各写各的，两处迟早会不一致）。
 *
 * `kind` 是抓取那一侧给的分类（主进程 fetcher.js 的 protocol/timeout/http/
 * redirect/network/blocked/too-large，加上这一层的 'parse'）。认不出的名字
 * 一律按"连不上"给建议 —— 那些名字是 Node 的网络错误码（ENOTFOUND /
 * ECONNREFUSED / ECONNRESET），本来就是这一类。
 */
/** @param {any} kind */
export function failAdvice(kind) {
  switch (String(kind || '')) {
    case 'blocked':
      return '对方把人机验证挂在了前面，这个应用不会绕过它 —— 请手动打开这个地址看看，或者换一个源'
    case 'rate-limit':
      return '对方在限制访问的频率，这个应用不会反复重试 —— 请把这条源的「检查间隔」调长一些，或者换一个源'
    case 'protocol':
    case 'redirect':
      return '这个地址不是一个能直接打开的公开页面，请检查地址填得对不对'
    case 'parse':
      return '多半是对方的页面改版了，请重新测试规则'
    case 'http':
      return '对方返回的不是正常页面（地址可能已经失效），请重新测试规则'
    case 'too-large':
      return '对方那一页太大了，这个应用没有下载它 —— 请手动打开这个地址'
    default:
      return '对方站点一时连不上，可以先等等；一直这样再检查一下地址'
  }
}

/** 间隔落到合法区间里。认不出的值（空、负数、文字）一律回默认值
 * @param {any} v
 */
export function clampIntervalDays(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_INTERVAL_DAYS
  if (n < MIN_INTERVAL_DAYS) return MIN_INTERVAL_DAYS
  if (n > MAX_INTERVAL_DAYS) return MAX_INTERVAL_DAYS
  return n
}

/**
 * 这个源配好了没有（与 validateRule 同一份判定）。
 *
 * 与 `isDue` 分开是因为它们回答两个不同的问题：
 *   · 配好了吗 → 「立即检查」该不该抓它
 *   · 到期了吗 → **定时**该不该抓它
 * 合成一个的话，「立即检查」就会在刚抓完的那一刻什么都不做 ——
 * 用户点了一个写着"立即检查"的按钮，得到的是"现在没有到期的源"。
 * @param {any} source
 */
export function isCheckable(source) {
  const s = source || {}
  return !!s && validateRule(s).ok
}

/**
 * 这个源该不该**定时**跑。
 *
 * `lastChecked` 缺失（从没检查过）算到期 —— 用户配好一条源、开了自动检查，
 * 当然希望它**马上**去看一眼，而不是先干等一天。
 * @param {any} source
 * @param {any} now
 */
export function isDue(source, now) {
  const s = source || {}
  if (!s.enabled) return false
  if (!isCheckable(s)) return false
  const last = Number(s.lastChecked)
  if (!Number.isFinite(last) || last <= 0) return true
  const days = clampIntervalDays(s.intervalDays)
  return now - last >= days * 24 * 60 * 60 * 1000
}

/** 所有到期的源（定时那一侧用）
 * @param {any} sources
 * @param {any} now
 */
export function dueSources(sources, now) {
  return (Array.isArray(sources) ? sources : []).filter((s) => isDue(s, now))
}

/**
 * 所有配好了的源（「立即检查」那一侧用）。
 *
 * **不看 enabled**：`enabled:false` 这一档在界面上写的是「仅手动」——
 * 那正是"只在你点名的时候抓"。如果连手动点名都不抓它，这个档位就没有意义了。
 * @param {any} sources
 */
export function checkableSources(sources) {
  return (Array.isArray(sources) ? sources : []).filter(isCheckable)
}

/** 下一次有源到期是什么时候；没有可跑的源时返回 null（界面说"没开自动检查"）
 * @param {any} sources
 * @param {any} now
 */
export function nextDueAt(sources, now) {
  let min = null
  for (const s of Array.isArray(sources) ? sources : []) {
    if (!s.enabled) continue
    if (!validateRule(s).ok) continue
    const last = Number(s.lastChecked)
    const at = (!Number.isFinite(last) || last <= 0)
      ? now
      : last + clampIntervalDays(s.intervalDays) * 24 * 60 * 60 * 1000
    if (min == null || at < min) min = at
  }
  return min
}

/**
 * 跑一个源。
 *
 * 返回值一律是**说得出的结果**，不抛：
 *   { outcome:'added'|'changed-no-new'|'unchanged'|'failed', added, error, kind }
 * 一条源抓失败不该让这一轮别的源也不跑，所以调用方按颗处理。
 *
 * `kind` 只在失败时有：它是"这一颗是怎么坏掉的"，一路传到源列表那一行与
 * 心跳的提示条上，好让那里的建议**按类给**（10e，见 failAdvice）。
 * 抓取失败用它自己的分类（fetcher 的 protocol/timeout/http/redirect/
 * network/blocked/too-large）；解析失败在这里归成 'parse'。
 *
 * 两个参数都是数据袋：store 是 appStore，source 是一条采集源设置（字段随版本增删）。
 *
 * @param {Record<string, any>} store
 * @param {Record<string, any>} source
 * @param {number} now
 */
export async function runCheck(store, source, now = Date.now()) {
  const s = source || {}
  const sel = s.selectors || {}

  const res = await fetchFeedPage({ url: s.listUrl, encoding: s.encoding || 'auto' })
  if (!res || res.ok === false) {
    return {
      outcome: 'failed',
      added: [],
      error: (res && res.error) || '抓取失败',
      kind: (res && res.kind) || 'network'
    }
  }

  const ex = extractItems(
    res.html,
    { listUrl: res.url, selectors: sel, dateFormat: s.dateFormat || 'auto' },
    res.url
  )
  if (!ex.ok) {
    // 解析失败也是**说得出的一类失败**：可能是规则过期了（对方改版），
    // 也可能是这页今天返回了别的东西。原文要带给用户看。
    return { outcome: 'failed', added: [], error: ex.error, kind: 'parse' }
  }

  const hash = contentHash(ex.items)
  if (s.lastHash && s.lastHash === hash) {
    // ① 这一页和上次一模一样。写回检查时间就够，不碰 feedItems ——
    // 这正是"同一页面重复抓取不产生重复提醒"最少动作的那条路。
    return { outcome: 'unchanged', added: [], hash }
  }

  const { added } = planNewItems(ex.items, store.feedItems || [], { sourceId: s.id, now })
  if (!added.length) {
    // ② 页面变了，但没有新条目（错字、顺序、别的行翻了页）
    return { outcome: 'changed-no-new', added: [], hash }
  }

  const rows = added.map((it) => ({ ...it, id: uid('fi'), sourceName: s.name || '' }))
  store.feedItems.push(...rows)
  store.markDirty('feedItems')
  return { outcome: 'added', added: rows, hash }
}

/**
 * 把一次检查的结果写回源上（lastChecked / lastHash）。
 *
 * 与跑检查**分开写**：失败时也要更新 lastChecked（否则一个一直失败的源会被
 * 每一拍都重试，等于对着一个连不上的地址打连发），但 lastHash 不能动 ——
 * 这次的 hash 是"没抓到"之后的空指纹，写进去就等于宣称"这一页现在是空的"。
 * @param {any} store
 * @param {any} source
 * @param {any} result
 */
export function applyCheckResult(store, source, result, now = Date.now()) {
  const idx = (/** @type {any[]} */ (store.feedSources) || []).findIndex((/** @type {any} */ x) => x.id === source.id)
  if (idx < 0) return 0
  const row = store.feedSources[idx]
  row.lastChecked = now
  if (result && result.hash) row.lastHash = result.hash
  // 连续失败计数：10e 那条「适配器失效（解析 0 条连续 N 次）→ 提醒用户手动更新规则」。
  // 单次失败太常见（学校断网、临时维护、那天服务器重启），一次失败就报警会把
  // 提醒本身变成噪音，用户很快就会条件反射地忽略它 —— 于是真正需要看的那次也一起被忽略。
  if (result && result.outcome === 'failed') {
    row.failStreak = (Number(row.failStreak) || 0) + 1
    // 这一颗是**怎么**坏的（10e）。存下来有两个理由：
    //   ① 界面上的建议要按类给 —— 「对方要求人机验证」时叫用户"重新测试规则"
    //      是错的建议，他会去改一个本来没写错的规则；
    //   ② 要能穿过一次重启。只放在内存里的话，"连续 3 次抓不到"这条提醒
    //      在重启之后就只剩一个数字，说不清是什么坏了 —— 而它恰恰是用户
    //      几周后才回来看的那一句。写在源这一行里、与 failStreak 同路，
    //      序列化与备份都不用另加一处。
    row.lastError = String((result && result.error) || '')
    row.lastFailKind = String((result && result.kind) || '')
  } else {
    row.failStreak = 0
    // 成功就把上一次的失败痕迹擦掉：留着它，界面上会挂着一条**过期**的失败原因，
    // 而用户没有任何办法判断它还在不在发生 —— 「这行字到底在说现在还是上次」。
    row.lastError = ''
    row.lastFailKind = ''
  }
  if (result) result.streak = row.failStreak
  store.markDirty('feedSources')
  return row.failStreak
}

/** 跑这一批源。定时那一侧与「立即检查」那一侧共用它，只是传进来的名单不同
 * @param {any} store
 * @param {any} list
 * @param {any} now
 */
async function runChecks(store, list, now) {
  /** @type {{ran: number, added: number, failed: any[], results: any[]}} */
  const summary = { ran: 0, added: 0, failed: [], results: [] }
  for (const s of list) {
    let r
    try {
      r = await runCheck(store, s, now)
    } catch (err) {
      // runCheck 自己不该抛（fetchFeedPage 把失败当天数返回），但真抛了也不能
      // 让这一轮停在这里 —— 后面还有别的源等着跑
      r = { outcome: 'failed', added: [], error: (err && err.message) || '未知原因' }
    }
    applyCheckResult(store, s, r, Date.now())
    summary.ran += 1
    summary.added += r.added.length
    if (r.outcome === 'failed') {
      // kind 一起带上：提示条那边要按类给建议（10e，见 failAdvice），
      // 只带一句 error 的话它只能自己再去猜是哪一类
      summary.failed.push({ name: s.name, error: r.error, streak: (/** @type {any} */ (r)).streak || 1, kind: r.kind || '' })
    }
    summary.results.push({ source: s.name, ...r })
  }
  return summary
}

/**
 * 跑所有**到期**的源（心跳来的那条路）。
 *
 * async 函数必须写 `Promise<…>`（少写报 TS1064）。
 * @returns {Promise<{ ran: number, added: number, failed: any[], results: any[] }>}
 * @param {any} store
 */
export async function runDueChecks(store, now = Date.now()) {
  await store.ensureInit?.()
  return runChecks(store, dueSources(store.feedSources || [], now), now)
}

/**
 * 跑所有**配好了**的源（「立即检查」那条路）。
 *
 * 不看间隔、不看 enabled —— 用户点了那个按钮，就是"别等了，现在去"。
 * 这一条与定时那一侧的差别是**故意的**：定时要克制（不去锤别人的服务器），
 * 而手动是一次明确的、用户自己发起的请求。
 * @param {any} store
 */
export async function runAllChecks(store, now = Date.now()) {
  await store.ensureInit?.()
  return runChecks(store, checkableSources(store.feedSources || []), now)
}

/** 界面上一行摘要：上次什么时候查的、下次大概什么时候
 * @param {any} source
 */
export function scheduleSummary(source, now = Date.now()) {
  const s = source || {}
  const last = Number(s.lastChecked)
  if (!Number.isFinite(last) || last <= 0) return '还没检查过'
  const days = clampIntervalDays(s.intervalDays)
  const due = last + days * 24 * 60 * 60 * 1000
  if (now >= due) return '已到期，等待检查'
  const mins = Math.round((due - now) / 60000)
  if (mins < 60) return `${mins} 分钟后检查`
  const hours = Math.round(mins / 60)
  if (hours < 48) return `${hours} 小时后检查`
  return `${Math.round(hours / 24)} 天后检查`
}

/** 一条源是不是"配好了但没有开自动检查"—— 界面要据此说明为什么它不动
 * @param {any} source
 */
export function isDormant(source) {
  const s = source || {}
  return !s.enabled && validateRule(s).ok
}

export { itemKey }
