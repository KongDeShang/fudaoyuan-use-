import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { ROUTINE_SEED } from '../src/renderer/src/utils/taskRoutines.js'

/**
 * 工作任务页的**源码守卫**。
 *
 * 这一页本批改的是四个"看得见但不容易再撞上"的 bug + 周视图 + 可点即筛 +
 * 例行清单。node 环境里没有 jsdom，`.vue` 跑不起来，所以这里钉的是"那段写法
 * 还在不在"—— 钉的是**会复发的那一种错**：把 `memoOnDay` 换回 `dueDate ===`、
 * 把「缺日期」再判成「已结束」、把某个弹窗的 `@close` 复位摘掉。
 * 行为本身由 calendarGrid / taskRoutines / taskStats / normalizeSchedule 的
 * 单测盯着，这里只管接线。
 */
const SRC = readFileSync(new URL('../src/renderer/src/views/Tasks.vue', import.meta.url), 'utf8')

/** 某个字符串出现了几次（数接线用，比如"两个 useCrud 都要有 subject"） */
const count = (needle) => SRC.split(needle).length - 1

describe('日程与备忘录的增删改都走 useCrud', () => {
  it('两个集合各一个 useCrud 实例，各带自己的 subject', () => {
    expect(count('useCrud(store')).toBe(2)
    // 缺 subject 时删除确认会读成「确认删除记录」，等于没说
    expect(count("subject: '")).toBe(2)
    expect(SRC).toContain("subject: '日程'")
    expect(SRC).toContain("subject: '备忘录'")
  })

  it('日程：新增与编辑都过 normalizeSchedule（原先只有新增那条路过了规范化）', () => {
    expect(SRC).toContain('mapCreate: (draft) => normalizeSchedule(draft)')
    expect(SRC).toContain('mapUpdate: (data) => normalizeSchedule(data)')
  })

  it('日程：删除走 useCrud 的 confirmDelete —— 撤销与操作日志是它带来的', () => {
    // 原先自己写 ElMessageBox + filter：删错了没有任何地方能找回来，
    // 而同一页的备忘录删除却能（useCrud 会把快照记进操作日志）
    expect(SRC).toContain('confirmDelete: confirmScheduleDelete')
    expect(SRC).toContain('function onScheduleMore')
    expect(SRC).toContain('confirmScheduleDelete(record)')
    expect(SRC).toContain('onScheduleMore(cmd, record)')
  })

  it('三个弹窗都在关掉时复位编辑态（bug：取消后 editingId 还停在上一条）', () => {
    expect(count('@close=')).toBe(3)
    expect(SRC).toContain('@close="resetScheduleEdit"')
    expect(SRC).toContain('@close="resetMemoEdit"')
    expect(SRC).toContain('@close="closeRoutineEditor"')
  })
})

describe('日历：备忘录不再只在截止日当天露面', () => {
  it('用 memoOnDay，不用 dueDate === 当天', () => {
    expect(SRC).toContain('memoOnDay')
    expect(SRC).not.toMatch(/dueDate === /)
  })

  it('当日安排弹窗的口径与日历一致，标题也如实说', () => {
    expect(SRC).toContain('store.tasks.filter(t => memoOnDay(t, dayDialogDate.value))')
    expect(SRC).toContain('当天到期或逾期未完成的备忘录')
  })

  it('日历格子来自 utils/calendarGrid.js，页面里不再自己排', () => {
    expect(SRC).toContain('monthCells(year, month, opts)')
  })
})

describe('日程状态：缺日期的不是「已结束」', () => {
  it('状态从 scheduleNode 来，四种状态共用一处声明', () => {
    expect(SRC).toContain('NODE_STATE_LABELS[nodeState(record)]')
    expect(SRC).toContain('nodeState(record)')
  })

  it('没有 `if (!s) return \'done\'` 那种把"没排期"说成"已过去"的写法', () => {
    expect(SRC).not.toMatch(/if \(!s\) return 'done'/)
    expect(SRC).toContain('schedule-state--unscheduled')
  })

  it('日期区间的读法只有一份（页面里不再自己写 nodeStart/withinRange）', () => {
    expect(SRC).not.toContain('function nodeStart')
    expect(SRC).not.toContain('function withinRange')
    expect(SRC).toContain("from '../utils/scheduleNode'")
  })
})

