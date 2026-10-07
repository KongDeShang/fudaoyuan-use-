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
const SRC = read(DIALOG)

describe('F · 通用导入对话框', () => {
  it('单根：el-dialog 包在一个根 div 里', () => {
    const tpl = SRC.slice(0, SRC.indexOf('</template>'))
    // 顶层（缩进 0）只应出现一个元素开标签
    const top = tpl.split('\n').filter(l => /^<[a-z]/.test(l.trim()) && l.startsWith('<'))
    expect(top.filter(l => !l.startsWith('</')).length, `顶层元素：${top.join(' | ')}`).toBe(1)
    expect(tpl).toMatch(/^\s*<div class="import-host">/m)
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
    expect(SRC).toMatch(/<el-select v-model="col\.field" filterable clearable/)
    expect(SRC).toMatch(/v-for="f in fieldOptions"/)
    expect(SRC).toMatch(/unmatched/)
  })

  it('预演与真跑只差 dryRun / journal 两个开关，不是另算一套数字', () => {
    const calls = [...SRC.matchAll(/mergeRows\(([\s\S]*?)\)\n/g)].map(m => m[1].replace(/\s+/g, ' '))
    expect(calls.length, '应当恰好两处 mergeRows 调用').toBe(2)
    const shape = calls.map(c => c.replace(/dryRun: true|journal: true/g, 'X').replace(/, *,/g, ','))
    expect(shape[0], `预演：${calls[0]}`).toBe(shape[1])
    expect(calls.join('\n')).toMatch(/dryRun: true/)
    expect(calls.join('\n')).toMatch(/journal: true/)
  })

  it('预演给出新增/更新/跳过三个数，并把跳过的行连行号一起列出来', () => {
    expect(SRC).toMatch(/preview\.added/)
    expect(SRC).toMatch(/preview\.updated/)
    expect(SRC).toMatch(/preview\.skipped/)
    expect(SRC).toMatch(/skippedRows/)
    expect(SRC).toMatch(/s\.line/)
    expect(SRC).toMatch(/s\.reason/)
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

  it('首页空库引导把「下载模板」与「导入」接上同一条路', () => {
    const home = read('src/renderer/src/views/Home.vue')
    // 三步都真的落在东西上
    expect(home).toMatch(/① 填学校与班级/)
    expect(home).toMatch(/② 下载模板/)
    expect(home).toMatch(/③ 导入名单/)
    // ② 与对话框里的「下载导入模板」调同一个函数 —— 模板只有一份
    expect(home).toMatch(/downloadSheetTemplate\(DATA_SHEETS\.students\)/)
    // ③ 落到 ?import=1，由学生名单页消费后立刻抹掉（同一件事只发生一次）
    expect(home).toMatch(/router\.push\(\{ path: '\/students', query: \{ import: '1' \} \}\)/)

    const students = read('src/renderer/src/views/Students.vue')
    expect(students).toMatch(/route\.query\.import/)
    expect(students).toMatch(/if \(v !== '1'\) return/)
    expect(students).toMatch(/importOpen\.value = true/)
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
