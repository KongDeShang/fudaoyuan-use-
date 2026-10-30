import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { resolveUpdateRoute, routeMatches, UNIFIED_CHANNEL } from '../src/main/updateRoute.js'

const require = createRequire(import.meta.url)
const { createUpdateController, compareVersions } = require('../src/main/autoUpdater.js')

function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-route-'))
  return d
}

/** 假 updater：记录 setFeedURL 与 channel，能 fire 事件。 */
function fakeUpdater() {
  const handlers = new Map()
  return {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    feedUrl: null,
    channel: 'latest',
    setFeedURL(u) { this.feedUrl = u },
    on(ev, fn) { handlers.set(ev, [...(handlers.get(ev) || []), fn]) },
    removeAllListeners() { handlers.clear() },
    fire(ev, payload) { for (const fn of handlers.get(ev) || []) fn(payload) },
    async checkForUpdates() { this.fire('checking-for-update') },
    async downloadUpdate() {},
    quitAndInstall() { this.installed = true }
  }
}

describe('updateRoute · 按安装形态与角色路由更新源（5.3.1）', () => {
  it('统一包机器（edition.json 存在）永远走统一包 feed，无论角色', () => {
    const cadre = resolveUpdateRoute({ edition: 'cadre', unifiedMarker: true })
    expect(cadre.kind).toBe('unified')
    expect(cadre.url).toContain('/fudaoyuan-releases/')
    expect(cadre.channel).toBe(UNIFIED_CHANNEL)
    expect(cadre.expectedFile).toBe('edu-workbench-unified-setup.exe')
    const counselor = resolveUpdateRoute({ edition: 'counselor', unifiedMarker: true })
    expect(counselor.url).toBe(cadre.url)
    expect(counselor.channel).toBe(cadre.channel)
  })

  it('独立班委包只走班委仓库；独立辅导员包只走辅导员仓库', () => {
    const cadre = resolveUpdateRoute({ edition: 'cadre', unifiedMarker: false })
    expect(cadre.kind).toBe('cadre')
    expect(cadre.url).toContain('fudaoyuan-cadre-releases')
    expect(cadre.channel).toBe('latest')
    const counselor = resolveUpdateRoute({ edition: 'counselor', unifiedMarker: false })
    expect(counselor.kind).toBe('counselor')
    expect(counselor.url).toContain('/fudaoyuan-releases/')
  })

  it('routeMatches 拒绝班委连辅导员仓库、统一包走普通频道', () => {
    const cadre = resolveUpdateRoute({ edition: 'cadre', unifiedMarker: false })
    expect(routeMatches(cadre, { url: cadre.url, channel: 'latest' })).toBe(true)
    expect(routeMatches(cadre, { url: 'https://gh-proxy.com/https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/', channel: 'latest' })).toBe(false)
    const unified = resolveUpdateRoute({ edition: 'cadre', unifiedMarker: true })
    expect(routeMatches(unified, { url: unified.url, channel: UNIFIED_CHANNEL })).toBe(true)
    expect(routeMatches(unified, { url: unified.url, channel: 'latest' })).toBe(false)
  })

  it('不匹配的 editionRoute 直接变成 route-mismatch，不检查、不下载', async () => {
    const resources = tmpDir()
    fs.writeFileSync(path.join(resources, 'app-update.yml'), 'provider: generic\nurl: https://example.invalid/updates\n')
    const updater = fakeUpdater()
    const controller = createUpdateController({
      updater,
      currentVersion: '5.3.0',
      resourcesPath: resources,
      isPackaged: true,
      userDataDir: tmpDir(),
      editionRoute: { kind: 'cadre', url: 'https://gh-proxy.com/https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/', channel: 'latest' }
    })
    const state = controller.getState()
    expect(state.source.ok).toBe(false)
    expect(state.source.reason).toBe('route-mismatch')
    const r = await controller.check({ manual: true })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('route-mismatch')
  })
})

describe('updateRouting · 控制器行为（5.3.1）', () => {
  function resourcesDir() {
    const d = tmpDir()
    fs.writeFileSync(path.join(d, 'app-update.yml'), 'provider: generic\nurl: https://example.invalid/updates\n')
    return d
  }

  it('有 editionRoute 时 setFeedURL 用路由地址并设置频道', () => {
    const updater = fakeUpdater()
    createUpdateController({
      updater,
      currentVersion: '5.3.0',
      resourcesPath: resourcesDir(),
      isPackaged: true,
      userDataDir: tmpDir(),
      editionRoute: { kind: 'cadre', url: 'https://gh-proxy.com/https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/latest/download/', channel: 'latest' }
    })
    expect(updater.feedUrl.url).toContain('fudaoyuan-cadre-releases')
  })

  it('更新源给出更旧版本时拒绝：不下载、不安装', async () => {
    const updater = fakeUpdater()
    const states = []
    const controller = createUpdateController({
      updater,
      currentVersion: '5.3.0',
      resourcesPath: resourcesDir(),
      isPackaged: true,
      userDataDir: tmpDir(),
      emit: (s) => states.push(s),
      editionRoute: { kind: 'counselor', url: 'https://gh-proxy.com/https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/', channel: 'latest' }
    })
    updater.fire('update-available', { version: '5.2.0' })
    const state = controller.getState()
    expect(state.status).toBe('error')
    expect(state.error).toMatch(/更旧/)
    expect(updater.autoDownload).toBe(false)
    expect(states.some((s) => s.status === 'error')).toBe(true)
  })

  it('统一包路由把 channel 设成 latest-unified（同一仓库的独立 feed）', () => {
    const updater = fakeUpdater()
    createUpdateController({
      updater,
      currentVersion: '5.3.0',
      resourcesPath: resourcesDir(),
      isPackaged: true,
      userDataDir: tmpDir(),
      editionRoute: { kind: 'unified', url: 'https://gh-proxy.com/https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/', channel: 'latest-unified' }
    })
    expect(updater.feedUrl.url).toContain('/fudaoyuan-releases/')
    expect(updater.channel).toBe('latest-unified')
  })
})

describe('compareVersions', () => {
  it('数字三元组比较', () => {
    expect(compareVersions('5.3.1', '5.3.0')).toBe(1)
    expect(compareVersions('5.2.0', '5.3.0')).toBe(-1)
    expect(compareVersions('5.3.0', '5.3.0')).toBe(0)
    expect(compareVersions('5.3', '5.2.9')).toBe(1)
    expect(compareVersions('abc', '5.0.0')).toBe(0)
  })
})
