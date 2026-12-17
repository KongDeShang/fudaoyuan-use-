import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  createUpdateController,
  detectSource,
  toPlainNotes,
  HISTORY_MAX,
  STARTUP_DELAY_MS,
  AUTO_CHECK_INTERVAL_MS
} from '../src/main/autoUpdater.js'
import preUpd from '../src/main/preUpdateBackup.js'

/**
 * 批次五 · 7d：自动更新的状态机与三档策略。
 *
 * 真去连一个更新服务器是做不到的（本项目是离线交付，也没有更新源），
 * 所以这里用一个**假 updater** 把真实的状态机跑一遍。最要紧的三条：
 *
 *   ① **没有更新源时必须说出来**（no-source）。这是本批次最容易做错的一条 ——
 *      "检查更新"点了没反应、或者永远显示"已是最新"，用户会以为自己是最新版，
 *      而实际上这条通道根本不存在。
 *   ② 断网（checkForUpdates 抛错）时不能崩、不能假装成功；手动查要报原因，
 *      启动自动查只记日志（一开机就弹"更新失败"是骚扰）。
 *   ③ 三档策略真的不一样：auto 自动下载、notify 等用户点、off 压根不查。
 */

const tmpDirs = []
function tmpDir(label = 'upd') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/** 一个够用的假 updater：能 on / fire / 计数调用 */
function fakeUpdater({ failCheck = null, failDownload = null } = {}) {
  const handlers = new Map()
  return {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    checkCalls: 0,
    downloadCalls: 0,
    installedWith: null,
    feedUrl: null,
    setFeedURL(u) { this.feedUrl = u },
    on(ev, fn) { handlers.set(ev, [...(handlers.get(ev) || []), fn]) },
    removeAllListeners() { handlers.clear() },
    fire(ev, payload) { for (const fn of handlers.get(ev) || []) fn(payload) },
    async checkForUpdates() {
      this.checkCalls++
      this.fire('checking-for-update')
      if (failCheck) throw failCheck
    },
    async downloadUpdate() {
      this.downloadCalls++
      if (failDownload) throw failDownload
    },
    quitAndInstall() { this.installedWith = [false, true] }
  }
}

/** 造一个"有更新源"的安装包目录（app-update.yml 在 resources 下） */
function packagedDir() {
  const resources = tmpDir('res')
  fs.writeFileSync(path.join(resources, 'app-update.yml'), 'provider: generic\nurl: https://example.invalid/updates\n')
  return resources
}

function setup({ updater = fakeUpdater(), resourcesPath = packagedDir(), isPackaged = true, userData = tmpDir('data'), strategy, ...rest } = {}) {
  const states = []
  const controller = createUpdateController({
    updater,
    currentVersion: '1.0.0',
    userDataDir: userData,
    resourcesPath,
    isPackaged,
    emit: (s) => states.push(s),
    ...rest
  })
  if (strategy) controller.setStrategy(strategy)
  return { controller, updater, states, userData }
}

describe('detectSource：更新源只看打包时写进去的那个文件', () => {
  it('没有 app-update.yml → 说清楚"没内置更新地址"，并给出怎么办', () => {
    const d = detectSource({ resourcesPath: tmpDir('empty'), isPackaged: true })
    expect(d.ok).toBe(false)
    expect(d.reason).toBe('no-source')
    expect(d.detail).toMatch(/没有内置更新地址/)
    // 批次九把这句话改成了对**辅导员**说话："要换新版本，请联系给你安装包的人。"
    // 原来那句在跟打包方说话（`resources/app-update.yml` 不存在、请在
    // electron-builder 配置里写明 publish 更新源后重新打包）—— 读它的人是老师，
    // 不是打包的人。机制名（app-update.yml / publish）在代码与注释里照旧，
    // 只从**这句给用户看的话**里去掉。
    expect(d.detail).toMatch(/请联系/)
  })

  it('开发模式单独说（不是"没配"，是"这会儿不该查"）', () => {
    const d = detectSource({ resourcesPath: packagedDir(), isPackaged: false })
    expect(d).toMatchObject({ ok: false, reason: 'dev' })
  })

  it('有那个文件 → ok，并把路径交出来', () => {
    const resources = packagedDir()
    const d = detectSource({ resourcesPath: resources, isPackaged: true })
    expect(d.ok).toBe(true)
    expect(d.file).toBe(path.join(resources, 'app-update.yml'))
  })
})

