/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 采集到新条目时，往通知中心（铃铛）里记一条（批次八 · 10c）。
 *
 * 为什么要有它：自动检查是一个**看不见**的功能。10b 已经做到了"抓回来会存、
 * 页面会列出来"，但页面你得自己去开 —— 学校半夜发的那条通知，用户要等到
 * 某天顺手点开「信息采集」才知道。铃铛是那件"不用你去开也会告诉你"的事。
 *
 * ── 通知是一条**指针**，不是工作台 ─────────────────────────────────
 * 三个动作（归档 / 忽略 / 只看原文）做在「信息采集」页的条目卡片上，不塞进
 * 这个铃铛的下拉里：那里装着预警、数据体检等一堆东西，是一个通用列表；
 * 而条目本身的数据（标题、链接、来源、状态）都在卡片那一侧。
 * 点这一条通知 = 落到那一页，动作在那儿。
 *
 * 判据（标题/正文/签名）与渲染分开写在这里，是为了能单测 —— 尤其是 sig：
 * 它错了的表现是"每跑一轮就多刷一条一模一样的通知"，而那是用户最先学会
 * 无视的东西。
 */
import { push } from '../notifyCenter'

/**
 * 一条通知的内容。没有新条目时返回 null（调用方据此不推）。
 *
 * @param {Array<any>} rows 这一轮新入库的条目（runCheck 的 added，带 key/title/date/sourceName）
 * @param {object} [o]
 * @param {string} [o.sourceName] 兜底的来源名（条目自己没带时用）
 */
export function feedNoticePayload(rows, { sourceName = '' } = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean)
  if (!list.length) return null

  const first = list[0]
  const from = String(first.sourceName || sourceName || '').trim()
  const more = list.length > 1 ? ` 等 ${list.length} 条` : ''
  // 日期与来源跟在标题后面：通知的正文只有一行，用户扫一眼要能判断
  // "这是不是我昨天已经看过的那条"。
  const tail = [String(first.date || '').trim(), from].filter(Boolean).join(' · ')

  return {
    type: 'feeds',
    title: `信息采集：发现 ${list.length} 条新条目`,
    body: `《${String(first.title || '').trim() || '（无标题）'}》${more}${tail ? ' · ' + tail : ''}`,
    // 点它落到「信息采集」页 —— 三个动作在那儿
    route: '/feeds',
    /**
     * 签名＝这一批条目的 key 集合。
     *
     * 用 key 而不是"这一轮发现了几条"：数字会撞 —— 上午来了 3 条、下午又来了
     * 3 条，按数量做签名的话下午那条只会把上午那条的时间戳改一改，用户看到的是
     * "还是那 3 条"，而实际上多了 3 条新的。key 集合是这一批的身份证，
     * 而且同一条通知被同一批重复推时（工具重现、手动重跑）它原样不变，
     * notifyCenter 那边就只更新时间戳，不会刷屏。
     */
    sig: 'feed:' + list.map((r) => String(r.key || r.id || '')).sort().join('|')
  }
}

/** 推一条采集通知。返回是否真的新增（同签名重复推返回 false） */
/** @param {any} rows
 * @param {any} [opts] */
export function pushFeedNotice(rows, opts) {
  const payload = feedNoticePayload(rows, opts)
  if (!payload || payload.sig === 'feed:') return false
  return push(payload)
}
