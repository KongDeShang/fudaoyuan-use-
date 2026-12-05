import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const edition = String(process.argv[2] || 'counselor')

// 第 3 位既可能是旧的 mode（dev/build），也可能是直接透传给 vite 的参数，
// 例如 `npm run dev:cadre -- --host 127.0.0.1`。开发时让两个产品落在不同
// origin 上（localhost 与 127.0.0.1），浏览器存储才会各存一份 —— 否则同源
// 共用 localStorage/IndexedDB，班干部端首登写的 userName 会覆盖导员端。
const rest = process.argv.slice(3)
const hasMode = rest[0] === 'dev' || rest[0] === 'build'
const isBuild = rest[0] === 'build'
const passthrough = hasMode ? rest.slice(1) : rest

if (!['counselor', 'cadre'].includes(edition)) {
  console.error(`未知产品形态：${edition}`)
  process.exit(2)
}

const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const args = [viteBin]
if (isBuild) args.push('build')
args.push(...passthrough)

const result = spawnSync(process.execPath, args, {
  cwd: root,
  env: { ...process.env, EDU_APP_EDITION: edition },
  stdio: 'inherit'
})

process.exit(result.status == null ? 1 : result.status)
