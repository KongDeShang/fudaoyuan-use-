#!/usr/bin/env node
/**
 * O10 数据存储基准：10000 条成绩 + 300 名学生。
 *
 * 用法：
 *   npm run bench:data
 *   npm run bench:data -- --update
 *
 * 记录 full save / dirty save / load 的 P50（回归判据）与 P95（只报告，见下）；
 * P50 超过基线 20% 失败。
 *
 * 2026-12-03（审查 P1-1）：
 *   · 采样补 P95。此前只有 P50 —— 用 P50 去论证"P95 远低于阈值"是证据错位；
 *     P95 先入库只报告，等积累两轮后再议是否设门禁。
 *   · 造数从 3 个集合扩到**全部 44 个集合**（清单抄自 utils/backup.js 的
 *     BACKUP_COLLECTIONS/BACKUP_OBJECTS，40 个数组 + 5 对象，与 SNAPSHOT_REFS 一致）。
 *     此前只测 3 个集合、直调 idb.js，证明不了"应用能支撑 10 万级业务数据"。
 *     分布按真实使用量级：scores 主集合吃满 SCALE，attendance/zongce 按比例，
 *     其余集合给小样本（真实库里它们本来就不是大头）。
 */
import 'fake-indexeddb/auto'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { idbDelete, idbLoad, idbSave } from '../src/renderer/src/stores/persistence/idb.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = join(ROOT, 'tests', 'benchmarks', 'storage.json')
const SCALE_BASELINE = join(ROOT, 'tests', 'benchmarks', 'storage-100k.json')
const UPDATE = process.argv.includes('--update')
// 十万级基准：--scale 100000（P3-4 数据库 revisit 的入场券，不进 CI 常规门禁）
const SCALE = Number(process.argv.includes('--scale')
  ? (process.argv[process.argv.indexOf('--scale') + 1] || '100000')
  : '10000')

/** 全部持久化集合（来源：utils/backup.js BACKUP_COLLECTIONS + BACKUP_OBJECTS）。 */
const ARRAY_COLLECTIONS = [
  'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
  'warnhelp', 'courses', 'scores', 'zongce', 'timetable', 'finance', 'honor', 'comp', 'comp_awards',
  'party', 'org', 'focus', 'psych', 'meeting', 'safety', 'comp_works', 'alumni',
  'tasks', 'talks', 'node',
  'graduate', 'policy', 'feedSources', 'feedItems',
  'logs', 'conversations', 'drafts', 'workSummaries', 'attachments', 'reviewRounds', 'partyMeetings', 'majorScores'
]
const OBJECT_COLLECTIONS = ['settings', 'custom', 'seatPlan', 'syncState', 'cryptoVault']

/** 每个集合的造数规模（相对 SCALE 的比例；0 = 只造空数组）。 */
const SIZE_PLAN = {
  students: { each: 300, fixed: 300 },
  attendance: { each: Math.round(SCALE / 3) },
  zongce: { each: Math.round(SCALE / 10) },
  scores: { each: SCALE },
  logs: { each: 800 },
  conversations: { each: 60 },
  talks: { each: 300 },
  psych: { each: 200 },
  discipline: { each: 150 },
  finance: { each: 120 },
  dorm: { each: 300 },
  timetable: { each: 100 }
}
const sizeOf = (name) => {
  const plan = SIZE_PLAN[name]
  if (!plan) return 10
  return plan.each != null ? plan.each : (plan.fixed || 10)
}

function makeData() {
  const students = Array.from({ length: 300 }, (_, i) => ({
    id: 's' + i, name: '学生' + i, studentNo: '2024' + String(i).padStart(4, '0'), class: '计算机' + (i % 10 + 1) + '班'
  }))
  const data = { settings: { school: '石家庄铁道大学' }, custom: {}, seatPlan: {}, cryptoVault: null }
  for (const name of ARRAY_COLLECTIONS) {
    const count = sizeOf(name)
    data[name] = Array.from({ length: count }, (_, i) => ({
      id: `${name}-${i}`,
      studentName: '学生' + (i % 300),
      studentId: 's' + (i % 300),
      note: `${name} 记录 ${i}`,
      score: 40 + (i % 61),
      createdAt: '2026-10-01'
    }))
  }
  data.students = students
  data.scores = data.scores.slice(0, SCALE)
  data.syncState = { schemaVersion: 1, changes: [], outbox: [], seenOperationIds: [], seq: 0 }
  return data
}

