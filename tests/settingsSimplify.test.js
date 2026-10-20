import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 批次九 · 设置页简化。
 *
 * 用户的要求是「设置页面简化，便于用户使用」，不是"美化"。所以这一批做的事
 * 分三类，每一类都有它自己**特有的失败方式** —— 这几条断言各自对着一种：
 *
 *   ① **并栏**（7 栏 → 4 栏）：栏与 section 对不上、或者被并掉的旧键没进别名表。
 *      后者最阴的是 `net` 那一条 —— 漏了它，`?tab=net` 会静默落到「基本信息」，
 *      屏幕上一切正常、控制台一个字没有。`settingsPanes.test.js` 也钉这几行
 *      （那是批次六立的套件），这里再钉一遍是因为**本批新加的那几条白话说服力
 *      全靠它们**：栏名变了，跨页那句"去设置 → 模型与联网"才是真话。
 *   ② **改白话**：把术语换成人话。失败方式是"改漏一处"—— 而漏掉的那一处
 *      照样渲染、照样没有报错，只有看图或读全文才发现。所以这里**逐处钉**，
 *      不写"整份文件里不许出现某某词"那种过宽的断言：同一个词在别的上下文里
 *      是合法的（诊断摘要里 `IndexedDB：已就绪` 是给开发者看的运行报告，
 *      该留着；代码注释里提 `Q4_K_M` 是在解释"为什么把它删了"，也该留着），
 *      写宽了要么假红、要么以后被人 skip 掉。
 *   ③ **危险操作补确认**：`resetBackupDir`（把备份目录改回默认）与 `runBackfill`
 *      （批量写库、按姓名接回无主记录）原来点一下就执行。失败方式是"确认框写了，
 *      但挂在了别的分支上"或"函数里有一处 confirm，却不是这个函数"，所以按
 *      **函数体**切片段断言，不按整份文件。
 *
 * node 环境没有 DOM，`.vue` 只能按源码核。
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(HERE, '../src/renderer/src')
const ROOT = resolve(HERE, '..')
const read = (p) => readFileSync(resolve(SRC, p), 'utf8')
const readRoot = (p) => readFileSync(resolve(ROOT, p), 'utf8')

/** 注释抹成空白（保住行号）：解释"为什么删掉某个词"的注释里会**点名**那个词。 */
const stripComments = (t) => t
  .replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
  .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
  .replace(/^[ \t]*\/\/.*$/gm, m => m.replace(/[^\n]/g, ' '))

/** 切一个顶层函数的函数体（顶格 `}` 结尾）。找不到就返回空串 ⇒ 断言必红。 */
const bodyOf = (src, signature) => {
  const at = src.indexOf(signature)
  if (at === -1) return ''
  const end = src.indexOf('\n}', at)
  return end === -1 ? src.slice(at) : src.slice(at, end + 2)
}

const settings = read('views/Settings.vue')
const settingsCode = stripComments(settings)
const dataPane = read('components/settings/SettingsDataPane.vue')
const aboutPane = read('components/settings/SettingsAboutPane.vue')
const aboutTemplate = aboutPane.slice(0, aboutPane.indexOf('<script setup>'))
const profilePane = read('components/settings/SettingsProfilePane.vue')
const app = read('App.vue')
const modelPanel = stripComments(read('components/model/ModelPanel.vue'))
const aiSessionMenu = stripComments(read('components/ai/AiSessionMenu.vue'))
const dataCheck = read('components/settings/DataCheckPanel.vue')
const autoUpdater = readRoot('src/main/autoUpdater.js')

const TABS_BLOCK = settings.slice(
  settings.indexOf('const SETTINGS_TABS = ['),
  settings.indexOf(']', settings.indexOf('const SETTINGS_TABS = ['))
)
const DECLARED_KEYS = [...TABS_BLOCK.matchAll(/key:\s*'([\w-]+)'/g)].map(m => m[1])
const template = settings.slice(0, settings.indexOf('<script setup>'))
const SECTION_KEYS = [...template.matchAll(/v-show="activeSettingsTab === '([\w-]+)'"/g)].map(m => m[1])

