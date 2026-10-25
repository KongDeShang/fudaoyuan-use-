import { _electron as electron } from 'playwright'
import type { ElectronApplication, Page } from 'playwright'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Playwright 把 TS 转成 CJS，不能用 import.meta；__dirname 稳定指向 tests/e2e/fixtures。
const root = resolve(__dirname, '../../..')

export interface AppContext {
  app: ElectronApplication
  page: Page
  userData: string
  close: () => Promise<void>
}

/**
 * 启动真实 Electron：
 * - 临时 userData，不污染开发者数据；
 * - EDU_E2E=1：主进程跳过自动更新与托盘；
 * - lock.json onboarded=true：跳过首启引导（需要测引导的用例另行 seed）。
 */
export async function launchApp(options: { userData?: string, keepUserData?: boolean } = {}): Promise<AppContext> {
  const ownsUserData = !options.userData && !options.keepUserData
  const userData = options.userData || mkdtempSync(join(tmpdir(), 'edu-workbench-e2e-'))
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'lock.json'), JSON.stringify({ onboarded: true }))

  // DSH/终端环境可能带 ELECTRON_RUN_AS_NODE=1；Electron 会因此以 Node 模式启动。
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE

  const app = await electron.launch({
    args: ['.'],
    cwd: root,
    env: {
      ...env,
      EDU_E2E: '1',
      EDU_USER_DATA_DIR: userData,
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
    }
  })
  const page = await app.firstWindow()
  page.on('pageerror', (err) => console.log('[pageerror]', err.message))
  try {
    await page.waitForSelector('.app-container', { timeout: 30_000 })
  } catch (err) {
    console.log('[e2e] url after timeout:', page.url())
    console.log('[e2e] body:', (await page.content()).slice(0, 1200))
    throw err
  }

  return {
    app,
    page,
    userData,
    close: async () => {
      try {
        await app.evaluate(({ app: electronApp }) => electronApp.exit(0))
      } catch (_) { /* 进程可能已退出 */ }
      try {
        await app.close()
      } catch (_) { /* 已退出 */ }
      if (ownsUserData) rmSync(userData, { recursive: true, force: true })
    }
  }
}

/** 班委版：入口用 `src/main/cadre.js`，其余与 launchApp 相同。 */
export async function launchCadreApp(options: { userData?: string, keepUserData?: boolean } = {}): Promise<AppContext> {
  const ownsUserData = !options.userData && !options.keepUserData
  const userData = options.userData || mkdtempSync(join(tmpdir(), 'cadre-workbench-e2e-'))
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'lock.json'), JSON.stringify({ onboarded: true }))
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    args: ['src/main/cadre.js'],
    cwd: root,
    env: {
      ...env,
      EDU_E2E: '1',
      EDU_USER_DATA_DIR: userData,
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
    }
  })
  const page = await app.firstWindow()
  page.on('pageerror', (err) => console.log('[pageerror]', err.message))
  try {
    await page.waitForSelector('.cadre-app', { timeout: 30_000 })
  } catch (err) {
    console.log('[e2e] url after timeout:', page.url())
    throw err
  }
  return {
    app,
    page,
    userData,
    close: async () => {
      try { await app.evaluate(({ app: electronApp }) => electronApp.exit(0)) } catch (_) { /* 已退出 */ }
      try { await app.close() } catch (_) { /* 已退出 */ }
      if (ownsUserData) rmSync(userData, { recursive: true, force: true })
    }
  }
}