describe('月视图（固定，不再有周视图）', () => {
  it('日历固定月视图，页面里不再有周/月切换', () => {
    expect(SRC).not.toContain('viewMode')
    expect(SRC).not.toContain('isWeekView')
    expect(SRC).not.toContain('weekCells')
    expect(SRC).not.toContain('<el-radio-button value="week">')
  })

  it('光标是一个日期：前后翻页按月走', () => {
    expect(SRC).toContain('const cursor = ref(today())')
    expect(SRC).toContain('new Date(y, m + delta, 1)')
  })

  it('标题就是「2026年 10月」这种月标题，不再算学期第几周', () => {
    expect(SRC).toContain('monthTitle(Number(cursor.value.slice(0, 4))')
    expect(SRC).not.toContain('weekTitle')
  })

  it('格子画前几条、其余折成 +N（visibleEvents / hiddenCount 由 calendarGrid 给）', () => {
    expect(SRC).toContain('v-for="evt in cell.visibleEvents"')
    expect(SRC).toContain('cell.hiddenCount > 0')
    expect(SRC).toContain('+{{ cell.hiddenCount }}')
    expect(SRC).not.toContain('cell.events.slice(0, cellLimit)')
  })
})

describe('日历视觉安静化', () => {
  it('今天只保留圆形日期标识，不再有"今天"文字标签和顶部粗色条', () => {
    expect(SRC).not.toContain('calendar-today-tag')
    expect(SRC).not.toContain('border-top: 3px solid var(--accent)')
    expect(SRC).toContain('calendar-date--today')
  })

  it('格子 hover 不上浮、不加重阴影，只改背景与边框', () => {
    expect(SRC).not.toMatch(/transform:\s*translateY\(-1px\)/)
    expect(SRC).toContain('.calendar-cell:hover')
  })

  it('有低调图例：假期 / 考试 / 活动 / 备忘', () => {
    expect(SRC).toContain('calendar-legend__holiday')
    expect(SRC).toContain('calendar-legend__exam')
    expect(SRC).toContain('calendar-legend__activity')
    expect(SRC).toContain('calendar-legend__memo')
  })

  it('日程块改浅底深字并走语义令牌，深色主题下不会退回实底白字', () => {
    expect(SRC).toContain('.calendar-event--holiday')
    expect(SRC).toContain('background: var(--danger-soft)')
    expect(SRC).toContain('color: var(--danger-ink)')
    expect(SRC).toContain('background: var(--warn-soft)')
    expect(SRC).toContain('background: var(--info-soft)')
    expect(SRC).not.toContain('.calendar-event--holiday { background: #ea6668; }')
  })
})

describe('日历选中态与键盘可达', () => {
  it('选中格有独立 class，与今天的圆形日期标识可并存', () => {
    expect(SRC).toContain("'calendar-cell--selected': cell.dateStr === selectedDate")
    expect(SRC).toContain('.calendar-cell--selected')
    expect(SRC).toContain('.calendar-cell--today')
  })

  it('键盘聚焦到日历格时有可见描边', () => {
    expect(SRC).toContain('.calendar-cell:focus-visible')
    expect(SRC).toContain('outline: 2px solid var(--accent)')
  })
})

describe('四张统计卡可点即筛', () => {
  it('卡片是按钮，点了切换筛选，再点一次取消', () => {
    expect(SRC).toContain('type="button"')
    expect(SRC).toContain('class="task-stat"')
    expect(SRC).toContain('@click="toggleStatFilter(card.value)"')
    expect(SRC).toContain('taskFilter.value === key ? \'\' : key')
  })

  it('卡片上的数字与被筛出来的条数同源（一份 overlaps 定义）', () => {
    expect(SRC).toContain('STAT_CARDS')
    expect(SRC).toContain('overview[card.value]')
    expect(SRC).toContain('matchesTaskFilter(t, taskFilter.value)')
    expect(SRC).toContain('TASK_OVERDUE')
  })

  it('「一条都没有」与「筛完没有」是两个空态', () => {
    expect(SRC).toContain('没有符合条件的备忘录')
    expect(SRC).toContain('暂无备忘录')
    expect(SRC).toContain('clearTaskFilters')
  })
})