describe('M 批 · 并栏：4 个键 ↔ 4 个 section，旧键照旧能落对', () => {
  it('四个键与四个 section 一一对应、顺序一致', () => {
    expect(DECLARED_KEYS).toEqual(['profile', 'ai', 'data', 'about'])
    expect(SECTION_KEYS).toEqual(DECLARED_KEYS)
  })

  it('老的栏目名都映射到真栏目', () => {
    const at = settings.indexOf('const LEGACY_TAB_ALIAS = {')
    expect(at, '别名表不见了').toBeGreaterThan(-1)
    const aliasBlock = settings.slice(at, settings.indexOf('}', at) + 1)
    for (const [from, to] of [
      ['common', 'profile'],
      ['class', 'profile'],
      ['display', 'profile'],
      ['models', 'ai'],
      ['net', 'ai'],
      ['tier', 'about'],
      ['sys', 'about']
    ]) {
      expect(aliasBlock, `${from} 的别名没了`).toMatch(new RegExp(`${from}:\\s*'${to}'`))
      expect(DECLARED_KEYS, `${from} 映射到了不存在的 '${to}'`).toContain(to)
    }
    // 认不出来的一律回第一栏（留白比落错栏更难被发现）
    expect(settings).toMatch(/return SETTINGS_TAB_KEYS\.includes\(t\) \? t : 'profile'/)
  })
})

describe('v2.5.6 · 关于本程序与详细信息', () => {
  const card = (id) => {
    const at = aboutTemplate.indexOf(`id="${id}"`)
    return aboutTemplate.slice(at, aboutTemplate.indexOf('</el-card>', at))
  }

  it('模型与联网独立在「AI 与模型」栏', () => {
    expect(settings).toMatch(/key: 'sec-models', tab: 'ai'/)
    const aiStart = template.indexOf("activeSettingsTab === 'ai'")
    const aiSection = template.slice(aiStart, template.indexOf('</section>', aiStart))
    expect(aiSection).toContain('<SettingsAiPane />')
    const aiPane = read('components/settings/SettingsAiPane.vue')
    expect(aiPane).toContain('<NetPanel />')
    expect(aiPane).toContain('<ModelPanel />')
  })

  it('开发者 / 版权 / 反馈数据默认收在「详细信息」', () => {
    expect(settings).toContain('<SettingsAboutPane')
    const update = card('sec-update')
    expect(update).toContain('<SettingsDetailsPanel')
    const details = read('components/settings/SettingsDetailsPanel.vue')
    expect(details).toContain('详细信息（开发者 / 版权 / 反馈数据）')
    expect(details).toContain('开发者：石家庄铁道大学')
    expect(details).toContain('Copyright © 2026')
    expect(details).toContain('feedbackEmail')
    // 授权卡与帮助卡的可见区不再出现开发者/版权
    for (const id of ['sec-license', 'sec-help']) {
      const block = card(id)
      expect(block).not.toContain('开发者：石家庄铁道大学')
      expect(block).not.toContain('Copyright © 2026')
    }
  })
})