describe('更新说明归一成纯文本', () => {
  it('三种形状都不许变成 "[object Object]" 或者一片尖括号', () => {
    expect(toPlainNotes('修了三个问题')).toBe('修了三个问题')
    expect(toPlainNotes([{ version: '1.2.0', note: '第一条' }, { version: '1.1.1', note: '第二条' }]))
      .toBe('第一条\n第二条')
    expect(toPlainNotes('<h3>本版更新</h3><ul><li>修复了导出</li></ul>')).toBe('本版更新修复了导出')
  })

  it('没有说明就是空串（界面据此说"这个版本没有附更新说明"，不留空白框）', () => {
    expect(toPlainNotes(undefined)).toBe('')
    expect(toPlainNotes(null)).toBe('')
    expect(toPlainNotes([])).toBe('')
  })
})

describe('没有更新源时：绝不让"检查更新"变成点了没反应', () => {
  it('状态是 no-source，check 明确返回原因，且**不会**去调 updater', async () => {
    const { controller, updater } = setup({ resourcesPath: tmpDir('empty') })
    expect(controller.getState().status).toBe('no-source')

    const r = await controller.check({ manual: true })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('no-source')
    expect(r.error).toMatch(/没有内置更新地址/)
    expect(updater.checkCalls).toBe(0)
  })

  it('开发模式不报错（不说"你配错了"），但也不假装能更新', async () => {
    const { controller, updater } = setup({ isPackaged: false })
    const r = await controller.check({ manual: true })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('dev')
    expect(updater.checkCalls).toBe(0)
  })

  it('没有 electron-updater（拿不到组件）→ 说"更新组件不可用"，不是假装没新版本', async () => {
    const { controller } = setup({ updater: null })
    const r = await controller.check({ manual: true })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('no-updater')
    expect(controller.getState().status).toBe('error')
  })
})

