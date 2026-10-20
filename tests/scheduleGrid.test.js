import { describe, it, expect } from 'vitest'
import { buildScheduleGrid, asScheduleGrid, parseScheduleGrid } from '../src/renderer/src/utils/scheduleGrid.js'
import { parseCsvTable, mapTable } from '../src/renderer/src/utils/importer.js'
import { DATA_SHEETS, sheetAliases } from '../src/renderer/src/utils/dataSheets.js'
import { DAYS, PERIODS } from '../src/renderer/src/utils/schedule.js'

/**
 * 课表的「整块网格」：7 列（周一~周日）× 第 1~10 节。
 *
 * 为什么课表的导入模板不是一行一节课的长表：课表**本来就是**一张网格，
 * 让人先把网格手工拆成 50 行长表，等于把最容易出错的那一步留给用户自己做。
 *
 * 下面钉的是"这张网格自己能不能读回来"，五条：
 *   ① 模板长什么样（7 列 + 10 行、第一行是填法说明）
 *   ② **空模板导不出任何一行** —— 这一条最要紧：模板里绝不能有示例课程
 *      （成绩模板那行示例是靠"学生名单里查无此人"被跳过的，课表没有这层保护，
 *      一行示例课程会被当成真的课导进用户自己选的班级与学期）
 *   ③ 一格里那四段（课程名|教师|地点|周次）怎么切
 *   ④ 空着的格子当没填（老师常写「-」「无」），不生成记录、也不会删掉已有的课
 *   ⑤ 认不出的行/列**报出来**，不静默丢掉（否则用户看着"导入成功"，课少了两节）
 */
/** 去掉模板开头那个 UTF-8 BOM —— 测试里要看清"表头到底长什么样"，别让它挡住 */
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s)

const parseGrid = (text, scope) => {
  const table = parseCsvTable(text)
  const grid = asScheduleGrid(table)
  expect(grid, '这份文本没被认成网格').toBeTruthy()
  return parseScheduleGrid(grid, scope)
}

/** 把模板的某一格填上内容，返回一份新的 CSV 文本 */
function withCell(dayLabel, periodNo, value) {
  const lines = stripBom(buildScheduleGrid()).split('\n')
  const head = lines[1].split(',').map(s => s.trim())
  const col = head.indexOf(dayLabel)
  expect(col, `表头里没有「${dayLabel}」`).toBeGreaterThan(0)
  const at = lines.findIndex((l, i) => i > 1 && l.startsWith(`第${periodNo}节`))
  expect(at, `模板里没有第 ${periodNo} 节那一行`).toBeGreaterThan(0)
  const cells = lines[at].split(',')
  cells[col] = value
  lines[at] = cells.join(',')
  return lines.join('\n')
}

describe('① 模板的形状', () => {
  const text = buildScheduleGrid()
  const lines = stripBom(text).split('\n')

  it('第一行是填法说明（所以模板里不需要示例课程）', () => {
    expect(lines[0].startsWith('#')).toBe(true)
    expect(lines[0]).toContain('课程名')
  })

  it('表头是「节次 + 周一~周日」，七天一张不落', () => {
    expect(lines[1]).toBe(['节次', ...DAYS.map(d => d.label)].join(','))
    expect(DAYS).toHaveLength(7)
  })

  it('正文是第 1~10 节 × 七天', () => {
    const body = lines.slice(2)
    expect(body).toHaveLength(PERIODS.length)
    expect(body[0].startsWith('第1节')).toBe(true)
    expect(body[body.length - 1].startsWith(`第${PERIODS.length}节`)).toBe(true)
  })

  it('带 UTF-8 BOM（与全站其它模板一致，Excel 打开中文不乱码）', () => {
    expect(text.charCodeAt(0)).toBe(0xfeff)
  })

  it('它声明为课表的模板（buildTemplate 认 gridTemplate 这个口子）', () => {
    expect(DATA_SHEETS.timetable.gridTemplate).toBe(buildScheduleGrid)
  })
})

