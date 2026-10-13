import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 「全部记录」表格 + 多选批量改的**接线**（批次 3）。
 *
 * 落地那一步（`applyBatchUpdate`）在 tests/batchUpdate.test.js 里真跑。
 * 这里管的是界面这一头 —— 这几件事各自都能悄悄坏掉，而且界面上看不出来：
 *
 *   · 两态切换只写了一个分支（切到表格是空白页）；
 *   · 表格没有多选列（「批量改」等于没有入口）；
 *   · 批量字段不是从编辑弹窗那份推出来的（弹窗加了字段、批量那份没有）；
 *   · 批量弹窗把**没填**的项也写进 patch —— 那等于把别人的备注/原因清空。
 *
 * .vue 在这个测试环境里没有 DOM 可挂（environment: 'node'），所以读源码。
 */

const read = (p) => readFileSync(new URL(`../src/renderer/src/${p}`, import.meta.url), 'utf8')

const discipline = read('views/Discipline.vue')
const recordTable = read('components/table/RecordTable.vue')
const batchBar = read('components/batch/BatchUpdateBar.vue')

describe('批次 3 · 记录页两态：按班级（卡片）/ 全部记录（表格）', () => {
  it('页头有切换控件，两态都在（少一个分支就是切过去一片空白）', () => {
    expect(discipline).toMatch(/v-model="ui\.viewMode"/)
    expect(discipline).toMatch(/<el-radio-button value="class">按班级<\/el-radio-button>/)
    expect(discipline).toMatch(/<el-radio-button value="all">全部记录<\/el-radio-button>/)
    // 卡片态与表格态各一个分支，且是互斥的 v-if / v-else
    expect(discipline).toMatch(/<template v-if="ui\.viewMode !== 'all'">/)
    expect(discipline).toMatch(/<template v-else>/)
  })

  it('viewMode 走共享视图状态（切页回来还在原来那一态）', () => {
    expect(discipline).toMatch(/useViewState\('discipline', \{[^}]*viewMode: 'class'[^}]*\}\)/)
  })

  it('两态共用同一个班级筛选（否则同一屏上两个数对不上）', () => {
    expect(discipline).toMatch(/const cls = ui\.filterClass/)
    expect(discipline).toMatch(/ui\.filterClass/)
  })

  it('默认落在卡片态（那一态的数据一定存在）', () => {
    // 判据是 `!== 'all'`，不是 `=== 'class'`：viewMode 万一没落上，
    // 落在卡片态比落在一张空表格上安全
    expect(discipline).not.toMatch(/v-if="ui\.viewMode === 'class'"/)
  })

  it('表格挂在根 div 里（多一个顶层节点会让切页后内容区永久空白）', () => {
    const root = discipline.indexOf('<div class="discipline-view">')
    const rootEnd = discipline.lastIndexOf('</div>')
    expect(root).toBeGreaterThan(-1)
    expect(discipline.indexOf('<RecordTable')).toBeGreaterThan(root)
    expect(discipline.indexOf('<RecordTable')).toBeLessThan(rootEnd)
  })
})

