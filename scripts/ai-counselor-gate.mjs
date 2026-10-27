/**
 * A-6：辅导员模拟评测硬门禁（CI）。
 *
 * 只读运行，不写 docs/JSON（与 ai:counselor:eval 分开）。
 * 阈值：单轮路由 100%、失败原因 100%、多轮脚本 ≥ 99%。
 * 任一不达标 exit(1)，CI 失败。
 */
import { runCounselorEval1000 } from './ai-counselor-eval-lib.mjs'

const report = runCounselorEval1000()

const lines = [
  `单轮路由 ${report.route.accuracy}%`,
  `失败原因 ${report.failure.accuracy}%`,
  `多轮脚本 ${report.scripts.accuracy}%`,
  `语言：术语 ${report.language.engineeringTerms} · 空泛 ${report.language.genericFallbacks} · 多追问 ${report.language.multiQuestionAnswers}`
]

const problems = []
if (report.route.accuracy < 100) problems.push(`单轮路由 ${report.route.accuracy}% < 100%`)
if (report.failure.accuracy < 100) problems.push(`失败原因 ${report.failure.accuracy}% < 100%`)
if (report.scripts.accuracy < 99) problems.push(`多轮脚本 ${report.scripts.accuracy}% < 99%`)
if (report.language.engineeringTerms > 0) problems.push(`工程术语 ${report.language.engineeringTerms} 处`)
if (report.language.genericFallbacks > 0) problems.push(`空泛兜底 ${report.language.genericFallbacks} 处`)

console.log(lines.join('\n'))
if (problems.length) {
  console.error('\n[ai-counselor-gate] 未达标：')
  for (const p of problems) console.error('  - ' + p)
  for (const m of report.scripts.misses.slice(0, 10)) {
    console.error(`  miss: ${m.script} t${m.turn} 「${m.q}」 expected=${m.expected} actual=${m.actual}`)
  }
  process.exit(1)
}
console.log('[ai-counselor-gate] 达标')
