import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const edition = String(process.argv[2] || 'counselor')
const mode = String(process.argv[3] || 'dev')

if (!['counselor', 'cadre'].includes(edition)) {
  console.error(`未知产品形态：${edition}`)
  process.exit(2)
}

const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const args = [viteBin]
if (mode === 'build') args.push('build')

const result = spawnSync(process.execPath, args, {
  cwd: root,
  env: { ...process.env, EDU_APP_EDITION: edition },
  stdio: 'inherit'
})

process.exit(result.status == null ? 1 : result.status)
