import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 批次六 · 设置页重排（上部导航栏 · 6 栏）。
 *
 * node 环境没有 DOM，`.vue` 只能按源码核 —— 所以核的是**接线**：
 * 栏与 section 对不对得上、链接指向的栏名是不是真有这一栏、撤掉的东西有没有
 * 悄悄回来。每条断言都对着界面上一种具体样子。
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
const SRC = resolve(HERE, '../src/renderer/src')
const read = (p) => readFileSync(resolve(SRC, p), 'utf8')
const abs = (p) => resolve(SRC, p)

const settings = read('views/Settings.vue')
const template = settings.slice(0, settings.indexOf('<script setup>'))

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
const SECTION_KEYS = [...template.matchAll(/v-show="activeSettingsTab === '([\w-]+)'"/g)].map(m => m[1])

describe('设置页 7 栏 · 栏与 section 一一对应', () => {
  it('声明了 7 栏，键互不重复', () => {
    expect(DECLARED_KEYS).toEqual(['profile', 'class', 'display', 'models', 'net', 'data', 'tier'])
    expect(new Set(DECLARED_KEYS).size).toBe(DECLARED_KEYS.length)
  })

  it('每一栏都有一个 section，顺序与声明一致（少一个 = 点进去空白）', () => {
    expect(SECTION_KEYS).toEqual(DECLARED_KEYS)
  })

  it('每栏都有中文名与图标（导航条是渲染这一份，不是模板里手写死的）', () => {
    expect([...TABS_BLOCK.matchAll(/label:\s*'([^']+)'/g)]).toHaveLength(7)
    expect([...TABS_BLOCK.matchAll(/icon:\s*'([^']+)'/g)]).toHaveLength(7)
    expect(TABS_BLOCK).toContain("label: '网络'")
    expect(TABS_BLOCK).toContain("label: '数据与备份'")
    expect(TABS_BLOCK).toContain("label: '授权与帮助'")
  })

  it('切栏用 v-show 而不是 v-if（v-if 会把填了一半的表单当场销毁）', () => {
    expect(SECTION_KEYS).toHaveLength(7)
    expect(template).not.toMatch(/v-if="activeSettingsTab/)
  })

  it('导航条是 el-radio-group + el-radio-button（键盘可达由 EP 提供，不自己写按钮）', () => {
    const nav = template.slice(template.indexOf('<nav class="settings-nav"'), template.indexOf('</nav>'))
    expect(nav).toContain('<el-radio-group')
    expect(nav).toContain('<el-radio-button')
    expect(nav).toContain('v-model="activeSettingsTab"')
    expect(nav).toContain(':value="t.key"')
    // 旧的两层 tabs 结构不许回来
    expect(template).not.toContain('<el-tabs')
    expect(template).not.toContain('<el-tab-pane')
  })

  it('栏目键全部来自 SETTINGS_TABS，页面里不再有第二份手写清单', () => {
    // 模板里出现过的栏名，必须在声明里 —— 打错一个字的 `'modles'` 会静默变空白栏。
    for (const k of SECTION_KEYS) expect(DECLARED_KEYS).toContain(k)
  })

  it('导航条六栏等宽，右端与下面的卡片齐平（靠 CSS 撑着，测试只能核规则在不在）', () => {
    // 这条守卫是看图看出来的：el-radio-button 默认按内容宽排，
    // 六段实测 116/131/86/116/131/131 —— 控件右端比卡片短 209px，
    // 而外层那个 flex 容器本来就是 920（= 卡片宽），所以**只量容器会量不出来**。
    // node 环境量不到真实宽度，这里只能保证那两条规则没被顺手删掉；
    // 真正的几何由 `.tmp-probe/b6probe.cjs` 在打包后的 exe 上量（六段合计 = 卡片宽）。
    const group = settings.slice(settings.indexOf('.settings-nav__group'))
    const block = group.slice(0, group.indexOf('.settings-pane'))
    expect(block).toMatch(/:deep\(\.el-radio-button\)\s*\{[^}]*flex:\s*1/)
    expect(block).toMatch(/:deep\(\.el-radio-button__inner\)\s*\{[^}]*width:\s*100%/)
    // 窄窗口下先压缩、压不住才换行：min-width 必须允许收缩
    expect(block).toMatch(/min-width:\s*0/)
  })
})

describe('设置页 6 栏 · 别的页面跳进来的 ?tab= 必须真的存在', () => {
  it('别名表把老的两个 tab 名接住，认不出来的回第一栏而不是留白', () => {
    expect(settings).toMatch(/const LEGACY_TAB_ALIAS = \{ common: 'class', sys: 'tier' \}/)
    expect(settings).toMatch(/return SETTINGS_TAB_KEYS\.includes\(t\) \? t : 'profile'/)
  })

  it('地址栏里的 tab 变了要跟着切（页内 push 也要生效）', () => {
    expect(settings).toMatch(/watch\(\(\) => route\.query\.tab/)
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

  it('身份卡上的「去班级清单」先切栏再滚动（班级卡那时还是 display:none）', () => {
    const fn = settings.slice(settings.indexOf('async function focusClassCard'), settings.indexOf('onMounted('))
    expect(fn).toContain("await router.replace({ query: { ...route.query, tab: 'class' } })")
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

  it('档位矩阵不再手抄一份（唯一来源是 featureFlags，对比页由 utils/tierDoc.js 现算）', () => {
    expect(code).not.toContain('licenseMatrix')
    // 协作版已经是 team 的旧名（名字单一多数派：见 tests/tierDoc.test.js）
    expect(code).not.toContain('协作版')
    expect(code).not.toContain('multi_dev')
    // 升级入口走浏览器，不再 router.push('/upgrade')
    expect(code).toContain('await openTierDoc()')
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

  it('接收反馈的邮箱搬进了反馈对话框：设置页只剩"存"', () => {
    // 对话框那边有输入框、有 update:email
    const dlg = read('components/feedback/FeedbackDialog.vue')
    expect(dlg).toContain("@change=\"$emit('update:email', emailDraft)\"")
    expect(dlg).toContain('接收反馈的邮箱')
    // 设置页把事件接上了，但自己不再画那个框（.feedback-email 的样式一并撤掉）
    expect(code).toContain('@update:email="saveFeedbackEmail"')
    expect(code).not.toContain('class="feedback-email"')
    expect(code).not.toContain('.feedback-email__label')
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
    expect(settings).toContain('<ModelPanel />')
    expect(settings).toContain('<DataCheckPanel />')
    // 面板本体确实存在（不是只写了标签没建文件）
    expect(existsSync(abs('components/model/ModelPanel.vue'))).toBe(true)
    expect(existsSync(abs('components/settings/DataCheckPanel.vue'))).toBe(true)
  })
})

describe('批次六 · 两处"出场条件"必须说得出理由', () => {
  it('数据迁移卡：没有留底、也没出错时整张卡不出现', () => {
    expect(template).toMatch(/<el-card v-if="showMigrationCard"/)
    const c = settings.slice(settings.indexOf('const showMigrationCard'), settings.indexOf('function loadMigrationBackup'))
    // 三种出场：迁出问题 / 有留底 / 留底读不出来（corrupt、unavailable）
    expect(c).toContain('migrationProblem.value')
    expect(c).toContain("migrationBackup.value.reason !== 'none'")
    // 同步读一次，别等 onMounted —— 否则会先画出来再抹掉
    expect(settings).toMatch(/const migrationBackup = ref\(migrationBackupInfo\(\)\)/)
  })

  it('换机与备份卡：卡面留两个动词 + 更新前备份那一行（后路不能被折进详情）', () => {
    expect(template).toContain('data-actions--primary')
    expect(template).toContain('togglePreUpdate')
    expect(template).toContain('{{ preUpdateLabel }}')
    // 列表默认收起，但那一行话是卡面上的
    expect(settings).toMatch(/const preUpdateOpen = ref\(false\)/)
    // 恢复出厂在详情最底下，不跟"备份到文件"并排
    const details = template.slice(template.indexOf('data-details'), template.indexOf('</el-card>', template.indexOf('data-details')))
    expect(details).toContain('danger-block')
    expect(details.indexOf('danger-block')).toBeGreaterThan(details.indexOf('log-retention'))
  })

  it('卡面上的状态行只指向卡面上看得见的按钮（截图复查抓到的：还说"点上面的「立即备份一次」"）', () => {
    // 批次六把这排平铺的按钮收进「详情与更多操作」之后，「上次自动备份：还没备份过 ——
    // 也可以点上面的「立即备份一次」」这句话就成了"让人去找一个折起来的按钮"。
    // 这类错误测试断言不到（文案在 JS 里，按钮在模板里），只有看图才看得见 ——
    // 所以这条守的是"**那句话不许再提这个名字**"，而不是按钮本身。
    const details = template.slice(
      template.indexOf('data-details'),
      template.indexOf('</el-collapse>', template.indexOf('data-details'))
    )
    expect(details).toContain('立即备份一次') // 按钮还在，只是折进去了
    const idle0 = settings.slice(settings.indexOf('上次自动备份：还没备份过'))
    const line = idle0.slice(0, idle0.indexOf('\n'))
    expect(line).not.toContain('立即备份一次')
    expect(line).toContain('备份到文件') // 指的是卡面上真有的那一个
  })
})
