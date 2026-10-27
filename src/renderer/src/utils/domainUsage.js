/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { DOMAINS } from './ai/entities'
import { moduleLabelOf } from './operationLog'

export const DOMAIN_USAGE_DEFAULTS = {
  windowDays: 180,
  minSampleLogs: 30,
  minDomainEvents: 3
}

const EXCLUDED_DOMAIN_IDS = new Set([
  // 这些是系统能力或派生入口，不作为"业务战线是否低频"的判据。
  'logs',
  'settings',
  'alerts',
  'alertpanel',
  'summary',
  'brief',
  'worksummary',
  'overview',
  'datahealth',
  'drafts',
  'moduleexport'
])

const EXTRA_MODULE_ALIASES = {
  comp: ['科创获奖', '科创成果'],
  tasks: ['日程表'],
  scores: ['成绩管理'],
  warnhelp: ['学业预警'],
  finance: ['家庭困难'],
  honor: ['评优榜样']
}

export function usageDomains() {
  return Object.entries(DOMAINS)
    .filter(([id, d]) => {
      const dom = /** @type {any} */ (d)
      return (
      d &&
      d.route &&
      d.collection &&
      !dom.derived &&
      !EXCLUDED_DOMAIN_IDS.has(id)
      )
    })
    .map(([id, d]) => ({
      id,
      label: d.label,
      route: d.route,
      collection: d.collection,
      aliases: moduleAliasesFor(id, d)
    }))
}

/** @param {any} id @param {any} domain */
function moduleAliasesFor(id, domain) {
  const aliases = new Set([
    domain.label,
    moduleLabelOf(domain.collection),
    ...((/** @type {any} */ (EXTRA_MODULE_ALIASES))[id] || [])
  ])
  return [...aliases].filter(Boolean)
}

function moduleToDomainMap() {
  const out = new Map()
  for (const d of usageDomains()) {
    for (const alias of d.aliases) {
      if (!out.has(alias)) out.set(alias, d.id)
    }
  }
  return out
}

/** @param {any} now @param {any} windowDays */
function cutoffMs(now, windowDays) {
  const days = Number(windowDays)
  if (!(days > 0)) return null
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - days)
  return d.getTime()
}

export function domainIdForLog(/** @type {any} */ log) {
  if (!log || typeof log !== 'object') return ''
  const mod = String(log.module || '').trim()
  if (!mod) return ''
  return moduleToDomainMap().get(mod) || ''
}

export function analyzeDomainUsage(/** @type {any} */ logs, options = /** @type {any} */ ({})) {
  const now = options.now || new Date()
  const windowDays = Number(options.windowDays ?? DOMAIN_USAGE_DEFAULTS.windowDays)
  const minSampleLogs = Number(options.minSampleLogs ?? DOMAIN_USAGE_DEFAULTS.minSampleLogs)
  const minDomainEvents = Number(options.minDomainEvents ?? DOMAIN_USAGE_DEFAULTS.minDomainEvents)
  const cutoff = cutoffMs(now, windowDays)
  const domains = usageDomains()
  const rows = new Map(domains.map(d => [d.id, {
    ...d,
    count: 0,
    lastSeenAt: '',
    actions: new Set(),
    sources: new Set()
  }]))
  let sampleSize = 0

  for (const log of Array.isArray(logs) ? logs : []) {
    const t = new Date(log && log.timestamp).getTime()
    if (Number.isNaN(t)) continue
    if (cutoff != null && t < cutoff) continue
    const id = domainIdForLog(log)
    if (!id) continue
    const row = rows.get(id)
    if (!row) continue
    sampleSize += 1
    row.count += Number(log.count) > 1 ? Number(log.count) : 1
    if (!row.lastSeenAt || String(log.timestamp) > row.lastSeenAt) row.lastSeenAt = String(log.timestamp)
    if (log.action) row.actions.add(String(log.action))
    if (log.source) row.sources.add(String(log.source))
  }

  const enoughData = sampleSize >= minSampleLogs
  const resultRows = [...rows.values()].map(row => {
    const freeze = enoughData && row.count < minDomainEvents
    const status = !enoughData
      ? 'insufficient-data'
      : row.count === 0
        ? 'unused'
        : row.count < minDomainEvents
          ? 'low'
          : 'active'
    return {
      id: row.id,
      label: row.label,
      route: row.route,
      collection: row.collection,
      aliases: row.aliases,
      count: row.count,
      lastSeenAt: row.lastSeenAt,
      actions: [...row.actions].sort(),
      sources: [...row.sources].sort(),
      status,
      freeze,
      recommendation: freeze ? 'freeze-additions' : 'keep-normal'
    }
  }).sort((a, b) => a.count - b.count || a.label.localeCompare(b.label, 'zh-Hans-CN'))

  return {
    windowDays,
    minSampleLogs,
    minDomainEvents,
    sampleSize,
    enoughData,
    freezeIds: resultRows.filter(r => r.freeze).map(r => r.id),
    domains: resultRows
  }
}