describe('auto 档：发现新版本就自动下好，用户只需点重启', () => {
  it('available → downloading → downloaded → 可以安装', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater })

    await controller.check({ manual: true })
    expect(controller.getState().status).toBe('checking')

    updater.fire('update-available', { version: '1.2.0', releaseNotes: '修了三个问题', releaseDate: '2026-10-01' })
    // auto 档：直接进下载，不用用户再点一次
    expect(controller.getState().status).toBe('downloading')
    expect(updater.autoDownload).toBe(true)

    updater.fire('download-progress', { percent: 42.5, transferred: 42, total: 100, bytesPerSecond: 2048 })
    expect(controller.getState().progress).toMatchObject({ percent: 42.5, bytesPerSecond: 2048 })

    updater.fire('update-downloaded', { version: '1.2.0' })
    const s = controller.getState()
    expect(s.status).toBe('downloaded')
    expect(s.progress.percent).toBe(100)
    expect(s.available.version).toBe('1.2.0')

    const r = controller.install()
    expect(r.ok).toBe(true)
    expect(updater.installedWith).toEqual([false, true])
  })

  it('没有新版本 → up-to-date（并且清掉上一轮留下的可用版本）', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater })
    updater.fire('update-available', { version: '1.2.0' })
    updater.fire('update-not-available')

    const s = controller.getState()
    expect(s.status).toBe('up-to-date')
    expect(s.available).toBeNull()
    expect(s.checkedAt).not.toBe('')
  })

  it('没下完不能装（不许出现"点了重启却没东西可装"）', async () => {
    const { controller, updater } = setup()
    const r = controller.install()
    expect(r.ok).toBe(false)
    expect(updater.installedWith).toBeNull()
  })

  /**
   * 批次六 · 8a 的两条：安装这条路必须**由用户点一次**触发，而且要有备份。
   *
   * 关掉 autoInstallOnAppQuit 不是配置偏好，是承诺的一部分：更新前那份备份只能由
   * 渲染层写（数据在它手里），而退出流程里没有一个"等它写完"的可靠时机。
   * 开着它，就会有一部分安装是没有备份的 —— 而界面上写着"更新前会自动留一份备份"。
   */
  it('接线时把 autoInstallOnAppQuit 关掉（别改回 true，理由见 autoUpdater.js）', () => {
    const updater = fakeUpdater()
    updater.autoInstallOnAppQuit = true   // 假件先摆成 electron-updater 的默认值
    setup({ updater })
    expect(updater.autoInstallOnAppQuit).toBe(false)
  })

  it('没有更新前备份就不放行安装（放行了，界面那句话就成了假的）', async () => {
    const updater = fakeUpdater()
    const guard = { ready: () => false, mark: () => {} }
    const userData = tmpDir('preup')
    const { controller } = setup({ updater, preUpdateBackup: guard, userData })

    await controller.check({ manual: true })
    updater.fire('update-available', { version: '1.2.0' })
    updater.fire('update-downloaded', { version: '1.2.0' })
    expect(controller.getState().status).toBe('downloaded')

    const blocked = controller.install()
    expect(blocked.ok).toBe(false)
    expect(blocked.reason).toBe('no-backup')
    expect(blocked.error).toMatch(/备份/)
    expect(updater.installedWith).toBeNull()   // 一个字节都没换

    // 备份做完了（渲染层写盘成功 → guard.mark）：放行。
    // 2026-12-03 P1-6：install 还会**读回**磁盘上那份备份 —— 内存标记回答不了
    // "那份文件还在不在"，装下去之后新版起不来就全指望它。这里写一份真实文件。
    guard.ready = () => true
    const written = preUpd.writePreUpdateBackup({
      userDataDir: userData,
      payload: { students: [], exportedAt: '2026-12-03T00:00:00.000Z' },
      version: '1.2.0'
    })
    expect(written.ok).toBe(true)
    expect(controller.install().ok).toBe(true)
    expect(updater.installedWith).toEqual([false, true])
  })

  it('内存标记说备份过，但磁盘上的备份读不出来：拒绝安装（backup-unreadable）', async () => {
    // 2026-12-03 P1-6：ready() 只看内存，坏文件会让"重启安装"变成裸奔 ——
    // 新版起不来时回滚就全指望这份文件。读不出来就别装，宁可不更新。
    const updater = fakeUpdater()
    const guard = { ready: () => true, mark: () => {} }
    const userData = tmpDir('preup-bad')
    const { controller } = setup({ updater, preUpdateBackup: guard, userData })

    // 先写一份合法命名的备份，再把内容改坏（模拟写盘中断 / 磁盘损坏）
    const written = preUpd.writePreUpdateBackup({
      userDataDir: userData,
      payload: { students: [] },
      version: '1.2.0'
    })
    expect(written.ok).toBe(true)
    fs.writeFileSync(written.path, '{"students": [oops', 'utf8')

    await controller.check({ manual: true })
    updater.fire('update-available', { version: '1.2.0' })
    updater.fire('update-downloaded', { version: '1.2.0' })

    const blocked = controller.install()
    expect(blocked.ok).toBe(false)
    expect(blocked.reason).toBe('backup-unreadable')
    expect(blocked.error).toMatch(/备份/)
    expect(updater.installedWith).toBeNull()
  })
})

describe('notify 档：只通知，下载要用户点头', () => {
  it('发现新版本停在 available，不自动下载', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'notify' })

    updater.fire('update-available', { version: '1.2.0', releaseNotes: '- 修了个 bug' })
    expect(controller.getState().status).toBe('available')
    expect(updater.downloadCalls).toBe(0)

    const r = await controller.download()
    expect(r.ok).toBe(true)
    expect(updater.downloadCalls).toBe(1)
    expect(controller.getState().status).toBe('downloading')
  })

  it('下载失败如实报错，不留一个假的"下载中"', async () => {
    const updater = fakeUpdater({ failDownload: new Error('ENOSPC: 磁盘满了') })
    const { controller } = setup({ updater, strategy: 'notify' })
    const r = await controller.download()
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/磁盘满了/)
    expect(controller.getState().status).toBe('error')
  })
})

