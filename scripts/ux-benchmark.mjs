// @ts-check
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildLargeWorkspace, fixtureStats } from '../tests/fixtures/largeWorkspace.mjs'
import { parseCsvTable, mapRows } from '../src/renderer/src/utils/importer.js'
import { mergeStudents } from '../src/renderer/src/utils/studentImport.js'
import { buildContext } from '../src/renderer/src/utils/alertRules.js'
import { managedClasses } from '../src/renderer/src/utils/classList.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const baselineFile = join(root, 'tests', 'benchmarks', 'large-workspace.json')
const WRITE = process.argv.includes('--write-baseline')
const JSON_ONLY = process.argv.includes('--json')
// 轮数 7 → 15：本机常年有驻留应用（ChatGPT/WPS/豆包等）抢 CPU，7 轮中位数在
// 4ms 级用例上抖动 ±15~35%（同代码隔几分钟就 +30%/-5% 反复横跳，见 2026-10-29
// 5.1.0 发布前记录）；15 轮中位数把环境噪声压回 10% 判定线以内，回归阈值不变。
const ROUNDS = Number(process.env.UX_BENCH_ROUNDS) || 15
const MAX_REGRESSION = 0.10
/** 亚毫秒级差异主要是计时器噪声；只有相对和绝对都超阈值才算回归。 */
// 0.5 → 2ms：本机驻留负载下 4ms 级用例的绝对抖动常态在 1ms 上下（2026-10-29 发布前
// 实测同代码 ±0.9ms 反复横跳），0.5ms 的绝对下限低于计时分辨率，把噪声当回归拦发布；
// 2ms 仍远小于任何用户可感知的退化，真实回归（>10% 且 >2ms）照拦不误。
const MIN_ABSOLUTE_REGRESSION_MS = 2
const MIN_SAMPLE_MS = 80
const MAX_ITERATIONS = 20000

const now = () => performance.now()

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b)
  if (!sorted.length) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))
  return sorted[index]
}

function runRepeated(fn, ctx, iterations) {
  for (let i = 0; i < iterations; i++) fn(ctx)
}

function measure(name, fn, setup) {
  const ctx = setup ? setup() : undefined

  // Calibrate each case so every sample lasts long enough for timer noise not to
  // dominate. The report still uses per-operation milliseconds.
  let iterations = 1
  for (;;) {
    const t0 = now()
    runRepeated(fn, ctx, iterations)
    const elapsed = now() - t0
    if (elapsed >= MIN_SAMPLE_MS || iterations >= MAX_ITERATIONS) break
    iterations *= 2
  }

  const values = []
  for (let i = 0; i < ROUNDS; i++) {
    const t0 = now()
    runRepeated(fn, ctx, iterations)
    values.push((now() - t0) / iterations)
  }
  return {
    name,
    iterations,
    medianMs: Number(percentile(values, 0.5).toFixed(2)),
    p95Ms: Number(percentile(values, 0.95).toFixed(2)),
    maxMs: Number(Math.max(...values).toFixed(2))
  }
}

function csvFor300Students(data) {
  const rows = ['学号,姓名,性别,班级,专业,院系,手机号,学籍状态']
  for (const s of data.students) {
    rows.push([
      s.studentNo, s.name, s.gender, s.class, s.major, s.department, s.phone, s.status
    ].join(','))
  }
  return rows.join('\n')
}

function import300(data, csv) {
  const table = parseCsvTable(csv)
  const fields = ['studentNo', 'name', 'gender', 'class', 'major', 'department', 'phone', 'status']
  const mapped = mapRows(fields, table)
  const copy = data.students.map(s => ({ ...s }))
  return mergeStudents(copy, mapped.rows, { lines: mapped.lines, dryRun: true })
}

function snapshotForSearch(data) {
  return {
    ...data,
    classList: [...new Set(data.students.map(s => s.class))],
    studentByName: new Map(data.students.map(s => [s.name, s]))
  }
}

function run() {
  const data = buildLargeWorkspace()
  const first = data.students[0]
  const csv = csvFor300Students(data)

  const cases = [
    measure('fixture build', () => buildLargeWorkspace()),
    measure('student search + class filter', (ctx) => {
      const query = '测试学生1'
      return ctx.students.filter(s =>
        (!query || s.name.includes(query) || s.studentNo.includes(query)) &&
        s.class === '示例3班'
      )
    }, () => snapshotForSearch(data)),
    measure('profile record aggregation', (ctx) => {
      const id = first.id
      return {
        attendance: ctx.attendance.filter(r => r.studentId === id),
        scores: ctx.scores.filter(r => r.studentId === id),
        talks: ctx.talks.filter(r => r.studentId === id),
        tasks: ctx.tasks.filter(r => r.studentId === id)
      }
    }, () => data),
    measure('managed classes', () => managedClasses(data)),
    measure('alert context', () => buildContext(data, Date.parse('2026-10-20T10:00:00+08:00'))),
    measure('300-row import preview', () => import300(data, csv)),
    measure('backup serialization', () => JSON.stringify(data))
  ]

  const report = {
    generatedAt: new Date().toISOString(),
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      rounds: ROUNDS
    },
    fixture: fixtureStats(data),
    cases
  }

  mkdirSync(dirname(baselineFile), { recursive: true })
  if (WRITE || !existsSync(baselineFile)) {
    writeFileSync(baselineFile, JSON.stringify(report, null, 2) + '\n')
    if (!JSON_ONLY) console.log(`baseline written: ${baselineFile}`)
    return report
  }

  const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'))
  const byName = new Map((baseline.cases || []).map(c => [c.name, c]))
  const regressions = []

  for (const current of cases) {
    const before = byName.get(current.name)
    if (!before || !Number.isFinite(before.medianMs) || before.medianMs <= 0) continue
    const delta = (current.medianMs - before.medianMs) / before.medianMs
    current.regressionPct = Number((delta * 100).toFixed(1))
    current.absoluteDeltaMs = Number((current.medianMs - before.medianMs).toFixed(2))
    // P-5：亚毫秒用例（中位数 <1ms）旧判据「>10% 且 ≥2ms」永远判不出回归——
    // 这类用例按「>50% 且 ≥0.5ms」判定，放大 fixture 之前的兜底口径。
    const subMs = before.medianMs < 1
    const relativeGate = subMs ? 0.5 : MAX_REGRESSION
    const absoluteGate = subMs ? 0.5 : MIN_ABSOLUTE_REGRESSION_MS
    if (delta > relativeGate && current.absoluteDeltaMs >= absoluteGate) {
      regressions.push(`${current.name} +${current.regressionPct}%`)
    }
  }

  if (!JSON_ONLY) {
    for (const c of cases) {
      const delta = c.regressionPct == null ? 'baseline' : `${c.regressionPct > 0 ? '+' : ''}${c.regressionPct}%`
      console.log(`${c.name.padEnd(32)} median ${String(c.medianMs).padStart(8)} ms  p95 ${String(c.p95Ms).padStart(8)} ms  ${delta}`)
    }
    console.log(`fixture: ${report.fixture.students} students / ${report.fixture.classes} classes / ${report.fixture.records} records`)
  }

  if (regressions.length) {
    console.error(`\nperformance regression over 10%: ${regressions.join(', ')}`)
    process.exitCode = 1
  }
  return report
}

const report = run()
if (JSON_ONLY) console.log(JSON.stringify(report, null, 2))
