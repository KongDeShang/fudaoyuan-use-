import { _electron as electron } from 'playwright'
import type { ElectronApplication, Page } from 'playwright'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * 崩溃可观测性上线后，E2E 用 exit(0) 硬退会留下 running.lock，第二次启动会弹
 * 「检测到上次未正常退出」模态——这是产品行为不是 bug，测试里先点掉再继续。
 */
export async function dismissStartupPrompt(page: Page) {
  const btn = page.getByRole('button', { name: '继续使用' })
  if (await btn.isVisible().catch(() => false)) await btn.click()
}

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
  // 当前 Windows 受限环境禁止 Electron 子进程写系统临时目录；放在仓库工作区里，
  // 由 ownsUserData 在 close 时清理。显式传入的 userData 仍按调用方路径使用。
  const userData = options.userData || mkdtempSync(join(root, '.e2e-userdata-'))
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'lock.json'), JSON.stringify({ onboarded: true }))

  // DSH/终端环境可能带 ELECTRON_RUN_AS_NODE=1；Electron 会因此以 Node 模式启动。
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE

  const app = await electron.launch({
    // 当前 Windows 受限环境会让 Electron 的 Chromium 沙箱直接崩；
    // 只影响 E2E 进程，打包产物仍保留默认沙箱。
    args: ['.', '--no-sandbox'],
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
      EDU_DEV_ORIGIN: 'http://localhost:5174',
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
