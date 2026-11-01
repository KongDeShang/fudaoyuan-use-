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

const read = (p) => readFileSync(new URL(`../../src/renderer/src/${p}`, import.meta.url), 'utf8')

const discipline = read('views/Discipline.vue')
const focus = read('views/Focus.vue')
const safety = read('views/Safety.vue')
const finance = read('views/Finance.vue')
const psych = read('views/Psych.vue')
const leave = read('views/Leave.vue')
const attendance = read('views/Attendance.vue')
const recordTable = read('components/table/RecordTable.vue')
const batchBar = read('components/batch/BatchUpdateBar.vue')

describe('批次 3 · 记录页两态：按班级（卡片）/ 全部记录（表格）', () => {
  it('页头有切换控件，两态都在（少一个分支就是切过去一片空白）', () => {
    expect(discipline).toMatch(/v-model="ui\.viewMode"/)
    expect(discipline).toMatch(/<el-radio-button value="class">按班级<\/el-radio-button>/)
    expect(discipline).toMatch(/<el-radio-button value="all">全部记录<\/el-radio-button>/)
    // 卡片态与表格态各一个分支，且是互斥的 v-if / v-else
    expect(discipline).toMatch(/<template v-if="effectiveViewMode !== 'all'">/)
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
    expect(recordTable).toMatch(/defineExpose\(\{ clear, selectPage, selectFiltered \}\)/)
    expect(discipline).toMatch(/recordTableRef\.value\?\.clear\(\)/)
  })

  it('对外暴露「全选本页 / 全选筛选结果」给工具条用', () => {
    expect(recordTable).toMatch(/function selectPage\(\)/)
    expect(recordTable).toMatch(/function selectFiltered\(\)/)
    expect(recordTable).toMatch(/emit\('update:selected', uniqueIds\(\(sortedRecords\.value \|\| \[\]\)\.map\(rowId\)/)
  })

  it('列声明里要给值变字的地方留插槽（标签、徽章、按钮那类）', () => {
    expect(recordTable).toMatch(/<slot :name="`col:\$\{c\.key\}`"/)
    expect(discipline).toMatch(/<template #col:status="\{ row \}">/)
  })
})

describe('C5 · RecordTable 表格体验第一刀', () => {
  it('共享表格自带密度切换与列显隐入口', () => {
    expect(recordTable).toContain('aria-label="表格密度"')
    expect(recordTable).toContain('标准')
    expect(recordTable).toContain('紧凑')
    expect(recordTable).toMatch(/<el-popover[\s\S]*显示列/)
    expect(recordTable).toMatch(/function setColumnVisible\(key, visible\)/)
    expect(recordTable).toMatch(/c\.key !== 'actions'/)
    expect(recordTable).toMatch(/function isOnlyVisibleColumn\(key\)/)
  })

  it('表格状态有持久化键，密度 / 列 / 排序统一落 useViewState', () => {
    expect(recordTable).toMatch(/stateKey: \{ type: String, default: '' \}/)
    expect(recordTable).toMatch(/useViewState\(`table\.\$\{props\.stateKey\}`/)
    expect(recordTable).toMatch(/density: 'standard'/)
    expect(recordTable).toMatch(/hiddenColumns: \[\]/)
    expect(recordTable).toMatch(/columnWidths: \{\}/)
    expect(recordTable).toMatch(/sort: \{ prop: '', order: '' \}/)
  })

  it('拖拽表头后记住列宽，并能一键恢复默认列宽', () => {
    expect(recordTable).toMatch(/@header-dragend="onHeaderDragEnd"/)
    expect(recordTable).toMatch(/:width="columnWidthOf\(c\)"/)
    expect(recordTable).toMatch(/:resizable="c\.resizable !== false"/)
    expect(recordTable).toMatch(/function onHeaderDragEnd\(newWidth, oldWidth, column\)/)
    expect(recordTable).toMatch(/tableState\.columnWidths = \{ \.\.\.\(tableState\.columnWidths \|\| \{\}\), \[key\]: width \}/)
    expect(recordTable).toContain('恢复默认列宽')
    expect(recordTable).toMatch(/function resetColumnWidths\(\)/)
  })

  it('排序在分页前处理，并记住用户点过的排序列', () => {
    expect(recordTable).toMatch(/@sort-change="onSortChange"/)
    expect(recordTable).toMatch(/:default-sort="defaultSort"/)
    expect(recordTable).toMatch(/:sortable="c\.sortable \? 'custom' : false"/)
    expect(recordTable).toMatch(/const sortedRecords = computed/)
    expect(recordTable).toMatch(/return sortedRecords\.value\.slice\(start, start \+ pageSizeNum\.value\)/)
    expect(recordTable).not.toMatch(/return props\.records\.slice\(start, start \+ pageSizeNum\.value\)/)
  })

  it('已接入 RecordTable 的高频页都有自己的表格状态键', () => {
    expect(discipline).toContain('state-key="discipline.records"')
    expect(focus).toContain('state-key="focus.records"')
    expect(safety).toContain('state-key="safety.records"')
    expect(finance).toContain('state-key="finance.records"')
    expect(psych).toContain('state-key="psych.records"')
    expect(leave).toContain('state-key="leave.records"')
    expect(attendance).toContain('state-key="attendance.records"')
  })

  it('行尾操作收进共享 ⋯ 菜单，不再让每页手写 actions 列', () => {
    expect(recordTable).toMatch(/rowActions: \{ type: Array, default: \(\) => \[\] \}/)
    expect(recordTable).toMatch(/<el-dropdown[\s\S]*@command="runRowAction\(scope\.row, \$event\)"/)
    expect(recordTable).toContain('⋯')
    expect(recordTable).toMatch(/function rowActionItems\(row\)/)
    expect(recordTable).toMatch(/function runRowAction\(row, key\)/)
    for (const src of [discipline, focus, safety, finance, psych, leave, attendance]) {
      expect(src).toContain(':row-actions="rowActions"')
      expect(src).toMatch(/const rowActions = \[/)
      expect(src).not.toMatch(/#col:actions/)
      expect(src).not.toMatch(/key: 'actions'/)
    }
  })
})

describe('批次 3 · BatchUpdateBar：字段契约与「留空不动」', () => {
  it('认函数型 options（与 EditorModal / BatchBar 同一份契约）', () => {
    expect(batchBar).toMatch(/typeof raw === 'function' \? \(raw\(form\.value\) \|\| \[\]\)/)
  })

  it('认对象型 options（label/value），重点关注级别这类下拉不会显示成 [object Object]', () => {
    expect(batchBar).toMatch(/function optionValue\(o\)/)
    expect(batchBar).toMatch(/function optionLabel\(o\)/)
    expect(batchBar).toMatch(/:label="optionLabel\(o\)"/)
    expect(batchBar).toMatch(/:value="optionValue\(o\)"/)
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

  it('空选中时也给选择入口，选中后可全选本页 / 筛选结果', () => {
    expect(batchBar).toContain('<template v-else><b>选择</b></template>')
    expect(batchBar).toContain("emit('select-page')")
    expect(batchBar).toContain("emit('select-all')")
    expect(batchBar).toContain('全选本页')
    expect(batchBar).toContain('全选筛选结果')
  })

  it('真正提交前复述数量与影响，避免手滑批量改', () => {
    expect(batchBar).toMatch(/ElMessageBox\.confirm/)
    expect(batchBar).toMatch(/将把 \$\{props\.count\} \$\{props\.unit\}\$\{props\.label\}一起修改/)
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

describe('C1+C3 · RecordTable 铺到重点关注与安全事件', () => {
  it('重点学生页：从卡片式列表接入 RecordTable + BatchUpdateBar + applyBatchUpdate', () => {
    expect(focus).toMatch(/<BatchUpdateBar/)
    expect(focus).toMatch(/<RecordTable/)
    expect(focus).toMatch(/@select-page="recordTableRef\?\.selectPage\(\)"/)
    expect(focus).toMatch(/@select-all="recordTableRef\?\.selectFiltered\(\)"/)
    expect(focus).toMatch(/import \{ applyBatchUpdate \} from '\.\.\/utils\/batchUpdate'/)
    expect(focus).toContain("collection: 'focus'")
    expect(focus).toMatch(/batchFields = formFields\.filter\(f => f\.key !== 'studentName'\)/)
  })

  it('重点学生页：筛选状态走 useViewState，重启后仍保留班级与关注级别', () => {
    expect(focus).toMatch(/useViewState\('focus', \{ filterClass: '', filterLevel: '' \}\)/)
    expect(focus).toMatch(/v-model="ui\.filterClass"/)
    expect(focus).toMatch(/v-model="ui\.filterLevel"/)
  })

  it('安全事件页：接入 RecordTable + BatchUpdateBar，批量字段避开标题和描述正文', () => {
    expect(safety).toMatch(/<BatchUpdateBar/)
    expect(safety).toMatch(/<RecordTable/)
    expect(safety).toMatch(/@select-page="recordTableRef\?\.selectPage\(\)"/)
    expect(safety).toMatch(/@select-all="recordTableRef\?\.selectFiltered\(\)"/)
    expect(safety).toMatch(/import \{ applyBatchUpdate \} from '\.\.\/utils\/batchUpdate'/)
    expect(safety).toContain("collection: 'safety'")
    expect(safety).toMatch(/BATCH_FIELD_KEYS = new Set\(\['type', 'level', 'date', 'handling', 'status', 'reported', 'notes'\]\)/)
  })

  it('安全事件页：筛选状态走 useViewState，重启后仍保留级别筛选', () => {
    expect(safety).toMatch(/useViewState\('safety', \{ filterLevel: '' \}\)/)
    expect(safety).toMatch(/v-model="ui\.filterLevel"/)
  })
})

describe('C1 继续 · RecordTable 铺到家庭困难/奖助记录', () => {
  it('奖助页：组内记录接入 RecordTable + BatchUpdateBar + applyBatchUpdate', () => {
    expect(finance).toMatch(/<BatchUpdateBar/)
    expect(finance).toMatch(/<RecordTable/)
    expect(finance).toMatch(/:records="activeRecords"/)
    expect(finance).toMatch(/@select-page="recordTableRef\?\.selectPage\(\)"/)
    expect(finance).toMatch(/@select-all="recordTableRef\?\.selectFiltered\(\)"/)
    expect(finance).toMatch(/import \{ applyBatchUpdate \} from '\.\.\/utils\/batchUpdate'/)
    expect(finance).toContain("collection: 'finance'")
    expect(finance).toMatch(/batchFields = formFields\.filter\(f => f\.key !== 'studentName'\)/)
  })

  it('奖助页：保留学生资助时间线入口，不把原有钻取能力改没', () => {
    expect(finance).toMatch(/\{ key: 'timeline', label: '时间线', handler: row => openTimeline\(row\.studentName\) \}/)
    expect(finance).toMatch(/const timelineRecords = computed\(\(\) => \{/)
  })
})

describe('C1 继续 · RecordTable 铺到心理摸排记录', () => {
  it('心理页：学生摸排列表接入 RecordTable + BatchUpdateBar + applyBatchUpdate', () => {
    expect(psych).toMatch(/<BatchUpdateBar/)
    expect(psych).toMatch(/<RecordTable/)
    expect(psych).toMatch(/:records="studentList"/)
    expect(psych).toMatch(/@select-page="recordTableRef\?\.selectPage\(\)"/)
    expect(psych).toMatch(/@select-all="recordTableRef\?\.selectFiltered\(\)"/)
    expect(psych).toMatch(/import \{ applyBatchUpdate \} from '\.\.\/utils\/batchUpdate'/)
    expect(psych).toContain("collection: 'psych'")
    expect(psych).toMatch(/batchFields = formFields\.filter\(f => f\.key !== 'studentName' && f\.type !== 'switch'\)/)
  })

  it('心理页：保留学生时间线入口，表格操作仍可查看历史', () => {
    expect(psych).toMatch(/\{ key: 'timeline', label: '时间线', handler: row => openTimeline\(row\) \}/)
    expect(psych).toMatch(/const studentTimeline = computed\(\(\) => \{/)
  })
})

describe('C1 继续 · RecordTable 铺到假期动向记录', () => {
  it('请假页：去掉班级卡片层级，平铺 RecordTable + BatchUpdateBar + applyBatchUpdate', () => {
    expect(leave).toMatch(/<BatchUpdateBar/)
    expect(leave).toMatch(/<RecordTable/)
    expect(leave).toMatch(/:records="filteredRecords"/)
    expect(leave).not.toMatch(/filteredGroups/)
    expect(leave).toMatch(/@select-page="recordTableRef\?\.selectPage\(\)"/)
    expect(leave).toMatch(/@select-all="recordTableRef\?\.selectFiltered\(\)"/)
    expect(leave).toMatch(/import \{ applyBatchUpdate \} from '\.\.\/utils\/batchUpdate'/)
    expect(leave).toContain("collection: 'leave'")
    expect(leave).toMatch(/batchFields = formFields\.filter\(f => f\.key !== 'studentName' && f\.type !== 'switch'\)/)
  })

  it('请假页：保留原来的批量新增入口，新增和修改两条路径不混在一起', () => {
    expect(leave).toMatch(/<el-button plain @click="openBatchAdd">/)
    expect(leave).toMatch(/function saveBatch\(\)/)
    expect(leave).toMatch(/title="批量设置假期动向"/)
  })
})

describe('C1 收口 · RecordTable 铺到考勤异常记录', () => {
  it('考勤页：异常记录列表接入 RecordTable + BatchUpdateBar + applyBatchUpdate', () => {
    expect(attendance).toMatch(/<BatchUpdateBar/)
    expect(attendance).toMatch(/<RecordTable/)
    expect(attendance).toMatch(/:records="filteredRecords"/)
    expect(attendance).toMatch(/@select-page="recordTableRef\?\.selectPage\(\)"/)
    expect(attendance).toMatch(/@select-all="recordTableRef\?\.selectFiltered\(\)"/)
    expect(attendance).toMatch(/import \{ applyBatchUpdate \} from '\.\.\/utils\/batchUpdate'/)
    expect(attendance).toContain("collection: 'attendance'")
    expect(attendance).toMatch(/\{ key: 'dateRange', label: '日期', width: 170, sortable: true, sortValue: attStartDate \}/)
  })

  it('考勤页：保留课表多节选择登记入口，不把新增请假和批量修改混在一起', () => {
    expect(attendance).toMatch(/const selectedLessons = ref\(\[\]\)/)
    expect(attendance).toMatch(/function openBulkLeave\(\)/)
    expect(attendance).toMatch(/function onBulkSubmit\(data\)/)
    expect(attendance).toMatch(/<EditorModal\s+ref="bulkEditorRef"/)
  })
})
