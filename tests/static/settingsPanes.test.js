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
const catalog = read('components/settings/settingsCatalog.js')
const template = settings.slice(0, settings.indexOf('<script setup>'))
const dataPane = read('components/settings/SettingsDataPane.vue')
const dataPaneTemplate = dataPane.slice(0, dataPane.indexOf('<script setup>'))
const encryptionCard = read('components/settings/DataEncryptionCard.vue')
const profilePane = read('components/settings/SettingsProfilePane.vue')
const tabsComponent = read('components/settings/SettingsTabs.vue')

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
const tabsStart = catalog.indexOf('SETTINGS_TABS = [')
const tabsEnd = catalog.indexOf(']', tabsStart)
const TABS_BLOCK = catalog.slice(tabsStart, tabsEnd)
const DECLARED_KEYS = [...TABS_BLOCK.matchAll(/key:\s*'([\w-]+)'/g)].map(m => m[1])
/** 模板里每个 `v-show="activeSettingsTab === 'x'"` 的 section（按出现顺序） */
const SECTION_KEYS = [...template.matchAll(/id="settings-tab-([\w-]+)"/g)].map(m => m[1])
const sectionsStart = catalog.indexOf('SETTINGS_SECTIONS = [')
const sectionsEnd = catalog.indexOf(']', sectionsStart)
const SEARCH_SECTIONS_BLOCK = catalog.slice(sectionsStart, sectionsEnd)
const SEARCH_SECTION_KEYS = [...SEARCH_SECTIONS_BLOCK.matchAll(/key:\s*'([\w-]+)'/g)].map(m => m[1])

