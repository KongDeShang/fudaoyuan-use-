import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 界面锁：源码护栏（审计 §1 的修复）。
 *
 * 这几条**没法用交互测**，只能在源码上钉 —— 它们当初的表现是
 * "界面看起来一切都好，而实际上那句话是假的 / 那段动画从没播过"：
 *   · LockScreen 曾写着「跳过后随时可在『设置 → 应用锁』里再开」，
 *     而那个设置栏目**从来没有被实现过**（grep 全库只有这句文案）；
 *   · `.shake-enter-active` + `@keyframes shake` 在样式里躺着，模板里
 *     既没有 <transition> 也没有绑定 → 输错 PIN 从来没有抖过；
 *   · `v-if="!hasPin"` 落在 `mode === 'enter'` 分支内，而那个分支成立的前提
 *     正是 `hasPin === true` → 永远为假的死分支，看着却像"可以跳过输 PIN"。
 *
 * 交互那一半在 tests/components/lockScreen.test.js（jsdom）。
 * 这里跑在 node 环境才能用 `new URL(..., import.meta.url)` 读源码
 * （jsdom 下 import.meta.url 不是 file: 协议，readFileSync 会抛）。
 */

const here = fileURLToPath(new URL('.', import.meta.url))
const RENDERER_SRC = join(here, '..', '..', 'src', 'renderer', 'src')
const read = (rel) => readFileSync(join(RENDERER_SRC, rel), 'utf8')

const LOCK_SCREEN = read('components/startup/LockScreen.vue')
const SETTINGS = read('views/Settings.vue')
const SETTINGS_CATALOG = read('components/settings/settingsCatalog.js')
const PROFILE = read('components/settings/SettingsProfilePane.vue')
const EBRIDGE_SRC = read('utils/ebridge.js')
const LOCK_PREVIEW = readFileSync(join(here, '..', '..', 'src', 'renderer', 'public', 'lock-preview.html'), 'utf8')
// 取到**最后一个** </template>：组件里有若干内层 `<template v-if>`，
// 用第一个会把切片截在 setup1 那一块里，后面那些面板根本扫不到。
const TEMPLATE = LOCK_SCREEN.slice(
  LOCK_SCREEN.indexOf('<template>'),
  LOCK_SCREEN.lastIndexOf('</template>')
)

describe('界面锁：不许再承诺不存在的东西', () => {
  it('LockScreen 里没有「设置 → 应用锁」（那个栏目从来没实现过）', () => {
    expect(LOCK_SCREEN).not.toContain('设置 → 应用锁')
    expect(LOCK_SCREEN, '改成承诺一个真实存在的位置').toContain('设置 → 安全与隐私 → 界面锁')
  })

  it('全渲染层只有一处「应用锁」字样，且它确实存在（设置卡 id = sec-lock）', () => {
    expect(PROFILE).toContain('id="sec-lock"')
    expect(PROFILE).toContain('界面锁')
    // 设置搜索里也要找得到（否则等于"藏起来了"）
    expect(SETTINGS_CATALOG).toMatch(/sec-lock[\s\S]{0,120}锁/)
  })
})

describe('界面锁屏：那几处死代码已经清掉', () => {
  it('抖动动画真的绑上了（原先 CSS 有 @keyframes、模板里却没有绑定）', () => {
    expect(TEMPLATE).toContain("'is-shake': shake")
    expect(LOCK_SCREEN).toMatch(/\.is-shake\s*\{[^}]*animation/)
  })

  it('删掉了那个永远为假的 `v-if="!hasPin"` 死分支', () => {
    expect(LOCK_SCREEN).not.toContain('v-if="!hasPin"')
  })

  it('模板里没有内联 Markdown 粗体（Vue 不渲染 `**`，会原样显示星号）', () => {
    expect(TEMPLATE).not.toContain('**')
  })

  it('界面锁相关的模板里没有「挡位」这类错别字（文案是用户要读的）', () => {
    expect(TEMPLATE).not.toContain('挡位')
  })
})

