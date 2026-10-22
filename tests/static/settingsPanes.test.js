import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 批次六 · 设置页重排（上部导航栏）；批次九 · 7 栏并成 4 栏；v2.5.6 为「AI 与模型」独立成栏。
 *
 * node 环境没有 DOM，`.vue` 只能按源码核 —— 所以核的是**接线**：
 * 栏与 section 对不对得上、链接指向的栏名是不是真有这一栏、撤掉的东西有没有
 * 悄悄回来。每条断言都对着界面上一种具体样子。
 *
 * **为什么从 7 栏并成 4 栏**（批次九）：原七栏里三栏各自只有一个控件
 * （个人信息＝一个姓名、显示＝一个三选一、网络＝一个开关），各占一整页九成留白，
 * 而「数据与备份」一栏四块内容、七百来字。用户找「改深色」要点进「显示」、
 * 找「改名字」要点进「个人信息」—— 得先猜栏名。并栏只**减栏、不减功能**：
 * key 一个不新造也一个不删（`profile`/`models`/`data`/`tier` 原样），
 * 被并掉的那三个键进 `LEGACY_TAB_ALIAS`，所以已经发出去的旧地址照旧可用。
 * 下面这些断言的数目字跟着 7 → 4 一起改，是"接线"事实变了，不是放宽。
 *
 * 这一页此前是一个 el-tabs（常用设置 / 系统管理），内容按"是哪一批加进来的"
 * 分屏，于是"系统管理"那一屏堆了十来张卡。重排之后最容易出的错有三种，
 * 都是"看着没问题"的那种：
 *   ① 加了栏、忘了加 section（或反过来）→ 点到那一栏是空白，控制台一个字没有；
 *   ② 别处跳进来的 `?tab=` 写了个不存在的键 → normalizeTab 悄悄回落到第一栏，
 *      人以为"设置页把我带错地方了"，而代码里看不出错；
 *   ③ 撤掉的卡只删了模板、逻辑留着（或反过来）→ 死代码越积越多，
 *      下一个人会照着一个"其实不生效"的写法再抄一遍。
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(HERE, '../../src/renderer/src')
const read = (p) => readFileSync(resolve(SRC, p), 'utf8')
const abs = (p) => resolve(SRC, p)

const settings = read('views/Settings.vue')
const template = settings.slice(0, settings.indexOf('<script setup>'))
const dataPane = read('components/settings/SettingsDataPane.vue')
const dataPaneTemplate = dataPane.slice(0, dataPane.indexOf('<script setup>'))
const profilePane = read('components/settings/SettingsProfilePane.vue')

/**
 * 注释抹成空白（保住行号）。
 *
 * 这一页的注释里会**点名**那几个已经撤掉的符号（"留着 scanAlerts / DEFAULT_RULES
 * 的引用只会让人以为界面上还能调"），那是在解释为什么撤，不是在用它。
 * 不剥注释的话，"这些符号不许回来"的断言就退化成"注释里不许提这个词" ——
 * 于是最该留住的那段说明反而会被删掉。
 */
const stripComments = (t) => t
  .replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
  .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
  .replace(/^[ \t]*\/\/.*$/gm, m => m.replace(/[^\n]/g, ' '))
const code = stripComments(settings)

/** `const SETTINGS_TABS = [...]` 里声明的栏（键与顺序） */
const tabsStart = settings.indexOf('const SETTINGS_TABS = [')
const tabsEnd = settings.indexOf(']', tabsStart)
const TABS_BLOCK = settings.slice(tabsStart, tabsEnd)
const DECLARED_KEYS = [...TABS_BLOCK.matchAll(/key:\s*'([\w-]+)'/g)].map(m => m[1])
/** 模板里每个 `v-show="activeSettingsTab === 'x'"` 的 section（按出现顺序） */
const SECTION_KEYS = [...template.matchAll(/id="settings-tab-([\w-]+)"/g)].map(m => m[1])
const sectionsStart = settings.indexOf('const SETTINGS_SECTIONS = [')
const sectionsEnd = settings.indexOf(']', sectionsStart)
const SEARCH_SECTIONS_BLOCK = settings.slice(sectionsStart, sectionsEnd)
const SEARCH_SECTION_KEYS = [...SEARCH_SECTIONS_BLOCK.matchAll(/key:\s*'([\w-]+)'/g)].map(m => m[1])