describe('off 档：压根不查', () => {
  it('check 直接返回 disabled，不碰 updater', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'off' })
    expect(controller.getState().status).toBe('disabled')

    const r = await controller.check({ manual: true })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('disabled')
    expect(updater.checkCalls).toBe(0)
  })

  it('off 档下 start() 不排定时器（关了就是关了）', async () => {
    const calls = []
    const { controller } = setup({
      strategy: 'off',
      setTimeout: (fn, ms) => { calls.push(ms); return { unref() {} } }
    })
    controller.start()
    expect(calls).toEqual([])
  })

  it('从 off 改回 auto → 状态回到 idle，等用户点检查', async () => {
    const { controller } = setup({ strategy: 'off' })
    const r = controller.setStrategy('auto')
    expect(r.ok).toBe(true)
    expect(controller.getState().status).toBe('idle')
  })

  it('没有更新源时从 off 改回 auto：状态回到 no-source，不能停在"已关闭"', async () => {
    const { controller } = setup({ strategy: 'off', resourcesPath: tmpDir('empty') })
    expect(controller.getState().status).toBe('disabled')
    controller.setStrategy('auto')
    // 停在 disabled 的话，界面会显示"自动更新已关闭" —— 而用户刚说的是"要自动更新"
    expect(controller.getState().status).toBe('no-source')
  })

  it('不认识的策略被拒（不静默改成默认值）', () => {
    const { controller } = setup()
    const r = controller.setStrategy('whatever')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/不认识的更新策略/)
    expect(controller.getStrategy()).toBe('auto')
  })
})

describe('跳过某个版本', () => {  it('跳过之后照样把"有新版本"告诉界面（不假装没有），只是不自动下载', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'auto' })
    controller.setSkipVersion('1.2.0')

    updater.fire('update-available', { version: '1.2.0' })
    const s = controller.getState()
    expect(s.status).toBe('available')
    expect(s.skipVersion).toBe('1.2.0')
    expect(updater.downloadCalls).toBe(0)
    expect(s.history[0].action).toMatch(/跳过/)
  })

  it('跳过的是某一个版本，别的版本照常自动下', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'auto' })
    controller.setSkipVersion('1.2.0')

    updater.fire('update-available', { version: '1.3.0' })
    expect(controller.getState().status).toBe('downloading')
  })

  /**
   * 审计 S7：光 `return` 是拦不住下载的。
   *
   * electron-updater 的次序是"同步 emit update-available → **再看 autoDownload**
   * 决定要不要 downloadUpdate()"，所以真正决定"下不下"的是那个字段，
   * 而不是我们监听器里的返回值。原先 skip 分支只把状态压成 available 就返回，
   * `autoDownload` 还是 wire() 里设的 true —— 于是"跳过"只跳过了状态文案，
   * 2.5–5GB 的包照下不误，下完还把状态推到 downloaded。
   *
   * 假 updater 不会真的按 autoDownload 去下载（它没有那段逻辑），
   * 所以这里断言的是**那个字段**——它才是真库的判据。
   */
  it('跳过分支必须把 autoDownload 关掉（否则"跳过"只是一句文案）', () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'auto' })
    updater.fire('update-available', { version: '1.0.1' })
    expect(updater.autoDownload, '自动档下发现新版本应当允许自动下载').toBe(true)

    controller.setSkipVersion('1.0.1')
    updater.fire('update-available', { version: '1.0.1' })
    expect(updater.autoDownload, '跳过之后真库仍会下载').toBe(false)
  })

  it('下一次检查会复位 autoDownload —— 跳过 1.2.0 不该让 1.3.0 永远下不来', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'auto' })
    controller.setSkipVersion('1.2.0')
    updater.fire('update-available', { version: '1.2.0' })
    expect(updater.autoDownload).toBe(false)

    await controller.check()
    expect(updater.autoDownload, '新的检查必须按当前策略复位').toBe(true)
  })

  it('取消跳过 → 当场恢复自动下载（不用等下一次检查）', () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'auto' })
    controller.setSkipVersion('1.2.0')
    updater.fire('update-available', { version: '1.2.0' })
    expect(updater.autoDownload).toBe(false)

    controller.setSkipVersion('')
    expect(updater.autoDownload).toBe(true)
  })

  it('notify 档下检查也不会把 autoDownload 打开（策略说了算）', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, strategy: 'notify' })
    await controller.check()
    expect(updater.autoDownload).toBe(false)
  })
})

