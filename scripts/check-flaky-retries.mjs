#!/usr/bin/env node
/**
 * flaky 重试门禁（V-4 配套）。
 *
 * 读取 scripts/vitest-retry-observer.mjs 产出的 tests/report/flaky-retries.txt：
 *   · 文件不存在 → 说明 test:run 从未带着观测 reporter 跑过，直接失败；
 *   · 文件非空 → 有用例靠 retry 才通过，列出并失败；
 *   · 文件为空 → 通过。
 *
 * 挂在发布门禁（npm run check:release 链）与 CI release 路径。verify 串里的
 * test:run 已注册 reporter，因此本机 verify 后即可满足"存在且为空"。
 */

import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'tests', 'report', 'flaky-retries.txt')

if (!existsSync(OUT)) {
  console.error('[check-flaky-retries] 缺少 ' + OUT + '——test:run 未带 vitest-retry-observer reporter 跑过，拒绝放行。')
  console.error('[check-flaky-retries] 先在本机跑 npm run test:run（verify 串已包含）。')
  process.exit(1)
}

const lines = readFileSync(OUT, 'utf8').split(/\r?\n/).filter(Boolean)
if (lines.length) {
  console.error('[check-flaky-retries] ' + lines.length + ' 个用例靠 retry 才通过（flaky 根因必须修，不允许带病发布）：')
  for (const l of lines.slice(0, 20)) console.error('  · ' + l)
  process.exit(1)
}

console.log('[check-flaky-retries] 通过：本次运行无用例依赖 retry')
