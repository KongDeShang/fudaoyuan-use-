#!/usr/bin/env node
/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * AI 对话基线/回归评测器（v2.7.0 · P0）。
 *
 * 用法：
 *   npm run ai:eval
 *   npm run ai:eval -- --json
 *   npm run ai:eval:baseline
 *
 * P0 只跑单轮核心集。多轮脚本、真实模型档位和人工测评由后续批次接入；
 * 但路径、字段、严重度和报告格式现在先定下来，后面只扩展，不另起一套。
 */

import {
  formatAiEvalMarkdown,
  formatFullAiEvalMarkdown,
  gitHead,
  packageVersion,
  runAiEval,
  runFullAiEval,
  writeAiEvalBaseline,
  writeFullAiEvalBaseline
} from './ai-eval-lib.mjs'

function main() {
  const args = process.argv.slice(2)
  const full = args.includes('--full')
  if (full) {
    const report = runFullAiEval()
    const meta = { version: packageVersion(), commit: gitHead() }
    if (args.includes('--write-baseline')) {
      console.log(JSON.stringify(writeFullAiEvalBaseline(report), null, 2))
      return
    }
    if (args.includes('--json')) {
      console.log(JSON.stringify(report, null, 2))
      return
    }
    console.log(formatFullAiEvalMarkdown(report, meta))
    return
  }
  const report = runAiEval()
  const meta = { version: packageVersion(), commit: gitHead() }
  if (args.includes('--write-baseline')) {
    const saved = writeAiEvalBaseline(report)
    console.log(JSON.stringify(saved, null, 2))
    return
  }
  if (args.includes('--json')) {
    console.log(JSON.stringify(report, null, 2))
    return
  }
  console.log(formatAiEvalMarkdown(report, meta))
  // A-2：数字正确率与出处率低于基线直接失败（发布门禁）。
  const s = report.summary
  if (s.numericAccuracy < 100 || s.sourceCoverage < 40) {
    console.error(`\n[ai:eval] 未达标：数字正确 ${s.numericAccuracy}%（要求 100）· 出处覆盖 ${s.sourceCoverage}%（要求 ≥40）`)
    process.exitCode = 1
  }
}

main()
