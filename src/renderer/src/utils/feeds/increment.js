/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 增量检测（批次八 · 10b）：一页抓回来之后，哪些是**新的**。
 *
 * 计划里写的增量三件套是：页面内容 hash 比对 → 标题+日期去重 → 状态过滤。
 * 三个都留着，但它们各自回答的问题不一样，界面上要能分开说：
 *   ① hash 没变      → 「这一页和上次一模一样」      （什么都没发生）
 *   ② hash 变了、
 *      但没有新条目    → 「页面变了，但没有新条目」     （多半是别的行翻了页/改了错字）
 *   ③ 有新条目        → 「新增 N 条」
 * 只报一个"检查完成"的话，①②③在用户眼里是同一件事 —— 而②恰恰是最容易让人
 * 以为"这个功能没在工作"的那种结果，必须说清楚。
 *
 * 这个文件是纯的：不碰 store、不发请求、不读时钟（`now` 一律由调用方传进来）。
 * 去重与状态流转是整条链上最容易"悄悄错"的一步 —— 错的形态是"同一篇通知
 * 提醒了三次"，用户在几个星期后才发现。
 */
import { itemKey } from './extract'

/**
 * 这一页的指纹。
 *
 * **不是**对 HTML 取 hash。原始 HTML 里塞满了每次都不一样、但与内容无关的
 * 东西：访问计数、CSRF token、会话 id、页脚的"当前时间"。拿它当指纹，
 * 每次抓取都会得出一个新值，①永远不成立，"整页没变就跳过"这条就成了摆设 ——
 * 而它坏掉的样子是"看起来一直在工作"，谁也不会去查。
 *
 * 所以指纹取**归一后的条目集合**：按 itemKey 排序后拼起来。
 * 只认标题与日期，不认顺序（列表页偶尔会调顺序）也不认链接（同一篇通知的
 * 链接可能带跟踪参数）。这样它才是"这一页的内容变了吗"的忠实答案。
 */
export function contentHash(/** @type {any} */ items) {
  const keys = (Array.isArray(items) ? items : [])
    .map(itemKey)
    .filter(Boolean)
    .sort()
  return String(keys.length) + '|' + keys.join('\n')
}

/**
 * 把这一轮抓到的条目与已有的对照，算出该新增哪些。
 *
 * @param {Array<any>} found   这一轮抓到的条目（extractItems 的输出）
 * @param {Array<any>} existing 已经入库的条目（**全局**的，不只这个源）
 * @param {{sourceId?:string, now?:number}} o
 *   sourceId 是这一轮的采集源、now 是当前时间戳；**两者都可缺省**（签名是 `= {}`）。
 *   写成可选是与签名对上：不加方括号的话，`planNewItems(found, existing)` 会被报「少 sourceId」。
 *   （我第一版在这里又补了一套 `@param`，与上面原有的重复 —— 同一个参数两套标签，
 *   TS 直接报「没有名为 o 的参数」。**一条参数只写一条 `@param`**，要改就改原来那条。）
 * @returns {{ added: Array<any>, known: number }}
 *
 * 去重是**全局**的（按 itemKey 比对所有已有条目），不只在这个源内：
 * 同一篇通知常常既挂在教务处页、又挂在学院页，用户配了两个源之后
 * 只应该看到一条 —— 按源去重的话，那篇通知会出现两次，而且两条都"是真的"，
 * 用户无从判断哪条该归档。已有的记录保留它最先被哪个源看到。
 */
export function planNewItems(found, existing, { sourceId, now } = {}) {
  const seen = new Set()
  for (const it of Array.isArray(existing) ? existing : []) {
    const k = it && it.key ? it.key : itemKey(it)
    if (k) seen.add(k)
  }

  const added = []
  let known = 0
  for (const it of Array.isArray(found) ? found : []) {
    const key = itemKey(it)
    if (!key || key === '||') continue // 标题和日期都空的，不是一条条目
    // 同一轮里出现两次（页面上真有两条一模一样的）也只留一条
    if (seen.has(key)) { known += 1; continue }
    seen.add(key)
    added.push({
      key,
      sourceId: sourceId || '',
      title: it.title || '',
      url: it.url || '',
      date: it.date || '',
      // 抓回来当时记一次；10c 的提醒卡片与 10d 的归档都要用它
      firstSeen: now || Date.now(),
      status: 'new'
    })
  }
  return { added, known }
}

/**
 * 「已提醒/已归档/已忽略的不再提醒」—— 状态过滤。
 *
 * 这一条**不在 planNewItems 里做**：那一轮里已经存在的老条目根本不会被算成
 * 新的，无论它是什么状态（"同一页面重复抓取不产生重复提醒"靠的就是这个，
 * 而不是靠状态）。状态过滤管的是另一件事：**同一条被重新发现时会怎样**。
 * 比如用户在政策库那边把一条删了，下一次抓取它又出现了 —— 那条记录还在
 * feedItems 里、状态是 archived，这时它是"新的"吗？不是，用户已经做过决定了。
 * 所以判据是 key 是否见过，与状态无关；status 只用来决定**界面怎么呈现**。
 */
export function isActioned(/** @type {any} */ item) {
  const s = (item && item.status) || 'new'
  return s === 'archived' || s === 'ignored'
}

/** 状态中文名。界面上说人话，代码里仍用这四个英文值 */
export const ITEM_STATUS_LABELS = {
  new: '待处理',
  notified: '已提醒',
  archived: '已归档',
  ignored: '已忽略'
}

/** 一次检查的结果，直接喂给界面说话用 */
export const CHECK_OUTCOMES = ['unchanged', 'changed-no-new', 'added', 'failed']

/**
 * 把一次检查的结果写成一句人话。**四种结果四句话** ——
 * 界面把它们说成同一句"检查完成"的话，"没抓到"和"没有新的"就再也没法区分，
 * 而这正是这个功能最需要说清楚的地方。
 */
export function describeCheck(/** @type {any} */ outcome, { count = 0, error = '' } = {}) {
  switch (outcome) {
    case 'unchanged':
      return '这一页和上次一模一样，没有新条目'
    case 'changed-no-new':
      return '页面有变化，但没有新的条目（出现的都是已经见过的）'
    case 'added':
      return `发现 ${count} 条新条目`
    case 'failed':
      return `这次没抓成：${error || '原因不明'}`
    default:
      return '检查完成'
  }
}