describe('批次九 · 白话：术语不许留在给老师看的那几处', () => {
  it('设置页不再拿 IndexedDB / 用户目录 / localStorage 当"数据存哪儿"的说明', () => {
    // 允许留着的地方：诊断摘要（`IndexedDB：已就绪`）与存储标签表 —— 那是
    // 导出的运行报告，读者是排查问题的人，说准话比说人话有用。
    // 只钉**原来那一句**的句型：`IndexedDB + 用户目录` / `IndexedDB / localStorage`。
    expect(settingsCode).not.toMatch(/IndexedDB\s*[+/]\s*(用户目录|localStorage)/)
    // 换掉之后的样子：品牌那句「离线运行 · 数据在本机」原样留着（tests/brandMark.test.js
    // 钉着它，那是品牌声明），**不再**在后面再重复一遍"数据在哪"；
    // 只有网页预览那种模式下才补一句 —— 因为那时"数据在本机"并不成立。
    const detailsCode = read('components/settings/SettingsDetailsPanel.vue')
    expect(detailsCode).toContain('离线运行 · 数据在本机')
    expect(detailsCode).toContain('数据存在浏览器里')
    expect(settingsCode).not.toContain('数据存在这台电脑上')
  })

  it('本地模型卡不再出现量化代号与随包资源路径（那两处原来是给老师看的）', () => {
    expect(modelPanel).not.toContain('Q4_K_M')
    expect(modelPanel).not.toContain('resources/models')
    // 换成的人话得真在（别是把那几格整段删了了事）
    expect(modelPanel).toContain('这台电脑上的模型规格')
    expect(modelPanel).toContain('这台电脑的配置')
  })

  it('模型与联网不再用限制性文案解释 AI 能力', () => {
    expect(modelPanel).not.toContain('pipe-card')
    expect(modelPanel).not.toContain('AI 只把你的数字改写成通顺的话')
    expect(modelPanel).not.toContain('② 再说成人话')
    expect(modelPanel).not.toContain('把已核实的结论说成人话')
    expect(modelPanel).not.toContain('模型只能改写')
    expect(modelPanel).not.toContain('想编都编不出来')
    expect(modelPanel).not.toContain('只是措辞不如大档通顺')

    expect(modelPanel).toContain('AI 思考')
    expect(modelPanel).toContain('可提升长文本回答的稳定性')
  })

  it('"没有内置更新地址"那句话改成对辅导员说，不再对打包方说', () => {
    expect(autoUpdater).toContain('没有内置更新地址')
    expect(autoUpdater).toContain('要换新版本，请联系给你安装包的人。')
    // 机制名（app-update.yml / publish）是**代码里**的话，只从这句给用户看的
    // 那句话里去掉 —— 所以切到那句为止断言，不整份文件扫（文件别处照旧要有它们，
    // 上面的注释里就有）。
    const at = autoUpdater.indexOf('这个安装包没有内置更新地址')
    expect(at, '那句话不见了').toBeGreaterThan(-1)
    const sentence = autoUpdater.slice(at, autoUpdater.indexOf('}', at))
    expect(sentence).not.toContain('app-update.yml')
    expect(sentence).not.toContain('publish')
  })
})

describe('批次九 · 两个危险操作各补一次二次确认', () => {
  it('恢复默认备份目录：先问一次，且说清"已有的备份文件不会被删"', () => {
    const fn = bodyOf(settings, 'async function resetBackupDir()')
    expect(fn, '函数体切不到（改了签名？）').not.toBe('')
    expect(fn).toContain('ElMessageBox.confirm')
    // 用户最怕的是"恢复默认"＝"把东西删了"，这句话必须说出来
    expect(fn).toContain('不会被删除')
    // 取消就什么都不做：不能先改目录再问
    expect(fn.indexOf('ElMessageBox.confirm')).toBeLessThan(fn.indexOf('delete next.backupDir'))
  })

  it('一键回填无主记录：先问一次，且说清"重名的自动跳过"', () => {
    const fn = bodyOf(dataCheck, 'async function runBackfill()')
    expect(fn, '函数体切不到（改了签名？）').not.toBe('')
    expect(fn).toContain('ElMessageBox.confirm')
    expect(fn).toContain('重名')
    // 取消就一个字都不写：确认框必须排在 backfillStudentIds 之前
    expect(fn.indexOf('ElMessageBox.confirm')).toBeLessThan(fn.indexOf('backfillStudentIds'))
  })
})