describe('② 空模板导不出任何一行', () => {
  it('模板 → 解析：0 行、0 错', () => {
    const { rows, errors } = parseGrid(buildScheduleGrid(), { className: '计算机1班', term: '2025-2026学年第一学期' })
    expect(rows).toEqual([])
    expect(errors).toEqual([])
  })

  it('认形状这一步同样认得出（网格 vs 长表的分流靠它）', () => {
    const grid = asScheduleGrid(parseCsvTable(buildScheduleGrid()))
    expect(grid).toBeTruthy()
    expect(grid.note.startsWith('#')).toBe(true)
    // 说明行被摘掉了，真表头是「节次,周一…」
    expect(grid.headers[0]).toBe('节次')
    expect(grid.rows.length).toBe(PERIODS.length)
  })
})

describe('③ 一格里的四段', () => {
  it('只填课程名', () => {
    const { rows } = parseGrid(withCell('周三', 3, '高等数学'), { className: '计算机1班', term: 'T' })
    expect(rows).toEqual([{ className: '计算机1班', term: 'T', dayOfWeek: 3, period: 3, course: '高等数学' }])
  })

  it('课程名|教师|地点|周次', () => {
    const { rows } = parseGrid(withCell('周一', 1, '线性代数|张老师|数学楼A101|1-8周'), { className: 'C', term: 'T' })
    expect(rows[0]).toMatchObject({
      dayOfWeek: 1, period: 1, course: '线性代数',
      teacher: '张老师', location: '数学楼A101', weeks: '1-8周'
    })
  })

  it('课程名|教师|地点|周次|学分', () => {
    const { rows } = parseGrid(withCell('周一', 1, '线性代数|张老师|数学楼A101|1-8周|3.5'), { className: 'C', term: 'T' })
    expect(rows[0]).toMatchObject({
      dayOfWeek: 1, period: 1, course: '线性代数',
      teacher: '张老师', location: '数学楼A101', weeks: '1-8周', credit: '3.5'
    })
  })

  it('**没写的段不进这一行**（否则"只填课名"会把已有的老师抹掉）', () => {
    const { rows } = parseGrid(withCell('周二', 2, '大学英语'), { className: 'C', term: 'T' })
    expect('teacher' in rows[0]).toBe(false)
    expect('location' in rows[0]).toBe(false)
    expect('weeks' in rows[0]).toBe(false)
  })

  it('全角竖线也认（中文输入法下最常敲出来的那个）', () => {
    const { rows } = parseGrid(withCell('周五', 5, '体育｜李老师'), { className: 'C', term: 'T' })
    expect(rows[0]).toMatchObject({ dayOfWeek: 5, period: 5, course: '体育', teacher: '李老师' })
  })
})

describe('④ 空着的格子 / 表示空堂的写法', () => {
  for (const blank of ['', '-', '—', '/', '无']) {
    it(`「${blank || '（空）'}」不当成一节课`, () => {
      const { rows, errors } = parseGrid(withCell('周四', 4, blank), { className: 'C', term: 'T' })
      expect(rows).toEqual([])
      expect(errors).toEqual([])
    })
  }

  it('一天里只有一格有课，别的格子不影响它', () => {
    const { rows } = parseGrid(withCell('周日', 10, '晚自习'), { className: 'C', term: 'T' })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ dayOfWeek: 7, period: 10, course: '晚自习' })
  })
})

