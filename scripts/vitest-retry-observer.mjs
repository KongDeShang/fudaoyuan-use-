/**
 * vitest 自定义 reporter（V-4）：观测「靠 retry 才通过」的用例。
 *
 * 背景：vite.config.mjs 里 `retry: 1` 会静默吸收偶发失败——用例第一次挂了、
 * 第二次过了，整条流水线依然全绿，flaky 永远不进任何台账。这里在每次
 * 测试运行结束时收集 retryCount > 0 的用例，写进 `tests/report/flaky-retries.txt`；
 * scripts/check-flaky-retries.mjs 在发布门禁里校验该文件必须为空。
 *
 * reporter 视角结构说明（vitest 3.x，onTestRunEnd(testModules)）：
 *   TestModule = { moduleId(文件路径), children: [suite|test, ...] }
 *   test 节点的重试计数在 TestDiagnostic 上，经 node.diagnostic() 获取。
 *
 * 用法：由 vite.config.mjs 的 test.reporters 注册（default + 本文件路径），
 * 无需单独调用。
 */

import { writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'tests', 'report', 'flaky-retries.txt')

/** @param {any} node @returns {{ name: string, retryCount: number }[]} */
function collectFrom(node) {
  const hits = []
  if (!node) return hits
  if (node.type === 'test') {
    const diag = typeof node.diagnostic === 'function' ? node.diagnostic() : null
    const retryCount = Number(diag && diag.retryCount) || 0
    if (retryCount > 0) hits.push({ name: String(node.name || ''), retryCount })
  }
  for (const c of node.children || []) hits.push(...collectFrom(c))
  return hits
}

/** vitest 3.x 对自定义 reporter 做 `new Reporter()`，必须是类导出。 */
export default class RetryObserver {
  /** @param {any[]} testModules */
  onTestRunEnd(testModules) {
    const hits = []
    for (const m of testModules || []) {
      const file = String(m.moduleId || '').split(/[\\/]/).join('/')
      for (const child of m.children || []) {
        for (const h of collectFrom(child)) hits.push({ file, ...h })
      }
    }
    mkdirSync(dirname(OUT), { recursive: true })
    const lines = hits.map((h) => `${h.file} | ${h.name} | retry x${h.retryCount}`)
    writeFileSync(OUT, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8')
    if (lines.length) {
      console.warn(`[retry-observer] ${lines.length} 个用例靠 retry 才通过，已写入 ${OUT}`)
    }
  }
}
