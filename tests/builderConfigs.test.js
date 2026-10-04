import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import yaml from 'js-yaml'

/**
 * 两份打包配置必须"只差三处"。
 *
 * electron-builder.yml（离线，带 470MB 模型）与 electron-builder.online.yml（在线）
 * 是**刻意的两份独立配置**，不能 extends（extraResources 合并走数组拼接，"少写"
 * 等于"没删"，详见文件顶部注释）。代价就是内容大量重复，而"改一处忘了另一处"
 * 造成的偏差往往不是构建报错，而是**悄悄生效的差异**：在线包莫名带上了模型、
 * 或者离线包少了某条 node_modules 剪枝。
 *
 * 所以把这条约定变成测试：解析两份 YAML，逐键比对，只允许 directories.output、
 * extraResources、win.artifactName 三处不同。将来有人往其中一份里加了新键，
 * 这条测试会失败并直接告诉他"另一份也得加"。
 */

const ROOT = path.resolve(__dirname, '..')
const load = (f) => yaml.load(fs.readFileSync(path.join(ROOT, f), 'utf-8'))

/** 拍平成 "a.b.c" → 值，便于逐键比对（并给出指得出位置的差异） */
function flatten(obj, prefix = '') {
  const out = {}
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flatten(v, key))
    else out[key] = v
  }
  return out
}

const ALLOWED_DIFFS = new Set(['directories.output', 'extraResources', 'win.artifactName'])

describe('离线包 / 在线包两份配置', () => {
  it('差异**只有**约定的三处（output / extraResources / artifactName）', () => {
    const a = flatten(load('electron-builder.yml'))
    const b = flatten(load('electron-builder.online.yml'))
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    const diffs = [...keys].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    expect(diffs.sort()).toEqual([...ALLOWED_DIFFS].sort())
  })

  it('在线包确实不带模型（extraResources 的缺失就是它的全部含义）', () => {
    expect(load('electron-builder.online.yml').extraResources).toBeUndefined()
    const off = load('electron-builder.yml').extraResources
    expect(JSON.stringify(off)).toContain('models')
  })

  it('两份都不打包 devDependencies 之外的意外内容，且引擎随包（在线包也要有 node-llama-cpp）', () => {
    for (const f of ['electron-builder.yml', 'electron-builder.online.yml']) {
      const cfg = load(f)
      expect(cfg.asar, f).toBe(true)
      // 原生二进制必须解出来，否则 require 不到 .node
      expect(JSON.stringify(cfg.asarUnpack), f).toContain('node-llama-cpp')
      // 平台不对的预编译二进制要剪掉（体积与杀软扫描）
      expect(JSON.stringify(cfg.files), f).toContain('!node_modules/@node-llama-cpp/win-arm64/**')
      // win-x64-vulkan 不能剪：它就是本机实际走的推理后端
      expect(JSON.stringify(cfg.files), f).not.toContain('win-x64-vulkan')
    }
  })

  it('保险丝两份都关掉那三条"本机可被利用"的开关', () => {
    for (const f of ['electron-builder.yml', 'electron-builder.online.yml']) {
      const fuses = load(f).electronFuses
      expect(fuses, f).toMatchObject({
        runAsNode: false,
        enableNodeOptionsEnvironmentVariable: false,
        enableNodeCliInspectArguments: false
      })
    }
  })

  it('appId / productName 相同 —— 它们是二选一的两个形态，不是两个能并存的软件', () => {
    const a = load('electron-builder.yml')
    const b = load('electron-builder.online.yml')
    expect(a.appId).toBe(b.appId)
    expect(a.productName).toBe(b.productName)
  })
})

/**
 * 批次五 · 7a：卸载不许删数据。
 *
 * 「卸载重装丢数据」是用户最在意的那类故障，而它的开关就一个键：
 * NSIS 的 `deleteAppDataOnUninstall`。它的默认值是 false —— 也就是说
 * 这一节测的**不是"值是 false"**（不写也是 false），而是"它被显式写下来了"。
 * 默认值不会被任何人注意到，也就随时可能被某个升级、某个模板改动翻过去；
 * 而写进配置、再有这条测试钉住，翻它就得先改一个叫这个名字的测试。
 */
describe('卸载不删用户数据（批次五 · 7a）', () => {
  const CONFIGS = ['electron-builder.yml', 'electron-builder.online.yml']

  it('两份配置都**显式**关掉了"卸载时删除应用数据"', () => {
    for (const f of CONFIGS) {
      const nsis = load(f).nsis || {}
      expect(Object.prototype.hasOwnProperty.call(nsis, 'deleteAppDataOnUninstall'), `${f} 没有写这个键`).toBe(true)
      expect(nsis.deleteAppDataOnUninstall, f).toBe(false)
    }
  })

  it('装完直接启动：首次启动该做的事（建库、检测旧数据）在安装向导结束时就发生', () => {
    for (const f of CONFIGS) expect(load(f).nsis.runAfterFinish, f).toBe(true)
  })

  it('装到用户目录（perMachine:false）且允许改路径 —— 数据与程序都不进 Program Files', () => {
    for (const f of CONFIGS) {
      const nsis = load(f).nsis
      expect(nsis.oneClick, f).toBe(false)
      expect(nsis.perMachine, f).toBe(false)
      expect(nsis.allowToChangeInstallationDirectory, f).toBe(true)
    }
  })
})