/**
 * 9 次采样取 P50 与 P95。9 次中位数把本机驻留应用（ChatGPT/WPS/豆包等）的
 * 秒级 CPU 抖动摊平（2026-10-29 发布前同代码 7.8ms/6.4ms 反复横跳的教训）；
 * 9 个样本的 P95 = 最大值，先入库只报告不设门禁。
 */
async function measure(fn) {
  const samples = []
  for (let i = 0; i < 9; i++) {
    const t = performance.now()
    await fn()
    samples.push(performance.now() - t)
  }
  samples.sort((a, b) => a - b)
  const round = (v) => Math.round(v * 10) / 10
  return { p50: round(samples[4]), p95: round(samples[Math.ceil(samples.length * 0.95) - 1]) }
}

async function main() {
  await idbDelete()
  const data = makeData()
  const parts = [...ARRAY_COLLECTIONS, ...OBJECT_COLLECTIONS]
  const fullSave = await measure(() => idbSave(data, parts))
  const dirtySave = await measure(() => {
    data.scores[0].score = 99
    return idbSave(data, ['scores'])
  })
  const load = await measure(() => idbLoad())
  // 装载之后立刻取一次堆占用：这是「十万级数据常住内存」的量级，给内存预算一个
  // 可入库的参照。只报告、不设硬门禁 —— 堆占用随 Node 版本与 GC 时机波动，
  // 硬门禁会让自托管 runner 误红（延迟门禁那三列才是稳定的回归信号）。
  const heapUsedMb = Math.round((process.memoryUsage().heapUsed / 1024 / 1024) * 10) / 10
  const totalRecords = ARRAY_COLLECTIONS.reduce((sum, name) => sum + (Array.isArray(data[name]) ? data[name].length : 0), 0)
  const current = {
    fullSave: fullSave.p50, fullSaveP95: fullSave.p95,
    dirtySave: dirtySave.p50, dirtySaveP95: dirtySave.p95,
    load: load.p50, loadP95: load.p95,
    heapUsedMb,
    records: data.scores.length, students: data.students.length,
    totalRecords,
    collections: parts.length,
    node: process.versions.node,
    measuredAt: new Date().toISOString()
  }
  console.log(JSON.stringify(current, null, 2))
  const baselineFile = SCALE >= 100000 ? SCALE_BASELINE : BASELINE
  if (UPDATE || !existsSync(baselineFile)) {
    mkdirSync(dirname(baselineFile), { recursive: true })
    writeFileSync(baselineFile, JSON.stringify(current, null, 2) + '\n')
    console.log('基线已写入', baselineFile)
    return
  }
  const base = JSON.parse(readFileSync(baselineFile, 'utf8'))
  let failed = false
  for (const key of ['fullSave', 'dirtySave', 'load']) {
    const limit = Number(base[key]) * 1.2
    // 相对 20% 之外再要 1.5ms 绝对增量才判回归：6~9ms 级用例在驻留负载下的
    // 绝对抖动常态 ~1.2ms，单看相对会把噪声当回归（同代码 7.8ms/6.4ms 横跳）。
    if (Number(current[key]) > limit && Number(current[key]) - Number(base[key]) > 1.5) {
      failed = true
      console.error(`✗ ${key}: ${current[key]}ms 超过基线 ${base[key]}ms 的 120%`)
    }
  }
  if (failed) process.exit(1)
  console.log('✓ 存储基准在基线 120% 以内')
}

main().catch((e) => { console.error(e); process.exit(1) })