describe('⑤ 放不进格子的，报出来而不是丢掉', () => {
  it('节次认不出的行，连行号一起报', () => {
    const lines = stripBom(buildScheduleGrid()).split('\n')
    const cells = lines[2].split(',')
    cells[0] = '一早'       // 第 1 节那一行的行首写了个认不出的东西
    cells[1] = '高数'       // 而且那一行确实有课 —— 不报出来就会被静默丢掉
    lines[2] = cells.join(',')
    const { rows, errors } = parseGrid(lines.join('\n'), { className: 'C', term: 'T' })
    expect(rows).toEqual([])
    expect(errors).toHaveLength(1)
    expect(errors[0].reason).toContain('认不出是第几节')
    expect(errors[0].line, '行号要能让用户回文件里改').toBe(3)
  })

  it('认不出星期的列里有内容 → 报，且不影响别的列', () => {
    // 多出一列**没有列名**的（Excel 里手滑多敲一个逗号就长这样）。列名写了
    // 别的字（如「备忘」）时整张表根本认不成网格，会交给列映射那条路 ——
    // 那是另一回事，见第 ⑥ 组。
    const lines = stripBom(buildScheduleGrid()).split('\n')
    lines[1] = lines[1] + ','
    for (let i = 2; i < lines.length; i++) lines[i] = lines[i] + (i === 2 ? ',临时班会' : ',')
    const { rows, errors } = parseGrid(lines.join('\n'), { className: 'C', term: 'T' })
    expect(rows).toEqual([])
    expect(errors).toHaveLength(1)
    expect(errors[0].reason).toContain('认不出是星期几')
  })

  it('有一行坏了，旁边的好行照样导进去（不是一坏全废）', () => {
    let text = withCell('周二', 2, '大学英语')
    const lines = text.split('\n')
    const cells = lines[2].split(',')
    cells[0] = '一早'       // 把第 1 节那一行弄坏，第 2 节那行不动
    lines[2] = cells.join(',')
    text = lines.join('\n')
    const { rows, errors } = parseGrid(text, { className: 'C', term: 'T' })
    expect(errors).toHaveLength(1)
    expect(rows).toEqual([{ className: 'C', term: 'T', dayOfWeek: 2, period: 2, course: '大学英语' }])
  })

  it('一格里只有竖线（后面几段全空）→ 不生成空课程', () => {
    const { rows } = parseGrid(withCell('周六', 6, '|||'), { className: 'C', term: 'T' })
    expect(rows).toEqual([])
  })
})

describe('⑥ 形状认得出/认不出', () => {
  it('不是网格的表（长表那种）交回列映射', () => {
    const long = DATA_SHEETS.timetable.template.map(f => f.label).join(',')
    const table = parseCsvTable(long + '\n' + '计算机1班,2025-2026学年第一学期,周一,第1节,高等数学,张老师,数学楼A101,每周,')
    expect(asScheduleGrid(table)).toBe(null)
    // 而且长表那条路仍然认得出来（课表也支持长表，10 列都在）
    const { unmatched } = mapTable(sheetAliases(DATA_SHEETS.timetable), table)
    expect(unmatched).toEqual([])
  })

  it('首格不是「节次」，哪怕整张表长得像网格也不算', () => {
    const table = parseCsvTable(['星期,周一,周二', '第1节,高数,'].join('\n'))
    expect(asScheduleGrid(table)).toBe(null)
  })

  it('模板自带的 BOM 不会让「节次」认不出来', () => {
    // 模板开头的 U+FEFF 是靠 CSV 解析里那句 `parseCsvLine` 的 trim 去掉的
    // （JS 的 trim 把 U+FEFF 当空白）。这一条钉住这层耦合：哪天有人把 trim
    // 换掉，"下载模板 → 填好 → 导入"就会在判形状这一步静默走回列映射。
    const table = parseCsvTable(buildScheduleGrid())
    // 说明行的行首那个『#』还在最前面 —— 也就是 BOM 确实被 trim 掉了，没有挡住它
    expect(table.headers[0].startsWith('#')).toBe(true)
    expect(table.rows[0][0], '真表头是它下面那一行').toBe('节次')
    expect(asScheduleGrid(table)).toBeTruthy()
  })
})

describe('⑦ 课表模板包含学分', () => {
  it('模板说明和长表列都包含学分', () => {
    expect(stripBom(buildScheduleGrid()).split('\n')[0]).toContain('学分')
    expect(DATA_SHEETS.timetable.template.some(c => c.key === 'credit')).toBe(true)
  })
})