describe('批次九 · 数据体检收成一行，但 /health 那一页不许跟着收', () => {
  it('collapsed 的默认值是 false —— 这就是 /health 保持逐字不变的根保证', () => {
    expect(dataCheck).toMatch(/defineProps\(\{\s*collapsed:\s*\{[^}]*default:\s*false/)
    // 摘要行是 <button>（无障碍要求 aria-expanded，探针也点得着），不是 div
    expect(dataCheck).toContain('health-summary__more')
    expect(dataCheck).toMatch(/<button[\s\S]{0,200}aria-expanded/)
  })

  it('两处用法分得开：设置页传 collapsed，/health 不传', () => {
    expect(dataPane).toMatch(/<DataCheckPanel\s+collapsed\s*\/>/)
    const health = read('views/Health.vue')
    expect(health).toMatch(/<DataCheckPanel\s*\/>/)
    // 也不许用"看路由"来收放 —— 那会让 /health 的行为依赖路由表
    // （组件自己要用 useRouter 跳「去数据体检」那种链接是另一回事，只钉 useRoute；
    //  代码里那段注释专门写了"不按 useRoute().path 判断"，所以得先剥注释）
    expect(stripComments(dataCheck)).not.toMatch(/\buseRoute\(/)
  })
})

/**
 * B 批（2.3.4）：设置页简洁化的收尾三条。B5（弹窗关闭确认）在 EditorModal 里
 * 已有 guardClose，本批不新增；B2 的按钮删除、B3 的反馈卡折叠、B4 的说明折叠
 * 都属"删了不报错、只有看页面才发现"一类，所以照本套件的惯例钉在源码上。
 */
describe('B 批收尾：学期卡去按钮 / 显示卡说明折叠 / 反馈卡折叠', () => {
  const settings = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), '../src/renderer/src/views/Settings.vue'),
    'utf8'
  )

  it('「保存学期设置」按钮已删（watch(settingsForm) 对全部字段 500ms 即改即存）', () => {
    expect(profilePane).not.toContain('保存学期设置')
    expect(profilePane).not.toContain('settingsSaveText')
    expect(profilePane).not.toContain('改动自动保存')
  })

  it('班级概览与学期摸排拆成两张分区', () => {
    expect(profilePane).toContain('id="sec-class"')
    expect(profilePane).toContain('id="sec-semester"')
    expect(profilePane).toContain('📅 学期与摸排')

    const classBlock = profilePane.slice(
      profilePane.indexOf('id="sec-class"'),
      profilePane.indexOf('</el-card>', profilePane.indexOf('id="sec-class"'))
    )
    expect(classBlock).toContain('🏫 班级概览')
    expect(classBlock).toContain('studentTotal')
    expect(classBlock).toContain('管理全部班级')
    expect(classBlock).toContain('openClassDrawer')
    expect(classBlock).toContain('classListOpen')
    expect(classBlock).not.toContain('visibleClassRows')
    expect(classBlock).not.toContain('查看全部')
    expect(classBlock).not.toContain('班主任')
    expect(profilePane).not.toContain('profile-facts')

    const sections = settings.slice(settings.indexOf('const SETTINGS_SECTIONS = ['), settings.indexOf('const settingsQuery'))
    expect(sections).toContain("title: '班级概览'")
    expect(sections).toContain("key: 'sec-semester'")
  })

  it('启动称呼并入界面锁动作按钮，不再单独占一行输入', () => {
    expect(profilePane).toContain('aria-label="设置启动画面称呼"')
    expect(profilePane).toContain('启动称呼 ·')
    expect(profilePane).toContain('v-model:visible="lockNameOpen"')
    expect(profilePane).not.toContain('<div class="pref-row">\n            <span class="pref-row__label">启动画面上的称呼')
  })

  it('显示模式整卡撤掉：演示打码进导出区，AI 思考进模型档位', () => {
    expect(settings).not.toContain('id="sec-display"')
    expect(settings).not.toContain('themePref')
    expect(settings).not.toContain('startupAnim')
    expect(settings).not.toContain('handlePrefChange')

    const exportBlock = dataPane.slice(dataPane.indexOf('name="export"'), dataPane.indexOf('name="autobackup"'))
    expect(exportBlock).toContain(':model-value="demoMode"')
    expect(exportBlock).toContain('演示模式（导出的档案打码）')

    const tierBlock = modelPanel.slice(modelPanel.indexOf('模型档位'), modelPanel.indexOf('tier-grid'))
    expect(tierBlock).toContain('v-model="agentFirst"')
    expect(tierBlock).toContain('复杂问题先让本地模型多想一遍')
  })

  it('AI 记忆不再占设置页，清空入口放到会话菜单', () => {
    expect(settings).not.toContain('id="sec-ai"')
    expect(settings).not.toContain('memoryGroups')
    expect(settings).not.toContain('clearAllMemory')

    expect(aiSessionMenu).toContain('清空全部记忆')
    expect(aiSessionMenu).toContain('readMemory(store.settings)')
    expect(aiSessionMenu).toContain('writeMemory(store.settings, next)')
    expect(aiSessionMenu).toContain('clearMemory()')
    expect(aiSessionMenu).toContain("markDirty('settings')")
  })

  it('数据迁移不再占设置页，升级前留底缩进数据与存储', () => {
    expect(settings).not.toContain('id="sec-migrate"')
    expect(settings).not.toContain('showMigrationCard')
    expect(settings).not.toContain('recheckMigration')

    expect(settings).toContain('showMigrationBackupRow')
    expect(settings).toContain('migrationBackupText')
    expect(settings).toContain('exportMigrationBackupFlow')
    expect(settings).toContain('clearMigrationBackup()')

    expect(app).toContain('store.migrationError')
    expect(app).toContain('retryMigration')
    expect(app).toContain('导出数据留底')
  })

  it('关于栏三小块卡面收成状态行和一个主按钮', () => {
    const card = (id) => {
      const at = aboutTemplate.indexOf(`id="${id}"`)
      return aboutTemplate.slice(at, aboutTemplate.indexOf('</el-card>', at))
    }
    const faceOf = (block) => block.slice(0, block.indexOf('<el-collapse'))

    const license = card('sec-license')
    const licenseFace = faceOf(license)
    expect(licenseFace).toContain('about-mini-row')
    expect(licenseFace).toContain('licenseLineMeta')
    expect(licenseFace).toContain('licenseDialogVisible = true')
    expect(licenseFace).not.toContain('licenseHint')
    expect(licenseFace).not.toContain('goUpgrade')
    expect(license).toContain('about-details')
    expect(license).toContain('goUpgrade')

    const help = card('sec-help')
    const helpFace = faceOf(help)
    expect(helpFace).toContain('about-mini-row')
    expect(helpFace).toContain('feedbackEmail')
    expect(helpFace).not.toContain('feedback-config')
    // v2.5.6：开发者用的收件邮箱 / AI 反馈列表移入「关于本程序 → 详细信息」
    expect(help).not.toContain('saveFeedbackEmailDirect')
    expect(help).not.toContain('开发者用')

    const update = card('sec-update')
    const updateFace = faceOf(update)
    expect(updateFace).toContain('about-mini-row')
    expect(updateFace).toContain('updatePrimaryLabel')
    expect(updateFace).toContain('runUpdatePrimary')
    expect(updateFace).not.toContain('app-info')
    expect(updateFace).not.toContain('upd-actions')
    expect(update).toContain('saveFeedbackEmailDirect')
    expect(update).toContain('详细信息')
    expect(update).toContain('开发者')
    expect(settings).toContain('function runUpdatePrimary()')
    expect(settings).toContain('<SettingsAboutPane')
  })

  it('开发者信息 / 反馈数据收进「详细信息」折叠；收件邮箱仍在（saveFeedbackEmailDirect 不得消失）', () => {
    expect(settings).not.toContain('fbMoreOpen')
    expect(aboutPane).toContain('详细信息（开发者 / 版权 / 反馈数据）')
    expect(settings).toContain('saveFeedbackEmailDirect')
    expect(settings).not.toContain('应用内置的中继')  // E5 后这句话已失真，不许回来
  })
})