describe('例行清单', () => {
  it('一键生成：写进 store.node 并标脏', () => {
    expect(SRC).toContain('@click="generateRoutines"')
    expect(SRC).toContain('generateRoutineNodes(routines.value, win, store.node)')
    expect(SRC).toContain("nodes.map(record => ({ type: 'create', collection: 'node', record }))")
    expect(SRC).toContain('mutation.applyBatch')
    expect(SRC).not.toContain('store.node.push(...nodes)')
  })

  it('演示工作区里由学期事项模板生成的日程继续带 demo 标记，确保能一键清干净', () => {
    expect(SRC).toContain("import { hasDemoData } from '../utils/demoState'")
    expect(SRC).toContain('if (hasDemoData(store)) nodes.forEach')
    expect(SRC).toContain("node.source = 'demo'")
  })

  it('取不到学期时按钮是禁用的（不生成一份日期错误的日程）', () => {
    expect(SRC).toContain(':disabled="!routineWindowInfo.ok"')
  })

  it('清单只有一条写入路径：改 settings.taskRoutines 都跟着标脏', () => {
    expect(count('store.settings = ')).toBe(2)   // writeRoutines + restoreRoutines
    expect(count("store.markDirty('settings')")).toBe(2)
    expect(SRC).toContain('taskRoutines: list')
  })

  it('清单的增改删走后端纯函数，页面里不就地 push/splice', () => {
    expect(SRC).toContain('addRoutine(routines.value, draft)')
    expect(SRC).toContain('updateRoutine(routines.value, routineEditingId.value, draft)')
    expect(SRC).toContain('removeRoutine(routines.value, r.id)')
    expect(SRC).not.toMatch(/taskRoutines[^\n]*\.(push|splice)\(/)
  })

  it('例行事项的分类都在编辑器的下拉里（否则编辑时下拉是空的）', () => {
    const m = SRC.match(/const scheduleCategories = \[([^\]]*)\]/)
    expect(m, '页面里没有找到 scheduleCategories').toBeTruthy()
    const options = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1])
    for (const r of ROUTINE_SEED) {
      expect(options, `${r.title} 的分类「${r.category}」不在下拉选项里`).toContain(r.category)
    }
  })

  it('删掉一条例行事项时说明"已生成的日程不受影响"', () => {
    expect(SRC).toContain('已经生成到日历里的日程不受影响')
    expect(SRC).toContain('restoreRoutines')
  })
})

describe('日程的日期先后校验挂在字段上', () => {
  it('endDate 有 validator，而不是在提交通道里弹黄条', () => {
    // EditorModal 是「validate → emit → 关弹窗」：写在提交通道里的校验
    // 会让弹窗先关掉，用户填的一屏内容全丢
    expect(SRC).toContain("validator: scheduleEndAfterStart")
    expect(SRC).toContain('结束日期不能早于开始日期')
  })
})

describe('议程与学期事项模板（批次 F）', () => {
  it('宽屏日历与议程左右分栏，议程数据来自 taskAgenda', () => {
    expect(SRC).toContain('class="schedule-layout"')
    expect(SRC).toContain('class="schedule-agenda"')
    expect(SRC).toContain('taskAgenda({')
    expect(SRC).toContain('selectedDate.value')
  })

  it('宽屏点日期更新议程，窄屏（≤768px）仍打开当日弹窗', () => {
    expect(SRC).toContain('window.matchMedia(\'(max-width: 768px)\')')
    expect(SRC).toContain('selectedDate.value = dateStr')
    expect(SRC).toContain('dayDialogVisible.value = true')
  })

  it('回到今天同时重置日历光标与议程选中日期', () => {
    expect(SRC).toContain('cursor.value = d')
    expect(SRC).toContain('selectedDate.value = d')
  })

  it('议程保留新建日程 / 新建备忘 / 编辑 / 删除入口', () => {
    expect(SRC).toContain('createScheduleOnSelected')
    expect(SRC).toContain('createMemoOnSelected')
    expect(SRC).toContain('openScheduleEdit(item)')
    expect(SRC).toContain('confirmScheduleDelete(item)')
  })

  it('「例行清单」升级为「学期事项模板」，按钮文案同步', () => {
    expect(SRC).toContain('学期事项模板')
    expect(SRC).not.toContain('新增一环')
    expect(SRC).toContain('新增一项')
    expect(SRC).toContain('恢复默认模板')
  })

  it('模板项标默认/自定义与已排期/待排期/不在本学期', () => {
    expect(SRC).toContain('isDefaultRoutine(r)')
    expect(SRC).toContain('routineGenerated(r, win, store.node)')
    expect(SRC).toContain('routineState(r)')
    expect(SRC).toContain('已排期')
    expect(SRC).toContain('待排期')
    expect(SRC).toContain('不在本学期')
  })
})