describe('失败路径：断网不崩、手动查如实报', () => {
  it('手动检查失败 → ok:false 带原始错误（用户点了按钮，必须给他一个说法）', async () => {
    const updater = fakeUpdater({ failCheck: new Error('net::ERR_CONNECTION_RESET') })
    const { controller } = setup({ updater })
    const r = await controller.check({ manual: true })
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/ERR_CONNECTION_RESET/)
    expect(controller.getState().status).toBe('error')
  })

  it('启动自动检查失败 → 不抛、不弹窗，但状态记着（日志里有）', async () => {
    const updater = fakeUpdater({ failCheck: new Error('ENOTFOUND') })
    const log = vi.fn()
    const { controller } = setup({ updater, log })
    const r = await controller.check({ manual: false })
    expect(r.ok).toBe(false)
    expect(controller.getState().status).toBe('error')
    expect(log).toHaveBeenCalled()
  })

  it('updater 报 error 事件（下载中途断网）→ 进度清掉、错误留下', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater })
    updater.fire('update-available', { version: '1.2.0' })
    updater.fire('download-progress', { percent: 30, transferred: 30, total: 100, bytesPerSecond: 10 })
    updater.fire('error', new Error('连接被对端关闭'))

    const s = controller.getState()
    expect(s.status).toBe('error')
    expect(s.error).toMatch(/连接被对端关闭/)
    expect(s.progress).toBeNull()
  })

  it('下载中断的 error：errorPhase=download，渲染层不再说成"检查更新失败"', async () => {
    // 2026-12-03 P1-6：error 事件任何阶段都可能来，此前文案一律"检查更新失败"，
    // 下载断网的用户会反复点检查而不是重试下载。按到达前的 status 判定阶段。
    const updater = fakeUpdater()
    const { controller } = setup({ updater })
    updater.fire('update-available', { version: '1.2.0' })
    updater.fire('download-progress', { percent: 30, transferred: 30, total: 100, bytesPerSecond: 10 })
    updater.fire('error', new Error('ECONNRESET'))
    expect(controller.getState().errorPhase).toBe('download')

    // 检查阶段出错：errorPhase 回到 check
    const second = fakeUpdater()
    const { controller: c2 } = setup({ updater: second })
    second.fire('error', new Error('404'))
    expect(c2.getState().errorPhase).toBe('check')
  })

  it('更新失败写入 history（此前 error 分支不 remember，"更新没反应"无从排查）', async () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater, userData: tmpDir('hist') })
    await controller.check({ manual: true })
    updater.fire('update-available', { version: '1.2.0' })
    updater.fire('download-progress', { percent: 10, transferred: 1, total: 10, bytesPerSecond: 1 })
    updater.fire('error', new Error('下载失败'))
    const s = controller.getState()
    expect(s.history.some((/** @type {any} */ h) => String(h.action).includes('更新失败'))).toBe(true)
  })
})

