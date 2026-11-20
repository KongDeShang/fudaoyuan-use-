#!/usr/bin/env node
/**
 * 班内协作同步的自动化预检（track ④ · 发布后补证物料）。
 *
 * 双机真机演练（docs/operations/cadre-collab-two-machine-checklist.md）必须由
 * 人在两台真机上走完；但「代码层会不会改坏同步」可以在发布前用这一份脚本钉住：
 *   ① 同步协议/日志/存储/发现/服务端等纯逻辑单测（默认 edition）；
 *   ② 班委端组件层（cadreCollab / cadreSingleClass / cadreOnboarding，需
 *      EDU_APP_EDITION=cadre）。
 * 任一失败 exit(1)。与 `precheck:upgrade`（升级演练）配合，把真机清单之外的
 * 能自动化的部分全部自动化。
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const VITEST = path.join(root, 'node_modules', 'vitest', 'vitest.mjs')

// 纯逻辑/集成（默认 edition，node 环境）
const SYNC_UNIT = [
  'tests/syncProtocol.test.js',
  'tests/syncJournal.test.js',
  'tests/syncStore.test.js',
  'tests/syncClient.test.js',
  'tests/syncCrypto.test.js',
  'tests/syncDiscovery.test.js',
  'tests/syncDiscoveryLan.test.js',
  'tests/syncServer.test.js',
  'tests/syncManifest.test.js',
  'tests/cadreSync.test.js',
  'tests/cadreSyncCycle.test.js',
  'tests/cadreSyncV2.integration.test.js',
  'tests/mutationSyncPrune.test.js',
  'tests/syncStatusSignal.test.js',
  'tests/attachmentSyncPlan.test.js',
  'tests/cadreBackgroundSync.test.js',
  'tests/cadreIdentity.test.js',
  'tests/cadreWorkspace.test.js',
  'tests/cadrePermanentBinding.test.js'
]
// 班委端组件层（需要 cadre edition 构建上下文）
const CADRE_COMPONENTS = [
  'tests/components/cadreCollab.test.js',
  'tests/components/cadreSingleClass.test.js',
  'tests/components/cadreOnboarding.test.js'
]

/**
 * @param {string} label
 * @param {string[]} files
 * @param {Record<string,string>} [env]
 */
function run(label, files, env) {
  console.log(`\n[precheck-sync] ${label}（${files.length} 个文件）`)
  const r = spawnSync(
    process.execPath,
    [VITEST, 'run', ...files, '--reporter=dot'],
    { cwd: root, env: { ...process.env, ...(env || {}) }, stdio: 'inherit' }
  )
  if (r.status !== 0) {
    console.error(`[precheck-sync] 失败：${label}`)
    process.exit(r.status == null ? 1 : r.status)
  }
}

run('同步协议与集成单测（默认 edition）', SYNC_UNIT)
run('班委端组件层（cadre edition）', CADRE_COMPONENTS, { EDU_APP_EDITION: 'cadre' })
console.log('\n[precheck-sync] 全部通过')