describe('批次 3 · RecordTable：第一张带多选列的表格', () => {
  it('有 type="selection" 的多选列（没有它「批量改」就没有入口）', () => {
    expect(recordTable).toMatch(/<el-table-column type="selection"/)
  })

  it('对外给的是 id 数组（applyBatchUpdate 认的是 id，不是行对象）', () => {
    expect(recordTable).toMatch(/emit\('update:selected'/)
    expect(recordTable).toMatch(/map\(r => r && r\[props\.rowKey\]\)/)
    expect(recordTable).toMatch(/selected: \{ type: Array/)
  })

  it('记录集一变就把勾选清掉（否则「已选 N 条」与屏幕上的表格对不上）', () => {
    expect(recordTable).toMatch(/watch\(\(\) => props\.records/)
    expect(recordTable).toMatch(/clearSelection\(\)/)
  })

  it('页面能在批量改成功后清空勾选，不必去够 el-table 的 ref', () => {
    expect(recordTable).toMatch(/defineExpose\(\{ clear \}\)/)
    expect(discipline).toMatch(/recordTableRef\.value\?\.clear\(\)/)
  })

  it('列声明里要给值变字的地方留插槽（标签、徽章、按钮那类）', () => {
    expect(recordTable).toMatch(/<slot :name="`col:\$\{c\.key\}`"/)
    expect(discipline).toMatch(/<template #col:status="\{ row \}">/)
  })
})

describe('批次 3 · BatchUpdateBar：字段契约与「留空不动」', () => {
  it('认函数型 options（与 EditorModal / BatchBar 同一份契约）', () => {
    expect(batchBar).toMatch(/typeof raw === 'function' \? \(raw\(form\.value\) \|\| \[\]\)/)
  })

  it('认 hidden（按当前表单值判定），否则表单会比编辑弹窗多出几个格子', () => {
    expect(batchBar).toMatch(/visibleFields/)
    expect(batchBar).toMatch(/f\.hidden\(form\.value\)/)
  })

  it('留空的项**不进** patch —— 写进去等于把别人的备注/原因清空', () => {
    expect(batchBar).toMatch(/if \(isEmptyValue\(form\.value\[f\.key\]\)\) continue/)
    expect(batchBar).toMatch(/patch\[f\.key\] = form\.value\[f\.key\]/)
  })

  it('一道都不填 / 必填漏填 → 拦下来，不提交空 patch', () => {
    expect(batchBar).toMatch(/请至少填写一项后再批量修改/)
    // 必填判断要**跳过 switch 字段**：开关的两态都不等于"填了"，
    // 一个 required 的开关会让这个对话框永远提交不了（审计 U3）
    expect(batchBar).toMatch(/const missing = props\.fields\.filter\(f => f\.required && f\.type !== 'switch' && isEmptyValue/)
  })

  it('switch 字段没碰过不算"要改"（否则会把整批改成 false，与"留空的不动"矛盾）', () => {
    // 打开时 switch 被初始化成 false，而 false 必须被当成"没碰"
    expect(batchBar).toMatch(/next\[f\.key\] = f\.type === 'switch' \? false : ''/)
    expect(batchBar).toMatch(/const isEmptyValue = \(v\) => [^\n]*v === false/)
  })

  it('每次打开都清空表单（上一次填的值留着会被当成"这次要改的"）', () => {
    expect(batchBar).toMatch(/watch\(dialogVisible, \(v\) => \{\s*if \(!v\) return/)
  })

  it('量词与对象名都能配（「3 条处分记录」而不是「3 个记录」）', () => {
    expect(batchBar).toMatch(/unit: \{ type: String, default: '条' \}/)
    expect(discipline).toMatch(/label="处分记录"/)
  })
})

describe('批次 3 · Discipline 的批量改接线', () => {
  it('提交走共用的那一步（目录里不许再手写循环）', () => {
    expect(discipline).toMatch(/import \{ applyBatchUpdate \} from '\.\.\/utils\/batchUpdate'/)
    expect(discipline).toMatch(/applyBatchUpdate\(store, \{/)
    expect(discipline).toContain("collection: 'discipline'")
  })

  it('批量字段从编辑弹窗那份推出来（去掉「学生」，姓名由勾选的行决定）', () => {
    expect(discipline).toMatch(/batchFields = formFields\.filter\(f => f\.key !== 'studentName'\)/)
  })

  it('一条都没真改时不许报成功（"成功"会让用户以为改上了）', () => {
    expect(discipline).toMatch(/if \(!r\.changed\)/)
    expect(discipline).toMatch(/ElMessage\.warning\('勾选的记录里没有需要改的/)
  })

  it('成功提示带上条数与"可撤销"（批量改是最容易手抖的操作）', () => {
    expect(discipline).toMatch(/已修改 \$\{r\.updated\} 条处分记录/)
    expect(discipline).toMatch(/操作日志/)
  })
})