describe('偏好持久化与历史', () => {
  it('策略写进 update-pref.json，下次启动读得回来', () => {
    const userData = tmpDir('data')
    const a = setup({ userData })
    a.controller.setStrategy('notify')

    const b = setup({ userData })
    expect(b.controller.getStrategy()).toBe('notify')
    const file = JSON.parse(fs.readFileSync(path.join(userData, 'update-pref.json'), 'utf8'))
    expect(file.strategy).toBe('notify')
  })

  it('跳过的版本也持久化（重启后不该忘）', () => {
    const userData = tmpDir('data')
    setup({ userData }).controller.setSkipVersion('1.5.0')
    expect(setup({ userData }).controller.getState().skipVersion).toBe('1.5.0')
  })

  it(`历史最多留 ${HISTORY_MAX} 条，最近的在前`, () => {
    const updater = fakeUpdater()
    const { controller } = setup({ updater })
    for (let i = 0; i < 8; i++) updater.fire('update-available', { version: `1.${i}.0` })
    const h = controller.getState().history
    expect(h).toHaveLength(HISTORY_MAX)
    expect(h[0].version).toBe('1.7.0')
  })

  it('偏好文件写坏了也不影响启动（读不出来就用默认）', () => {
    const userData = tmpDir('data')
    fs.writeFileSync(path.join(userData, 'update-pref.json'), '{ 这不是 JSON')
    const { controller } = setup({ userData })
    expect(controller.getStrategy()).toBe('auto')
    expect(controller.getState().history).toEqual([])
  })
})