describe('设置页 5 栏 · 栏与 section 一一对应', () => {
  it('声明了 5 栏，键互不重复', () => {
    expect(DECLARED_KEYS).toEqual(['profile', 'security', 'ai', 'data', 'support'])
    expect(new Set(DECLARED_KEYS).size).toBe(DECLARED_KEYS.length)
  })

  it('每一栏都有一个单列分区，顺序与声明一致（少一个 = 找不到落点）', () => {
    expect(SECTION_KEYS).toEqual(DECLARED_KEYS)
  })

  it('每栏都有中文名，导航图标用 Element 图标而不是 emoji', () => {
    expect([...TABS_BLOCK.matchAll(/label:\s*'([^']+)'/g)]).toHaveLength(5)
    expect(TABS_BLOCK).toContain('icon:')
    expect(TABS_BLOCK).toContain("label: '个人资料与班级'")
    expect(TABS_BLOCK).toContain("label: '安全与隐私'")
    expect(TABS_BLOCK).toContain("label: 'AI 与模型'")
    expect(TABS_BLOCK).toContain("label: '数据与备份'")
    expect(TABS_BLOCK).toContain("label: '支持与关于'")
  })

  it('五个分区同时渲染，只隐藏不销毁正在编辑的表单', () => {
    expect(SECTION_KEYS).toHaveLength(5)
    expect(template).toMatch(/v-show="activeSettingsTab/)
    expect(template).not.toMatch(/v-if="activeSettingsTab/)
  })

  it('设置页使用顶部横向 Tab，不恢复旧 tabs', () => {
    expect(template).toContain('class="settings-tabs"')
    expect(template).not.toContain('el-radio-group v-model="activeSettingsTab"')
    expect(template).not.toContain('<el-tabs')
    expect(template).not.toContain('<el-tab-pane')
    expect(settings).toContain('.settings-tab.is-active')
  })

  it('栏目键全部来自 SETTINGS_TABS，页面里不再有第二份手写清单', () => {
    // 模板里出现过的栏名，必须在声明里 —— 打错一个字的 `'modles'` 会静默变空白栏。
    for (const k of SECTION_KEYS) expect(DECLARED_KEYS).toContain(k)
  })

  it('页面使用居中单列，分区之间有明确节奏', () => {
    expect(settings).toMatch(/max-width:\s*var\(--content-max-reading\)/)
    expect(settings).toContain('.settings-section-heading')
    expect(settings).not.toContain('settings-sidebar')
    expect(settings).toContain('margin-top: 20px')
  })

  it('设置搜索区块覆盖折叠项，班级与学期拆分入口', () => {
    expect(SEARCH_SECTION_KEYS).toHaveLength(13)
    expect(SEARCH_SECTION_KEYS).toContain('sec-class')
    expect(SEARCH_SECTION_KEYS).toContain('sec-semester')
    expect(SEARCH_SECTIONS_BLOCK).toContain("title: '班级概览'")
    expect(SEARCH_SECTIONS_BLOCK).toContain("title: '学期与摸排'")
  })

  it('搜索高亮能命中子组件里的卡片（规则不能留在 scoped 里）', () => {
    const globalStyle = settings.slice(settings.lastIndexOf('<style>'))
    expect(globalStyle).toContain('.settings-card--flash')
    expect(globalStyle).toContain('@keyframes settings-flash')
  })
})

describe('设置页 4 栏 · 别的页面跳进来的 ?tab= 必须真的存在', () => {
  it('别名表把老的几个 tab 名接住，认不出来的回第一栏而不是留白', () => {
    // 不逐字钉整张表（下次改个空格就白红一次），改成"抓表 + 逐条断言"。
    const at = settings.indexOf('const LEGACY_TAB_ALIAS = {')
    expect(at, '别名表不见了').toBeGreaterThan(-1)
    const aliasBlock = settings.slice(at, settings.indexOf('}', at) + 1)

    // v2.5.6：模型与联网独立成「AI 与模型」；旧 models / net 地址跟过去。
    // 旧地址仍要落到正确的新栏，否则已发出的链接会静默回第一栏。
    expect(aliasBlock).toMatch(/models:\s*'ai'/)
    expect(aliasBlock).toMatch(/net:\s*'ai'/)
    expect(aliasBlock).toMatch(/tier:\s*'support'/)
    expect(aliasBlock).toMatch(/class:\s*'profile'/)
    expect(aliasBlock).toMatch(/display:\s*'profile'/)
    expect(aliasBlock).toMatch(/common:\s*'profile'/)
    expect(aliasBlock).toMatch(/sys:\s*'support'/)
    // 别名指向的必须是真栏目（写错成 'modles' 会静默回落到第一栏）
    for (const m of aliasBlock.matchAll(/'([\w-]+)'/g)) {
      expect(DECLARED_KEYS, `别名指向的 '${m[1]}' 不是一栏`).toContain(m[1])
    }
    expect(settings).toMatch(/return SETTINGS_TAB_KEYS\.includes\(t\) \? t : 'profile'/)
  })

  it('地址栏里的 tab 变了要跟着切（页内 push 也要生效）', () => {
    expect(settings).toMatch(/watch\(\(\) => \[route\.query\.tab, route\.query\.section\]/)
  })

  it('全仓每个 `path: \'/settings\', query: { tab: … }` 指的都是真栏目', () => {
    // 这是"跨文件的口径"：链接散在 App / TrialBadge / AiChatPanel 里，
    // 谁写错一个键，跳过去只会安静地落在第一栏，而代码看着完全正常。
    const files = [
      'App.vue',
      'components/layout/TrialBadge.vue',
      'components/ai/AiChatPanel.vue'
    ]
    let found = 0
    for (const f of files) {
      const text = read(f)
      for (const m of text.matchAll(/path:\s*'\/settings'[\s\S]{0,60}?tab:\s*'([\w-]+)'/g)) {
        found += 1
        expect(DECLARED_KEYS, `${f} 里的 tab:'${m[1]}' 不是一栏`).toContain(m[1])
      }
    }
    // 至少要检查到链接，否则上面那个循环是空转（"因为没数据而通过"）
    expect(found).toBeGreaterThanOrEqual(2)
  })

  it('身份卡上的「去班级清单」先切栏再滚动（并栏后这一步改为"保证地址栏与刷新后仍在这一栏"）', () => {
    expect(settings).toContain('<SettingsProfilePane')
    const fn = profilePane.slice(profilePane.indexOf('async function focusClassCard'))
    expect(fn).toContain("await router.replace({ query: { ...route.query, tab: 'profile' } })")
    expect(fn).toContain('await nextTick()')
    expect(fn.indexOf('nextTick')).toBeLessThan(fn.indexOf('scrollIntoView'))
  })
})

describe('批次六撤掉的东西不许悄悄回来', () => {
  it('预警规则卡与它的整块逻辑都撤了（那些开关本来就不生效）', () => {
    expect(code).not.toContain('alertForm')
    expect(code).not.toContain('saveAlerts')
    expect(code).not.toContain('resetAlerts')
    expect(code).not.toContain('DEFAULT_THRESHOLDS')
    expect(code).not.toContain('SEV_LABEL')
    // 连引用也一起摘了 —— 留着 import 会让人以为界面上还能调
    expect(code).not.toContain('scanAlerts')
    expect(code).not.toContain('DEFAULT_RULES')
    expect(code).not.toContain("from '../utils/ai/alertPanel'")
  })

  it('档位矩阵不再手抄一份（唯一来源 featureFlags；离线对比表保留给 AI 面板，升级入口开推广页）', () => {
    expect(code).not.toContain('licenseMatrix')
    // 协作版已经是 team 的旧名（名字单一多数派：见 tests/tierDoc.test.js）
    expect(code).not.toContain('协作版')
    expect(code).not.toContain('multi_dev')
    // 「升级档位」走 GitHub Pages 上的推广页（含档位对比/下载/升级引导），
    // 经 window.open 交给主进程的 openExternalGuarded（遵守联网闸门）；
    // 离线档位表（utils/tierDoc.js）不再从这里调，保留给 AI 面板「看档位对比」。
    expect(code).toContain('window.open(LANDING_URL')
    expect(code).toContain("import { APP_VERSION, LANDING_URL } from '../utils/version'")
    expect(code).not.toContain('await openTierDoc()')
    expect(code).not.toContain("router.push('/upgrade')")
    expect(code).not.toContain("router.push('/trial-preview')")
  })

  it('两页各自的"哪一档有什么"已经删掉，路由里也没有它们', () => {
    expect(existsSync(abs('views/Upgrade.vue'))).toBe(false)
    expect(existsSync(abs('views/TrialPreview.vue'))).toBe(false)
    const router = read('router/index.js')
    expect(router).not.toContain("path: '/upgrade'")
    expect(router).not.toContain("path: '/trial-preview'")
  })

  it('「一键导出诊断包」撤了（与反馈对话框里的"附带诊断信息"、导出诊断信息是三处同一件事）', () => {
    expect(code).not.toContain('exportPackage')
    expect(code).not.toContain('exportingPackage')
    // 反馈包里那份诊断照旧：走的是同一个 payload 构造函数
    expect(code).toContain('saveFeedbackPackage')
    expect(code).toContain('buildDiagnosticsPayload')
  })

  it('反馈对话框：发件 SMTP 设置卡在对话框里（2.3.4 E5 用户自备 SMTP），授权码只进主进程', () => {
    // 1.4 曾由应用内置中继直发（授权码硬编码随包分发，2.3.4 E5 撤销）；
    // E5 起首次发反馈在对话框里填自己的 SMTP（存本机 userData，主进程持有），
    // 对话框有授权码输入框是**有意的**——但渲染层不许自己持久化它。
    const dlg = read('components/feedback/FeedbackDialog.vue')
    expect(dlg).not.toContain('接收反馈的邮箱')
    expect(dlg).not.toContain("$emit('update:email'")
    expect(dlg).toContain('授权码')
    expect(dlg).toContain('feedbackGetSmtpStatus')
    expect(dlg).toContain('feedbackSaveSmtp')
    expect(dlg).toContain('发送验证码')
    expect(dlg).toContain('feedbackSendCode')
    expect(dlg).toContain('feedbackVerifyCode')
    expect(dlg).toContain('includeDiagnostics')
    expect(dlg).toContain('连接网络并发送')
    // 授权码不许落渲染层存储（status 掩码 / 只写不读回的守卫在 feedbackIpc/smtpStore 的用例里）
    expect(dlg).not.toContain('localStorage')
    expect(dlg).not.toContain('sessionStorage')
    // 设置页承载接收邮箱；主进程侧不再有内置中继凭据
    expect(code).toContain('saveFeedbackEmailDirect')
    expect(code).not.toContain('saveSmtpConfig')
    expect(code).not.toContain('SMTP 服务器')
    expect(code).not.toContain('授权码')
  })

  it('「提前结束试用」两个入口都没了（一年点不到一次的事不占卡面）', () => {
    expect(code).not.toContain('confirmEndTrial')
    expect(stripComments(read('components/layout/TrialBadge.vue'))).not.toContain('confirmEndTrial')
  })

  it('「本地模型」「数据体检」搬进来的**是同一个组件**，不是复制一份内容', () => {
    const models = read('views/ModelHub.vue')
    const health = read('views/Health.vue')
    expect(models).toContain('<ModelPanel />')
    expect(health).toContain('<DataCheckPanel />')
    // v2.5.7：AI 栏独立成 SettingsAiPane；组件本体仍是同一个（不是复制一份）
    expect(settings).toContain('<SettingsAiPane />')
    const aiPane = read('components/settings/SettingsAiPane.vue')
    expect(aiPane).toContain('<ModelPanel />')
    expect(aiPane).toContain('<NetPanel />')
    // 2026-10-22：数据体检从「数据」栏移到「支持与诊断」，数据栏只留备份与存储。
    expect(settings).toMatch(/<DataCheckPanel\b[^>]*\/>/)
    expect(template).toContain('id="settings-tab-support"')
    expect(dataPane).not.toContain('DataCheckPanel')
    // 面板本体确实存在（不是只写了标签没建文件）
    expect(existsSync(abs('components/model/ModelPanel.vue'))).toBe(true)
    expect(existsSync(abs('components/settings/DataCheckPanel.vue'))).toBe(true)
    // 支持与诊断改为状态行：诊断包、环境信息、反馈、指南各一行；更新独立成“软件更新”
    const about = read('components/settings/SettingsAboutPane.vue')
    expect(about).toContain('支持与诊断')
    expect(about).toContain('导出诊断包')
    expect(about).toContain('复制环境信息')
    expect(about).toContain('软件更新')
    const dataCheck = read('components/settings/DataCheckPanel.vue')
    expect(dataCheck).toContain('合并重复')
    expect(dataCheck).toContain('duplicateStudentGroups')
    expect(dataPane).toContain('检查备份')
    expect(settings).toContain('validateBackup')
    expect(settings).toContain('settings-search__item-sep')
  })
})

describe('批次六 · 两处"出场条件"必须说得出理由', () => {
  it('升级留底不再独占一张卡，只在数据与存储里有东西时露一行', () => {
    expect(template).not.toContain('id="sec-migrate"')
    expect(settings).not.toContain('showMigrationCard')
    expect(settings).not.toContain('recheckMigration')

    const storage = dataPaneTemplate.slice(
      dataPaneTemplate.indexOf('id="sec-storage"'),
      dataPaneTemplate.indexOf('</el-card>', dataPaneTemplate.indexOf('id="sec-storage"'))
    )
    expect(storage).toContain('v-if="showMigrationBackupRow"')
    expect(storage).toContain('{{ migrationBackupText }}')
    expect(storage).toContain('@click="exportMigrationBackup"')
    expect(storage).toContain('@click="clearMigrationBackupAsk"')

    const c = settings.slice(settings.indexOf('const showMigrationBackupRow'), settings.indexOf('async function loadMigrationBackup'))
    // 只因为"升级前自动留底"有东西或异常才出现；迁移失败的重试与当前数据导出在 App.vue 顶部提示条。
    expect(c).toContain("migrationBackup.value.reason !== 'none'")
    // 先用模块缓存同步取一次，别等 onMounted —— 否则会先画出来再抹掉
    // （落点 0.4 换成 IndexedDB 之后，只有缓存能同步给值）
    expect(settings).toMatch(/const migrationBackup = ref\(peekMigrationBackupInfo\(\)\)/)

    const app = read('App.vue')
    expect(app).toContain('store.migrationError')
    expect(app).toContain('retryMigration')
    expect(app).toContain('导出数据留底')
  })

  it('换机与备份卡：卡面留两个动词 + 更新前备份那一行（后路不能被折进详情）', () => {
    expect(dataPaneTemplate).toContain('data-actions--primary')
    expect(dataPaneTemplate).toContain('togglePreUpdate')
    expect(dataPaneTemplate).toContain('{{ preUpdateLabel }}')
    // 列表默认收起，但那一行话是卡面上的
    expect(settings).toMatch(/const preUpdateOpen = ref\(false\)/)
    // 恢复出厂在详情最底下，不跟"备份到文件"并排
    const details = dataPaneTemplate.slice(
      dataPaneTemplate.indexOf('data-details'),
      dataPaneTemplate.indexOf('</el-card>', dataPaneTemplate.indexOf('data-details'))
    )
    expect(details).toContain('danger-block')
    expect(details.indexOf('danger-block')).toBeGreaterThan(details.indexOf('log-retention'))
  })

  it('卡面上的状态行只指向卡面上看得见的按钮（截图复查抓到的：还说"点上面的「立即备份一次」"）', () => {
    // 批次六把这排平铺的按钮收进「详情与更多操作」之后，「上次自动备份：还没备份过 ——
    // 也可以点上面的「立即备份一次」」这句话就成了"让人去找一个折起来的按钮"。
    // 这类错误测试断言不到（文案在 JS 里，按钮在模板里），只有看图才看得见 ——
    // 所以这条守的是"**那句话不许再提这个名字**"，而不是按钮本身。
    const details = dataPaneTemplate.slice(
      dataPaneTemplate.indexOf('data-details'),
      dataPaneTemplate.indexOf('</el-collapse>', dataPaneTemplate.indexOf('data-details'))
    )
    expect(details).toContain('立即备份一次') // 按钮还在，只是折进去了
    const idle0 = settings.slice(settings.indexOf('上次自动备份：还没备份过'))
    const line = idle0.slice(0, idle0.indexOf('\n'))
    expect(line).not.toContain('立即备份一次')
    expect(line).toContain('备份到文件') // 指的是卡面上真有的那一个
  })
})
