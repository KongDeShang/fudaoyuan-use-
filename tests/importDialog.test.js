import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

/**
 * F · 通用导入对话框（源码级守门）
 *
 * 组件挂不起来（仓库跑的是 node 环境，没有 jsdom），所以这个对话框的"接线"只能
 * 从源码上钉。钉的是四件在批次 2 里**真的踩过**的事：
 *
 *   ① 单根。整个对话框（含 el-dialog 自己）必须在一个根 div 里 —— 顶层多一个
 *      节点就让宿主视图变成多根组件，`<transition mode="out-in">` 一亮就永久空白
 *      （tests/singleRootViews.test.js 是同一件事的另一种钉法）。
 *   ② 预演与真跑共用一次调用。分别写两段"算一遍会怎样"是这类界面最容易出的错：
 *      确认框里说"新增 12 条"，按下去落库的是另一套逻辑，数字对不上还没人发现。
 *      这里要求在**同一个** mergeRows 调用上只差 dryRun / journal 两个开关。
 *   ③ 列映射允许手改。"认不准的列丢掉"与"认不准的列随便塞一个字段"都会静默毁数据，
 *      唯一的出路是把猜的结果**先摆给用户看**：原始表头 + 一个下拉。
 *   ④ 撤销入口写在结果那一步，而不是只放在页面顶部的提示条上（原 Students.vue
 *      的做法）—— 导错了往往翻完名单才发觉，那时对话框已经关了。
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

const DIALOG = 'src/renderer/src/components/import/ImportDialog.vue'
const PREVIEW_PANE = 'src/renderer/src/components/import/ImportPreviewPane.vue'
// B-3c：预演步骤已拆进 ImportPreviewPane，两处合并后才是完整的对话框内容
const SRC = read(DIALOG) + read(PREVIEW_PANE)

describe('F · 通用导入对话框', () => {
  it('单根：el-dialog 包在一个根 div 里', () => {
    const tpl = SRC.slice(0, SRC.indexOf('</template>'))
    // 顶层（缩进 0）只应出现一个元素开标签
    const top = tpl.split('\n').filter(l => /^<[a-z]/.test(l.trim()) && l.startsWith('<'))
    expect(top.filter(l => !l.startsWith('</')).length, `顶层元素：${top.join(' | ')}`).toBe(1)
    expect(tpl).toMatch(/^\s*<div\s+class="import-host"/m)
    expect(SRC).toMatch(/import-host[\s\S]*<el-dialog/)
  })

  it('四步：选文件 / 对列 / 预演 / 结果，且各步都有落点', () => {
    for (const s of ['pick', 'map', 'preview', 'result']) {
      expect(SRC, `少了 ${s} 这一步`).toContain(`'${s}'`)
    }
    expect(SRC).toMatch(/step === 'map'/)
    expect(SRC).toMatch(/step === 'preview'/)
  })

  it('选文件这步同时给「下载模板」——否则用户不知道该按什么格式填', () => {
    expect(SRC).toMatch(/downloadSheetTemplate/)
    expect(SRC).toMatch(/下载导入模板/)
    expect(SRC).toMatch(/type="file"/)
    expect(SRC).toMatch(/:accept="accept"/)
  })

  it('对列这步是"原始表头 → 字段下拉"，且认不出的列会被点名', () => {
    expect(SRC).toMatch(/v-for="col in columns"/)
    expect(SRC).toMatch(/col\.header/)
    expect(SRC).toMatch(/<el-select[\s\S]*?v-model="col\.field"[\s\S]*?filterable[\s\S]*?clearable/)
    expect(SRC).toMatch(/v-for="f in fieldOptions"/)
    expect(SRC).toMatch(/unmatched/)
  })

  it('对列预览同时给出匹配依据与样例值，猜测只提示不自动生效', () => {
    expect(SRC).toContain('matchImportHeaderDetailed')
    expect(SRC).toContain('methodLabel(col)')
    expect(SRC).toContain('imp-map__method')
    expect(SRC).toContain('col.sample')
    expect(SRC).toContain('applySuggestion(col)')
    expect(SRC).toMatch(/suggestedField: match\.suggestion\?\.field/)
  })

  it('新字段一次审批；确认只暂存，真正导入时才落库', () => {
    expect(SRC).toContain('统一确认新字段')
    expect(SRC).toContain('openNewFieldReview')
    expect(SRC).toContain('confirmNewFields')
    expect(SRC).toContain('stageCustomFields')
    expect(SRC).toMatch(/newFields\.stagedSettings = staged\.settings/)
    const confirm = SRC.match(/function confirmNewFields\(\) \{[\s\S]*?\n\}/)?.[0] || ''
    expect(confirm).toContain('stageCustomFields')
    expect(confirm).not.toMatch(/store\.settings\s*=/)
    expect(SRC).toMatch(/新字段定义只在真正导入时落库/)
  })

  it('先完成跨集合原子批次，再保存新字段定义', () => {
    const applyAt = SRC.indexOf('const applied = mutation.applyBatch(batchOperations')
    const settingsAt = SRC.indexOf('数据批次确认成功后才保存字段定义')
    expect(applyAt).toBeGreaterThan(-1)
    expect(settingsAt).toBeGreaterThan(applyAt)
    expect(SRC.slice(applyAt, settingsAt)).toContain("if (!applied.ok)")
  })

  it('预演页会显示非致命警告，且不把警告说成跳过', () => {
    expect(SRC).toContain('preview.warnings')
    expect(SRC).toContain('不妨碍导入')
    expect(SRC).toContain('只列出前 20 条')
  })

  it('预演前显示影响范围：涉及班级、写入字段、本次新字段', () => {
    expect(SRC).toContain('impactedClasses')
    expect(SRC).toContain('previewColumns.length')
    expect(SRC).toContain('stagedNewFieldCount')
    expect(SRC).toContain('本次新增')
  })

  it('结果这步把"没导入的列"点名出来（看着成功其实丢一列最伤人）', () => {
    expect(SRC).toMatch(/有 \{\{ unmatched\.length \}\} 列没有导入：\{\{ unmatched\.join\('、'\) \}\}/)
  })

  it('预演用 dryRun，真跑用同一套 mergeRows 生成副本计划', () => {
    const previewAt = SRC.indexOf('const stat = mergeRows(target(), resolvedRows.rows, {')
    const planAt = SRC.indexOf('const plan = planRows(target(), prepared.rows.map')
    expect(previewAt).toBeGreaterThan(-1)
    expect(planAt).toBeGreaterThan(previewAt)
    expect(SRC.slice(previewAt, planAt)).toContain('dryRun: true')
    expect(SRC.slice(planAt)).toContain('journal: true')
    expect(SRC).toContain('const applied = mutation.applyBatch(batchOperations')
  })

  it('跳过行可以导出 CSV，改完再导', () => {
    expect(SRC).toContain('导出跳过行 CSV')
    expect(SRC).toContain('exportSkippedRows')
    expect(SRC).toContain('导入跳过行.csv')
  })

  it('预演给出新增/更新/跳过三个数，并把跳过的行连行号一起列出来', () => {
    expect(SRC).toMatch(/preview\.added/)
    expect(SRC).toMatch(/preview\.updated/)
    expect(SRC).toMatch(/preview\.skipped/)
    expect(SRC).toMatch(/skippedRows/)
    expect(SRC).toMatch(/s\.line/)
    expect(SRC).toMatch(/s\.reason/)
  })

  it('学生名单冲突逐条可见，默认跳过，只有明确选择才覆盖', () => {
    expect(SRC).toMatch(/analyzeStudentImportConflicts/)
    expect(SRC).toMatch(/resolveConflictRows/)
    expect(SRC).toMatch(/conflictChoices/)
    expect(SRC).toMatch(/默认跳过/)
    expect(SRC).toMatch(/按文件更新/)
    expect(SRC).toMatch(/setAllConflicts/)
  })

  it('导入成功会记住这次表头对应关系，下次自动认', () => {
    expect(SRC).toMatch(/rememberMappedColumns/)
    expect(SRC).toMatch(/导入成功后会记住这次对上的表头/)
    expect(SRC).toMatch(/rememberAlias\(settings, props\.collection/)
  })

  it('预演给出前 5 行映射结果（先看一眼值落到哪个字段）', () => {
    expect(SRC).toContain('previewColumns')
    expect(SRC).toContain('previewRows')
    expect(SRC).toContain('前 {{ previewRows.length }} 行预览')
    expect(SRC).toMatch(/\.slice\(0, 5\)/)
    // 只渲染真正对上的列（未映射的列不进来）
    expect(SRC).toMatch(/\.filter\(c => c\.field\)/)
  })

  it('一行都归档不了时把按钮禁掉，并说清至少要有哪几个字段', () => {
    expect(SRC).toMatch(/canImport/)
    expect(SRC).toMatch(/:disabled="!canImport"/)
    expect(SRC).toMatch(/keyHint/)
  })

  it('按钮上的数字是"真的会入库的条数"，不是读进来的行数', () => {
    // 曾经写的是 `{{ totalRows }} 行` —— 302 行的文件里跳过 2 行，按钮却写着
    // "确认导入 302 行"，按下去只进 300 条。预览框里明明摆着"跳过 2"，按钮上的
    // 数字跟它对不上，用户只能怀疑是哪个错了。
    expect(SRC).toMatch(/确认导入 \{\{ preview\.added \+ preview\.updated \}\} 条/)
    expect(SRC, '按钮上的数字不该是读进来的总行数').not.toMatch(/确认导入 \{\{ totalRows \}\}/)
  })

  it('结果这步不承诺一个已经不在这一屏上的东西', () => {
    // "上面的「查看跳过的行」"是上一步的折叠框；结果页没有它，
    // 指过去等于让人在对话框里找一个不存在的按钮。
    expect(SRC).not.toMatch(/上面的「查看跳过的行」/)
    expect(SRC).toMatch(/按「上一步」能看到每一行的原因/)
  })

  it('结果这步给撤销入口，撤销走 store.restoreImport', () => {
    expect(SRC).toMatch(/v-if="step === 'result' && logId"/)
    expect(SRC).toMatch(/@click="undo"/)
    expect(SRC).toMatch(/store\.restoreImport\(logId\.value\)/)
    // 撤销台账没落上时要说清"不提供一键撤销"，不能让按钮凭空消失
    expect(SRC).toMatch(/没能记进操作日志/)
  })

  it('敏感列单独提示，不混在别的文案里', () => {
    expect(SRC).toMatch(/exportSensitive/)
    expect(SRC).toMatch(/sensitiveUsed/)
    expect(SRC).toMatch(/不会上传/)
  })

  it('关掉再打开是干净的：watch 到 false 时 reset', () => {
    expect(SRC).toMatch(/watch\(\(\) => props\.modelValue, v => \{ if \(v === false\) reset\(\) \}\)/)
    expect(SRC).toMatch(/function reset\(\)/)
  })

  it('首页空库引导把主动作接到批量导入中心', () => {
    const home = read('src/renderer/src/views/Home.vue')
    expect(home).toContain('导入学生名单')
    expect(home).toContain('home-onboarding')
    expect(home).toContain('function openImportGuide()')
    expect(home).toContain("router.push('/import-center')")

    // 学生页仍保留 ?import=1 的深链能力，供帮助/旧入口使用
    const students = read('src/renderer/src/views/Students.vue')
    expect(students).toMatch(/route\.query\.import/)
    expect(students).toMatch(/if \(v !== '1'\) return/)
    expect(students).toMatch(/importActionRef\.value\?\.open\(\)/)
    expect(students).toMatch(/delete q\.import/)
  })

  it('设置页「下载导入模板」也走同一个函数（不再是手写 blob 第二条路）', () => {
    const settings = read('src/renderer/src/views/Settings.vue')
    expect(settings).toMatch(/downloadSheetTemplate\(DATA_SHEETS\.students\)/)
    expect(settings, '两份实现 = 两种表头').not.toMatch(/generateTemplate\(/)
  })

  it('样式只读令牌，且没有裸 var() 无兜底', () => {
    const style = SRC.slice(SRC.indexOf('<style'))
    const vars = [...style.matchAll(/var\((--[a-z0-9-]+)/g)].map(m => m[1])
    expect(vars.length, '样式里一处令牌都没用？那多半是写死了颜色').toBeGreaterThan(0)
    expect(style).not.toMatch(/var\(\s*\)/)
    // 新起的类名一律 imp- 前缀（`is-*` 是跟着块走的修饰类，本仓到处都这么写），
    // 免得和全局 .el-* 或别的组件撞车
    const own = [...style.matchAll(/\.([a-z][a-z0-9-]*)\s*\{/g)].map(m => m[1])
    const foreign = own.filter(c => !c.startsWith('imp-') && !c.startsWith('is-') && !c.startsWith('import-'))
    expect(foreign).toEqual([])
  })
})

/**
 * G · 名单类回收表（批次 4c 的心理摸排）
 *
 * 这一张表与课表/成绩都不同：文件不是"导出的"，而是**我们先发出去的** ——
 * 「导出待摸排名单」把学号/姓名/班级/日期预填好，班干部填完再导回来。
 * 于是这个对话框多了三件必须钉住的事：
 *
 *   ① **名单那个口子开在范围那一步**。名单是按**期次**算的，期次没选就没法算
 *      （人数会是 0）。所以按钮只在 scopeReady 之后出现，不是随手摆一个。
 *   ② **范围那两句文案跟着表走**。它们原先写死在模板里，句句都是"课表"的措辞
 *      （「空着的格子」），心理摸排一接进来就看着不对 —— 现在由声明的
 *      `scopeLead` / `scopeTail` 给。
 *   ③ **空行要单独报**。发下去 300 行收回 40 条是常态，那 260 行是"这一期还没
 *      摸排"而不是错误（`stat.blank`）。不报出来，用户看着"跳过 260 行"以为文件坏了。
 */