describe('启动检查与状态推送', () => {
  it('start() 从未检查时延迟 10 秒，检查后把下一次排到 24 小时后', async () => {
    const timers = []
    const updater = fakeUpdater()
    const { controller } = setup({
      updater,
      setTimeout: (fn, ms) => {
        timers.push({ fn, ms })
        return { unref() {} }
      }
    })
    controller.start()
    expect(timers).toHaveLength(1)
    expect(timers[0].ms).toBe(STARTUP_DELAY_MS)

    timers[0].fn()
    await vi.waitFor(() => expect(updater.checkCalls).toBe(1))
    await vi.waitFor(() => expect(timers.length).toBe(2))
    expect(timers[1].ms).toBeGreaterThan(23 * 60 * 60 * 1000)
    expect(timers[1].ms).toBeLessThanOrEqual(AUTO_CHECK_INTERVAL_MS)
    expect(updater.checkCalls).toBe(1)
  })

  it('24 小时内已自动检查过：启动后等到剩余窗口，不重复请求', () => {
    const userData = tmpDir()
    const nowMs = new Date('2026-10-23T12:00:00.000Z').getTime()
    fs.writeFileSync(path.join(userData, 'update-pref.json'), JSON.stringify({
      strategy: 'auto',
      lastAutoCheckAt: new Date(nowMs - 60 * 60 * 1000).toISOString()
    }))
    const timers = []
    const { controller, updater } = setup({
      userData,
      now: () => new Date(nowMs),
      setTimeout: (fn, ms) => {
        timers.push({ fn, ms })
        return { unref() {} }
      }
    })
    controller.start()
    expect(timers).toHaveLength(1)
    expect(timers[0].ms).toBe(23 * 60 * 60 * 1000)
    expect(updater.checkCalls).toBe(0)
  })

  it('超过 24 小时：只等启动延迟，自动检查后写回 lastAutoCheckAt', async () => {
    const userData = tmpDir()
    const nowMs = new Date('2026-10-23T12:00:00.000Z').getTime()
    fs.writeFileSync(path.join(userData, 'update-pref.json'), JSON.stringify({
      strategy: 'auto',
      lastAutoCheckAt: new Date(nowMs - AUTO_CHECK_INTERVAL_MS - 1).toISOString()
    }))
    const timers = []
    const { controller, updater } = setup({
      userData,
      now: () => new Date(nowMs),
      setTimeout: (fn, ms) => {
        timers.push({ fn, ms })
        return { unref() {} }
      }
    })
    controller.start()
    expect(timers[0].ms).toBe(STARTUP_DELAY_MS)
    timers[0].fn()
    await vi.waitFor(() => expect(updater.checkCalls).toBe(1))
    const saved = JSON.parse(fs.readFileSync(path.join(userData, 'update-pref.json'), 'utf8'))
    expect(saved.lastAutoCheckAt).toBe(new Date(nowMs).toISOString())
  })

  it('手动检查不受 24 小时窗口限制', async () => {
    const userData = tmpDir()
    const nowMs = new Date('2026-10-23T12:00:00.000Z').getTime()
    fs.writeFileSync(path.join(userData, 'update-pref.json'), JSON.stringify({
      strategy: 'auto',
      lastAutoCheckAt: new Date(nowMs - 60 * 1000).toISOString()
    }))
    const { controller, updater } = setup({ userData, now: () => new Date(nowMs) })
    const result = await controller.check({ manual: true })
    expect(result.ok).toBe(true)
    expect(updater.checkCalls).toBe(1)
  })

  it('网络关闭时自动检查不请求更新，但仍消耗当天窗口，不会每 10 秒重试', async () => {
    const timers = []
    const updater = fakeUpdater()
    const nowMs = new Date('2026-10-23T12:00:00.000Z').getTime()
    const { controller } = setup({
      updater,
      now: () => new Date(nowMs),
      netGuard: { refuseIfOff: () => ({ ok: false, reason: 'net-off', error: '未允许联网' }) },
      setTimeout: (fn, ms) => {
        timers.push({ fn, ms })
        return { unref() {} }
      }
    })
    controller.start()
    timers[0].fn()
    await vi.waitFor(() => expect(timers.length).toBeGreaterThan(1))
    expect(updater.checkCalls).toBe(0)
    expect(timers[1].ms).toBe(AUTO_CHECK_INTERVAL_MS)
  })

  it('状态变化会推给界面（不只是存在控制器里）', () => {
    const updater = fakeUpdater()
    const { states } = setup({ updater })
    updater.fire('update-available', { version: '1.2.0' })
    expect(states.length).toBeGreaterThan(0)
    expect(states[states.length - 1].status).toBe('downloading')
  })

  it('推出去的状态是**结构化克隆得了**的普通对象（IPC 的硬要求）', async () => {
    const updater = fakeUpdater()
    const { states } = setup({ updater })
    updater.fire('update-available', { version: '1.2.0', releaseNotes: 'x' })
    updater.fire('download-progress', { percent: 10, transferred: 1, total: 10, bytesPerSecond: 1 })
    for (const s of states) {
      expect(() => structuredClone(s)).not.toThrow()
    }
    expect(Object.keys(states[0])).toContain('history')
  })

  it('dispose() 摘掉定时器与监听（退出时不该留一个还在报警的东西）', () => {
    const updater = fakeUpdater()
    const cleared = []
    const { controller } = setup({
      updater,
      setTimeout: () => ({ unref() {} }),
      clearTimeout: (t) => cleared.push(t)
    })
    controller.start()
    controller.dispose()
    expect(cleared).toHaveLength(1)
    // 摘干净之后，updater 上的事件不会再改变状态
    updater.fire('update-available', { version: '9.9.9' })
    expect(controller.getState().available).toBeNull()
  })
})

