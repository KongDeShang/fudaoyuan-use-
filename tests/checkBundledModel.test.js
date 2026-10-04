import { describe, it, expect, afterEach } from 'vitest'
import { execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { TIERS } from '../src/main/llm/ModelRegistry.js'

/**
 * 离线包构建前置检查（scripts/check-bundled-model.js）。
 *
 * 这个脚本防的是一种**静默失败**：resources/models 不在 git 里，
 * 干净仓库上打出来的"离线包"没有模型，而安装、启动、界面全都正常 ——
 * 只有用户在离线机器上打开「本地模型」页才发现一个档位都用不了。
 * 所以它的每一条红灯都值得钉住：缺文件、体积不对、文件名不认识，
 * 都必须以非零退出码结束（退出码是构建脚本唯一看得懂的语言）。
 *
 * 用 EDU_MODELS_DIR 把检查指向临时目录，不去搬动那 470MB 真文件。
 */

const SCRIPT = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'scripts/check-bundled-model.js')
const REAL_MODELS = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'resources/models')

const tmpDirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-modelcheck-'))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/** 跑脚本，返回 { code, out }（不抛异常，退出码自己看） */
function run(dir) {
  try {
    const out = execFileSync(process.execPath, [SCRIPT, '--quiet'], {
      encoding: 'utf-8',
      env: { ...process.env, EDU_MODELS_DIR: dir },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    return { code: 0, out }
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` }
  }
}

describe('check:model 的红灯', () => {
  it('一个模型都没有 → 失败，并说清该把哪个文件放到哪里', () => {
    const r = run(tmpDir())
    expect(r.code).toBe(1)
    expect(r.out).toContain('一个 .gguf 都没有')
    expect(r.out).toContain(TIERS[0].file)
    // 必须给出"只想打在线包"的出路，否则用户只会以为是脚本坏了
    expect(r.out).toContain('electron:build:online')
  })

  it('体积不对（下载中断的半个文件）→ 失败，并把两个字节数都打出来', () => {
    const dir = tmpDir()
    fs.mkdirSync(path.join(dir, TIERS[0].id), { recursive: true })
    fs.writeFileSync(path.join(dir, TIERS[0].id, TIERS[0].file), 'half')
    const r = run(dir)
    expect(r.code).toBe(1)
    expect(r.out).toContain('体积不对')
    expect(r.out).toContain(String(TIERS[0].sizeBytes))
  })

  it('文件名不在档位表里 → 失败（打了包也永远不会被加载）', () => {
    const dir = tmpDir()
    fs.mkdirSync(path.join(dir, 'light'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'light', 'qwen2.5-0.5B-Q4_K_M.gguf'), 'x')
    const r = run(dir)
    expect(r.code).toBe(1)
    expect(r.out).toContain('不在档位表里')
  })
})

describe('check:model 的绿灯', () => {
  // 真模型不在 git 里，干净仓库上跳过（而不是造一个假的：造假的等于把这条判据测没了）
  const real = path.join(REAL_MODELS, TIERS[0].id, TIERS[0].file)
  const hasReal = fs.existsSync(real)

  it.skipIf(!hasReal)('随包模型在位且哈希与内置清单一致 → 通过', () => {
    const r = run(REAL_MODELS)
    expect(r.code).toBe(0)
  }, 60000)
})