describe('设置页 4 栏 · 栏与 section 一一对应', () => {
  it('声明了 4 栏，键互不重复', () => {
    expect(DECLARED_KEYS).toEqual(['profile', 'data', 'ai', 'support'])
    expect(new Set(DECLARED_KEYS).size).toBe(DECLARED_KEYS.length)
  })

  it('每一栏都有一个单列分区，顺序与声明一致（少一个 = 找不到落点）', () => {
    expect(SECTION_KEYS).toEqual(DECLARED_KEYS)
  })

  it('每栏都有中文名，导航图标用 Element 图标而不是 emoji', () => {
    expect([...TABS_BLOCK.matchAll(/label:\s*'([^']+)'/g)]).toHaveLength(4)
    expect(TABS_BLOCK).toContain('icon:')
    expect(TABS_BLOCK).toContain("label: '资料'")
    expect(TABS_BLOCK).toContain("label: '安全与数据'")
    expect(TABS_BLOCK).toContain("label: 'AI'")
    expect(TABS_BLOCK).toContain("label: '关于'")
  })

  it('四个分区同时渲染，只隐藏不销毁正在编辑的表单', () => {
    expect(SECTION_KEYS).toHaveLength(4)
    expect(template).toMatch(/v-show="activeSettingsTab/)
    expect(template).not.toMatch(/v-if="activeSettingsTab/)
  })

  it('设置页使用顶部横向 Tab，不恢复旧 tabs', () => {
    expect(tabsComponent).toContain('class="settings-tabs"')
    expect(template).not.toContain('el-radio-group v-model="activeSettingsTab"')
    expect(template).not.toContain('<el-tabs')
    expect(template).not.toContain('<el-tab-pane')
    expect(tabsComponent).toContain('.settings-tab.is-active')
  })

  it('栏目键全部来自 SETTINGS_TABS，页面里不再有第二份手写清单', () => {
    // 模板里出现过的栏名，必须在声明里 —— 打错一个字的 `'modles'` 会静默变空白栏。
    for (const k of SECTION_KEYS) expect(DECLARED_KEYS).toContain(k)
  })

  it('页面使用居中单列，分区之间有明确节奏', () => {
    expect(settings).toMatch(/max-width:\s*var\(--content-max-reading\)/)
    expect(settings).not.toContain('.settings-section-heading')
    expect(settings).not.toContain('settings-sidebar')
    expect(tabsComponent).toContain('width: min(760px, 100%)')
    expect(tabsComponent).toContain('grid-template-columns: repeat(4, minmax(92px, 1fr))')
    expect(tabsComponent).toContain('.settings-tabs__indicator')
    expect(profilePane).toContain('<SettingsRow')
    expect(profilePane).toContain('profileMeta')
  })

  it('设置搜索区块覆盖折叠项，班级与学期拆分入口', () => {
    expect(SEARCH_SECTION_KEYS).toHaveLength(28)
    expect(SEARCH_SECTION_KEYS).toContain('sec-class')
    expect(SEARCH_SECTION_KEYS).toContain('sec-semester')
    expect(SEARCH_SECTION_KEYS).toContain('sec-import')
    expect(SEARCH_SECTION_KEYS).toContain('sec-net')
    expect(SEARCH_SECTION_KEYS).toContain('sec-reset')
    expect(SEARCH_SECTION_KEYS).toContain('action-check-update')
    expect(SEARCH_SECTION_KEYS).toContain('action-open-lock')
    expect(SEARCH_SECTION_KEYS).toContain('action-storage-details')
    expect(SEARCH_SECTIONS_BLOCK).toContain("title: '班级概览'")
    expect(SEARCH_SECTIONS_BLOCK).toContain("title: '学期与摸排'")
  })

  it('班级概览使用紧凑网格，工作范围只从顶栏切换', () => {
    expect(profilePane).toContain('class-grid')
    expect(profilePane).toContain('@click="openClassInfo(c)"')
    expect(profilePane).toContain('class-chip__more')
    expect(profilePane).toContain('由页面顶部的「工作范围」统一切换')
    expect(profilePane).not.toContain('v-model="settingsForm.semesterLabel"')
    expect(profilePane).not.toContain('headTeacher')
  })

  it('界面锁只保留状态行和一个管理弹窗，启动称呼不再单独编辑', () => {
    expect(profilePane).toContain('label="界面锁"')
    expect(profilePane).toContain('lockManageOpen')
    expect(profilePane).toContain('锁定时机')
    expect(profilePane).toContain('PIN 与恢复')
    expect(profilePane).not.toContain('启动称呼')
  })

  it('关于页固定为授权、更新、重置、反馈、关于本程序五块，指南只留问号入口', () => {
    const about = read('components/settings/SettingsAboutPane.vue')
    expect((about.match(/<el-card/g) || [])).toHaveLength(5)
    expect(about).toContain('授权与升级')
    expect(about).toContain('软件更新')
    expect(about).toContain('问题反馈与优化建议')
    expect(about).toContain('恢复出厂设置')
    expect(about).toContain('关于本程序')
    expect(about).not.toContain('使用指南')
    expect(settings).not.toContain("title: '使用指南'")
  })

  it('重置入口只留在关于页，位于软件更新与关于本程序之间，并保留危险确认', () => {
    const about = read('components/settings/SettingsAboutPane.vue')
    const updateAt = about.indexOf('id="sec-update"')
    const resetAt = about.indexOf('id="sec-reset"')
    const detailsAt = about.indexOf('id="sec-details"')
    expect(updateAt).toBeGreaterThan(-1)
    expect(resetAt).toBeGreaterThan(updateAt)
    expect(detailsAt).toBeGreaterThan(resetAt)
    expect(about).toContain('factoryReset')
    expect(settings).not.toContain("key: 'reset'")
    expect(settings).toContain('ElMessageBox.prompt')
    expect(settings).toContain('删除全部')
  })

  it('设置变更写入现有操作日志，敏感字段被白名单挡在外面', () => {
    const start = settings.indexOf('const SETTINGS_LOG_FIELDS')
    const end = settings.indexOf(']', start)
    const whitelist = settings.slice(start, end)
    expect(settings).toContain('logChangeTo')
    expect(settings).toContain('collection: \'settings\'')
    expect(settings).toContain('settings-recent')
    expect(whitelist).not.toContain("'pin'")
    expect(whitelist).not.toContain('recoveryCode')
    expect(whitelist).not.toContain('license')
    expect(read('views/Logs.vue')).toContain('route.query.module')
  })

  it('搜索能直达动作，恢复默认只开放安全与 AI', () => {
    const actions = [...SEARCH_SECTIONS_BLOCK.matchAll(/actionName:\s*'([^']+)'/g)].map(m => m[1])
    expect(actions.length).toBeGreaterThanOrEqual(10)
    expect(actions).toContain('check-update')
    expect(actions).toContain('open-data-dir')
    expect(actions).toContain('open-lock')
    expect(actions).toContain('restore-security')
    expect(actions).toContain('restore-ai')
    expect(settings).toContain('const SECTION_RESET_INFO')
    expect(settings).toContain('恢复本节默认')
    expect(settings).not.toMatch(/tab:\s*'reset'[\s\S]{0,80}restore-/)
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
    // 别名与归一已随批次 B 拆进 settingsCatalog.js（Settings.vue 只 import）。
    const at = catalog.indexOf('const LEGACY_TAB_ALIAS = {')
    expect(at, '别名表不见了').toBeGreaterThan(-1)
    const aliasBlock = catalog.slice(at, catalog.indexOf('}', at) + 1)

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
    expect(catalog).toMatch(/return SETTINGS_TAB_KEYS\.includes\(t\) \? t : 'profile'/)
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

  it('设置页反馈与诊断入口不再恢复旧的 SMTP 发送模式', () => {
    expect(code).not.toContain('exportPackage')
    expect(code).not.toContain('saveFeedbackPackage')
    expect(code).not.toContain('buildDiagnosticsPayload')
    expect(code).not.toContain('components/feedback/FeedbackDialog.vue')
    expect(code).not.toContain('openFeedback')
    const about = read('components/settings/SettingsAboutPane.vue')
    expect(about).toContain('问题反馈与优化建议')
    expect(about).toContain('<SupportFeedbackDialog')
    expect(about).not.toContain('SMTP')
    const shared = read('components/feedback/SupportFeedbackDialog.vue')
    expect(shared).toContain('exportDiagnosticPackage')
    expect(shared).toContain('导出反馈包')
    expect(shared).not.toContain('SMTP')
    const errorPrompt = read('components/feedback/ErrorFeedbackPrompt.vue')
    expect(errorPrompt).toContain('<SupportFeedbackDialog')
    expect(errorPrompt).not.toContain('./FeedbackDialog.vue')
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
    expect(aiPane).toContain('<ModelPanel')
    // 联网开关移到安全栏
    expect(settings).toContain('<NetPanel />')
    expect(aiPane).not.toContain('<NetPanel />')
    // 数据体检留在数据栏，支持/关于栏不再承载
    expect(dataPane).toContain('<DataCheckPanel')
    expect(template).toContain('id="settings-tab-support"')
    expect(settings).not.toContain('<DataCheckPanel')
    // 面板本体确实存在（不是只写了标签没建文件）
    expect(existsSync(abs('components/model/ModelPanel.vue'))).toBe(true)
    expect(existsSync(abs('components/settings/DataCheckPanel.vue'))).toBe(true)
    const about = read('components/settings/SettingsAboutPane.vue')
    const support = read('components/feedback/SupportFeedbackDialog.vue')
    const feedbackUtils = read('utils/feedback.js')
    expect(support).toContain('复制开发者微信')
    expect(support).toContain('复制开发者邮箱')
    expect(feedbackUtils).toContain("DEVELOPER_WECHAT = 'KDS18808748782'")
    expect(feedbackUtils).toContain("DEVELOPER_EMAIL = DEFAULT_FEEDBACK_EMAIL")
    expect(about).toContain('恢复出厂设置')
    expect(about).toContain('runUpdatePrimary')
    const dataCheck = read('components/settings/DataCheckPanel.vue')
    expect(dataCheck).toContain('合并重复')
    expect(dataCheck).toContain('duplicateStudentGroups')
    expect(dataPane).toContain('完整备份（含全部数据）')
    expect(dataPane).toContain('从完整备份恢复')
    expect(settings).toContain('settings-search__item-sep')
  })
})

describe('设置页 · 数据栏入口与危险操作分层', () => {
  it('数据栏包含批量导入与三块数据管理，不直接承载恢复出厂动作', () => {
    expect(dataPaneTemplate).toContain('id="sec-import"')
    expect(dataPaneTemplate).toContain('打开导入中心')
    expect(dataPaneTemplate).toContain('id="sec-backup"')
    expect(dataPaneTemplate).toContain('<DataEncryptionCard')
    expect(encryptionCard).toContain('id="sec-encryption"')
    expect(dataPaneTemplate).toContain('完整备份（含全部数据）')
    expect(dataPaneTemplate).toContain('从完整备份恢复')
    // B-20：旧版 JSON 入口与功能已移除。
    expect(dataPaneTemplate).not.toContain('导入旧版 JSON')
    expect(dataPaneTemplate).toContain('id="sec-storage"')
    expect(dataPaneTemplate).toContain('id="sec-health"')
    expect(dataPaneTemplate).toContain('<DataCheckPanel')
    expect(dataPaneTemplate).not.toContain('自动备份')
    expect(dataPaneTemplate).not.toContain('导出加密备份')
    expect(dataPaneTemplate).not.toContain('factoryReset')
  })

  it('数据明细用下拉小胶囊，每类都有真实动作', () => {
    expect(dataPaneTemplate).toContain('storageCategories')
    expect(dataPaneTemplate).toContain('storage-toggle')
    expect(dataPaneTemplate).toContain('storage-pill')
    expect(dataPaneTemplate).toContain('storageOpen')
    expect(dataPane).toContain("label: '学生与业务记录'")
    expect(dataPane).toContain("label: '缓存与临时文件'")
    expect(dataPane).toContain('cleanable: true')
    expect(dataPane).toContain('cleanupStorageCategory')
    expect(dataPane).toContain("key: 'cache'")
    expect(dataPane).toContain("key: 'diagnostics'")
    expect(dataPane).toContain("actionLabel: '去数据体检'")
    expect(dataPane).toContain("actionLabel: '打开备份目录'")
    expect(dataPane).toContain('外部备份目录只显示路径')
  })
})