describe('自建更新源（第 6 期 · 修正 6）', () => {
  it('环境变量给了地址：没有 app-update.yml 也不算 no-source，并且换了 feed', () => {
    const updater = fakeUpdater()
    const c = createUpdateController({
      updater, currentVersion: '2.2.0', userDataDir: tmpDir(),
      // 故意给一个**没有 app-update.yml** 的资源目录：自建源不该被它挡住
      isPackaged: true, resourcesPath: tmpDir('res'),
      env: { EDU_UPDATE_URL: 'https://school.example.edu/up' }
    })
    expect(updater.feedUrl).toEqual({ provider: 'generic', url: 'https://school.example.edu/up/' })
    expect(c.getState().source.origin).toBe('env')
    expect(c.getState().source.url).toBe('https://school.example.edu/up/')
    expect(c.getState().status).not.toBe('no-source')
  })

  it('userData 下的配置文件也认（部署时放一次，长期生效）', () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, 'update-source.json'), JSON.stringify({ url: 'https://mirror.example.edu/u' }))
    const updater = fakeUpdater()
    const c = createUpdateController({
      updater, currentVersion: '2.2.0', userDataDir: dir,
      isPackaged: true, resourcesPath: tmpDir('res'), env: {}
    })
    expect(c.getState().source.origin).toBe('file')
    expect(updater.feedUrl.url).toBe('https://mirror.example.edu/u/')
  })

  it('**没配就一个字不变**：照旧 no-source，也不去碰 setFeedURL', () => {
    const updater = fakeUpdater()
    const c = createUpdateController({
      updater, currentVersion: '2.2.0', userDataDir: tmpDir(),
      isPackaged: true, resourcesPath: tmpDir('res'), env: {}
    })
    expect(c.getState().status).toBe('no-source')
    expect(updater.feedUrl).toBe(null)
    expect(c.getState().source.origin).toBe(undefined)
  })

  it('地址写错了：不悄悄退回内置源 —— 状态里带着原因', () => {
    const updater = fakeUpdater()
    const c = createUpdateController({
      updater, currentVersion: '2.2.0', userDataDir: tmpDir(),
      isPackaged: true, resourcesPath: tmpDir('res'),
      env: { EDU_UPDATE_URL: '这不是网址' }
    })
    // 写错了就等于没有可用源：照旧 no-source（而不是拿着一个坏地址去连）
    expect(c.getState().status).toBe('no-source')
    expect(updater.feedUrl).toBe(null)
  })

  /**
   * 审计 L6：**内置源还能用**时，写错的自建源原先被完全静默地丢掉。
   *
   * `override.error` 全文件从未被读取 ⇒ 部署的人改了 `EDU_UPDATE_URL`、却看到
   * "怎么还是旧地址"，而真因（环境变量写错了）一个字都看不到 ——
   * 与 updateSource.js 那句"宁可报错"正相反。
   */
  it('内置源可用时，写错的自建源要在状态里说明白（不再静默丢弃）', () => {
    const updater = fakeUpdater()
    const c = createUpdateController({
      updater, currentVersion: '2.2.0', userDataDir: tmpDir(),
      isPackaged: true, resourcesPath: packagedDir(),
      env: { EDU_UPDATE_URL: 'ftp://mirror.example.com/' }
    })
    const s = c.getState()
    // 内置源照旧可用（有更新总比没有强）
    expect(s.source.ok).toBe(true)
    expect(s.source.origin).toBe('builtin')
    expect(s.source.url).toBe('')
    // 但被忽略的配置必须带出来：来源 + 原因
    expect(s.source.ignoredOverride).toBeTruthy()
    expect(s.source.ignoredOverride.origin).toBe('env')
    expect(s.source.ignoredOverride.error).toContain('EDU_UPDATE_URL')
    expect(s.source.ignoredOverride.error).toMatch(/只支持 http\/https/)
  })

  it('文件里的地址写错时同样带出来（update-source.json 那条路）', () => {
    const userData = tmpDir('data')
    fs.writeFileSync(path.join(userData, 'update-source.json'), JSON.stringify({ url: '不是网址' }))
    const c = createUpdateController({
      updater: fakeUpdater(), currentVersion: '2.2.0', userDataDir: userData,
      isPackaged: true, resourcesPath: packagedDir(), env: {}
    })
    const s = c.getState()
    expect(s.source.ok).toBe(true)
    expect(s.source.ignoredOverride.origin).toBe('file')
    expect(s.source.ignoredOverride.error).toContain('update-source.json')
  })

  it('压根没配自建源时**不出现**这个字段（否则界面会对所有人报警）', () => {
    const c = createUpdateController({
      updater: fakeUpdater(), currentVersion: '2.2.0', userDataDir: tmpDir(),
      isPackaged: true, resourcesPath: packagedDir(), env: {}
    })
    expect(c.getState().source.ignoredOverride).toBe(null)
  })
})