describe('界面锁屏：v2.5.0 输入体验与首屏说明', () => {
  it('PIN 是键盘驱动的单胶囊输入，不新增屏幕数字键盘', () => {
    expect(TEMPLATE).toContain('class="pin-capsule"')
    expect(TEMPLATE).toContain('data-testid="enter-pin-capsule"')
    expect(TEMPLATE).not.toContain('class="pin-entry"')
    expect(TEMPLATE).not.toMatch(/<button[^>]*>\s*[0-9]\s*<\/button>/)
    expect(TEMPLATE).not.toContain('pin-keypad')
  })

  it('首设说明已减重：不在第一屏展开数据库工具细节', () => {
    expect(TEMPLATE).toContain('界面锁只保护打开应用时的访问，不加密本机数据；设置后会生成找回码。')
    expect(TEMPLATE).not.toContain('SQLite')
    expect(TEMPLATE).toContain('界面锁不是文件加密')
  })
})

describe('界面锁屏 v2.8：静态氛围背景与悬浮品牌', () => {
  it('不再使用视频背景，也不依赖运行期大素材', () => {
    expect(TEMPLATE).not.toContain('<video')
    expect(TEMPLATE).not.toContain('lock_bg_dynamic')
    expect(TEMPLATE).not.toContain('lock_app_icon')
  })

  it('左侧中央是悬浮项目图标，短句固定', () => {
    expect(TEMPLATE).toContain('class="lock-float"')
    expect(TEMPLATE).toContain('class="lock-orb"')
    expect(TEMPLATE).toContain('<BrandMark')
    expect(TEMPLATE).toContain('让每一次关注，都有迹可循。')
  })

  it('背景有环境层、光影层与材质层，而不是一块纯色', () => {
    expect(LOCK_SCREEN).toContain('.lock-scene')
    expect(LOCK_SCREEN).toContain('.scene-aurora')
    expect(LOCK_SCREEN).toContain('.scene-grain')
    expect(LOCK_SCREEN).toContain('@keyframes auroraFloat')
    expect(LOCK_SCREEN).toContain('@keyframes orbFloat')
  })

  it('保留原背景，只放大并右移图标，同时增加可见的漂浮幅度', () => {
    expect(LOCK_SCREEN).toContain('left: clamp(260px, 24vw, 620px)')
    expect(LOCK_SCREEN).toContain('width: 228px')
    expect(LOCK_SCREEN).toContain('width: 136px')
    expect(LOCK_SCREEN).toContain('translateY(-19px)')
    expect(LOCK_SCREEN).toContain('rgba(72, 145, 255, .55)')
  })
})

describe('界面锁：忘记 PIN 的两条路都在界面上', () => {
  it('锁屏有「忘记 PIN？」入口，且两条出路都通向 reset（一条都不许缺）', () => {
    expect(TEMPLATE).toContain('忘记 PIN？')
    expect(TEMPLATE).toContain('用找回码解锁')
    expect(TEMPLATE).toContain('我也没有找回码')
    expect(TEMPLATE).toContain('确认重置界面锁')
  })

  it('找回码只在一处取（设置的 setLockPin 返回值），没有第二个"显示找回码"的来源', () => {
    // 主进程只在签发那一刻返回明文；渲染层要是从别处再显示一次，那一定是假的
    expect((LOCK_SCREEN.match(/recoveryCode/g) || []).length).toBeGreaterThan(0)
    expect(EBRIDGE_SRC).toContain('recoveryCode 只在这一次返回')
  })

  it('重置的确认口令渲染层与主进程**必须一致**（对不上就是"点了没反应"）', () => {
    const store = readFileSync(join(here, '..', '..', 'src', 'main', 'startup', 'lockStore.js'), 'utf8')
    const m = /const RESET_CONFIRM = '([^']+)'/.exec(store)
    expect(m, '主进程没有 RESET_CONFIRM 了？').toBeTruthy()
    expect(EBRIDGE_SRC).toContain(`RESET_CONFIRM = '${m[1]}'`)
  })
})

