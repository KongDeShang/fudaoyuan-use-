/**
 * 把当前提交号烘焙进 resources/git-head.json（B5-2）。
 *
 * 打包产物没有 .git，崩溃报告 / 诊断包要把问题定位到「版本 + 提交」，
 * 只能靠构建期写死的这份文件。electron-builder 的 extraResources 把它
 * 带进安装目录，运行时由 src/main/gitHead.js 读取。
 *
 * 调用：node scripts/write-git-head.mjs
 * 失败不中止构建（拿不到提交号就写空串），因为这只影响可诊断性、不影响产物可用性。
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const resourcesDir = path.join(root, 'resources')

let gitHead = ''
try {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 5000
  })
  if (r.status === 0) gitHead = (r.stdout || '').trim()
} catch (_) {}

fs.mkdirSync(resourcesDir, { recursive: true })
fs.writeFileSync(
  path.join(resourcesDir, 'git-head.json'),
  JSON.stringify({ gitHead, buildAt: new Date().toISOString() }, null, 2) + '\n',
  'utf8'
)
console.log(`git-head.json 已写入：${gitHead ? gitHead.slice(0, 12) : '（未取到提交号）'}`)