describe('G · 名单类回收表', () => {
  it('范围那一步给「下载名单」的口子，且只在期次选好之后出现', () => {
    expect(SRC).toMatch(/downloadSheetRoster/)
    expect(SRC).toMatch(/import \{ downloadSheetRoster, downloadSheetTemplate \}/)
    // 名单按**期次**算：期次没选，roster.payload 算出的人数是 0
    expect(SRC).toMatch(/const rosterReady = computed\(\(\) => !!sheet\.value\?\.roster && scopeReady\.value\)/)
    expect(SRC).toMatch(/v-if="rosterReady"/)
    expect(SRC).toMatch(/下载\{\{ sheet\.roster\.name \}\}/)
    // 名单怎么填那句提醒也来自声明，不在模板里另写一份
    expect(SRC).toMatch(/sheet\.rosterNote/)
  })

  it('名单是按"这一期还没交的人"现算的 —— 期次值一路递到 payload', () => {
    expect(SRC).toMatch(/downloadSheetRoster\(sheet\.value, store, \{ \.\.\.scopeValues \}\)/)
  })

  it('范围那两句文案来自声明，模板里不再写死课表的措辞', () => {
    expect(SRC).toMatch(/sheet\.value\?\.scopeLead/)
    expect(SRC).toMatch(/sheet\.value\?\.scopeTail/)
    expect(SRC).not.toMatch(/空着的格子不会删掉它们/)
    // 提示的那句话仍要留在屏幕上（探针与用户都按它认这一步）
    expect(SRC).toMatch(/覆盖范围：\{\{ scopeSummaryText \}\}。这里现在有 \{\{ scopeCount \}\} 条/)
  })

  it('下拉里的选项值 ≠ 显示名：值机器用（2026-10），名给人看（「2026年10月」）', () => {
    expect(SRC).toMatch(/:label="scopeLabelOf\(f, v\)" :value="v"/)
    expect(SRC).toMatch(/scopeLabel\(f, v, store\)/)
  })

  it('空行单独报一个数，且说清"不算错"（发 300 收 40 是常态）', () => {
    expect(SRC).toMatch(/preview\.blank/)
    expect(SRC).toMatch(/result\.blank/)
    // 混进「跳过」里报，用户会以为文件坏了；这两句话得把"没填 ≠ 填错了"说出来
    expect(SRC).toMatch(/行什么都没填（空行）—— 不算错，也不会导入/)
    expect(SRC).toMatch(/行空行没有导入（什么都没填）/)
  })
})