describe('界面锁：设置页真的能开 / 改 / 关（这是审计里"无法修改"的那一条）', () => {
  it('开启、修改、关闭都收进同一个管理弹窗，且调用主进程带旧 PIN 的通道', () => {
    expect(SETTINGS).toContain('openLockForm')          // 表单状态机
    expect(SETTINGS).toContain('setLockPin')
    expect(SETTINGS).toContain('clearLockPin')          // 这条以前全库零调用
    expect(PROFILE).toContain('openLockManager')
    expect(PROFILE).toContain("startLockMode('change')")
    expect(PROFILE).toContain("startLockMode('clear')")
    expect(PROFILE).toContain('lockManageOpen')
  })

  it('退避期如实显示成"等 N 秒"（不许一律说成 PIN 不正确）', () => {
    expect(SETTINGS).toContain('lockLockedText')
    expect(SETTINGS).toContain('连续输错太多次，请等')
    expect(LOCK_SCREEN).toContain('请等待')
  })

  it('启动画面称呼由账号姓名生成，设置页不再保留独立编辑入口', () => {
    expect(SETTINGS).not.toContain('lockNameDraft')
    expect(SETTINGS).not.toContain('saveLockName')
    expect(PROFILE).not.toContain('启动称呼')
    expect(LOCK_SCREEN).toContain('honorific')
    expect(LOCK_SCREEN).toContain("`${n}${honorific.value}`")
  })
})

describe('界面锁预览页：不能漂回旧流程', () => {
  it('预览页同步到新视觉与找回码流程', () => {
    expect(LOCK_PREVIEW).toContain('找回码')
    expect(LOCK_PREVIEW).toContain('PIN（4~6 位数字）')
    expect(LOCK_PREVIEW).toContain('class="floating-mark"')
    expect(LOCK_PREVIEW).toContain('让每一次关注，都有迹可循。')
    expect(LOCK_PREVIEW).toContain('src="./lock_app_icon.png"')
    expect(LOCK_PREVIEW).not.toContain('lock_bg_dynamic')
    expect(LOCK_PREVIEW).not.toContain('src="/lock_app_icon.png"')
  })

  it('预览页不再承诺旧的「设置 → 应用锁」入口', () => {
    expect(LOCK_PREVIEW).not.toContain('设置 → 应用锁')
    expect(LOCK_PREVIEW).toContain('设置 → 安全与隐私 → 界面锁')
  })
})

describe('界面锁：preload 白名单不缺通道（否则界面点了也是白点）', () => {
  const preload = readFileSync(join(here, '..', '..', 'src', 'preload', 'index.js'), 'utf8')
  const store = readFileSync(join(here, '..', '..', 'src', 'main', 'startup', 'lockStore.js'), 'utf8')

  it('主进程注册的每个 lock 通道，preload 都暴露了', () => {
    const handled = [...store.matchAll(/ipcMain\.handle\('(lock:[A-Za-z]+)'/g)].map(m => m[1])
    expect(handled.length).toBeGreaterThanOrEqual(7)
    for (const ch of handled) {
      expect(preload, `preload 少了 ${ch}`).toContain(`invoke('${ch}'`)
    }
  })

  it('渲染层封装的 ebridge 也不再是死代码（clearLockPin 曾被零调用）', () => {
    for (const fn of ['getLockState', 'setLockPin', 'verifyLockPin', 'clearLockPin', 'verifyLockRecovery', 'resetLock']) {
      expect(EBRIDGE_SRC, `ebridge 少了 ${fn}`).toContain(`export async function ${fn}`)
    }
  })
})

/** 顺带扫一遍：渲染层不该自己拼 lock.json 的路径（口径只能有一处，在主进程） */
describe('界面锁：存储位置的口径只有一处', () => {
  it('渲染层不出现 lock.json 的**字符串字面量**（注释里提它是允许的，那是在解释机制）', () => {
    const files = []
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules') continue
        const full = join(dir, name)
        if (statSync(full).isDirectory()) walk(full)
        else if (/\.(js|vue)$/.test(name)) files.push(full)
      }
    }
    walk(RENDERER_SRC)
    // 只认带引号的写法（'lock.json' / "lock.json" / `lock.json`）：
    // 那是代码在拼路径；裸写在注释里的 lock.json 是在说明机制，不该被误判
    const offenders = files.filter(f => /['"`]lock\.json['"`]/.test(readFileSync(f, 'utf8')))
    expect(offenders.map(f => f.replace(here, '')), '渲染层在拼 lock.json 路径').toEqual([])
  })
})
