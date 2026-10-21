import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 批次 4b · 课表按学期分开（源码级守门）。
 *
 * 课表加 `term` 与成绩/综测不同的地方：**课表没有任何日期**可以回落 ——
 * 一节"每周一第 1 节"的课没有日期，只有班级与格子。所以：
 *
 *   ① 老记录（没有 term）算哪一学期，只能由"设置里填的当前学期"决定；
 *   ② 页面上每一处按学期筛的地方都得用同一个回落，否则**格子与页头互相矛盾**
 *      （表头说"第一学期"、格子里趴着第二学期的课）；
 *   ③ 同一格在不同学期是两节课 ⇒ 页头的学期是往里筛的第一层，新增/编辑都要落在
 *      某一学期里，同格覆盖也要按"班级 + 学期 + 格子"来认。
 *
 * 另外三处"只显示一份课表"的地方（学生档案抽屉、出勤页的两张网格）不提供学期
 * 下拉，它们必须走 `currentTermOf`（设置里填的 → 数据里最新的 → ''）——
 * 少了它，设置里没填当前学期的机器上那几处会**整个空掉**。
 */
const read = (p) => readFileSync(new URL(`../../src/renderer/src/${p}`, import.meta.url), 'utf8')
const timetable = read('views/Timetable.vue')

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

describe('① 页面顶部有学期下拉，且它是往里筛的第一层', () => {
  it('下拉绑到 termChoices（现算 + 数据里出现过的），不是一张写死的表', () => {
    expect(timetable).toMatch(/v-model="selectedTerm"/)
    expect(timetable).toMatch(/v-for="t in termChoices"/)
    expect(timetable).toMatch(/termOptions as termOptionList/)
    expect(timetable).toMatch(/termsInUse\('timetable', store\.timetable\)/)
  })

  it('缺省学期：设置里填的 → 数据里最新的 → 按今天现算（永不落空）', () => {
    expect(timetable).toMatch(/currentTermOf\('timetable', store\.timetable, store\.settings\?\.semesterLabel\)/)
    expect(timetable).toMatch(/termForDate\(today\(\)\)/)
  })

  it('本班课表 = 本班 + 本学期，且学期这一维走 termOf（不是直接读 t.term）', () => {
    const code = stripComments(timetable)
    const body = code.slice(code.indexOf('const classSchedule = computed'))
    expect(body).toMatch(/\.filter\(t => t\.className === selectedClass\.value\)/)
    expect(body).toMatch(/\.filter\(t => termOf\('timetable', t, legacyTerm\.value\) === selectedTerm\.value\)/)
    expect(code, '直接读 t.term 会漏掉全部老课表').not.toMatch(/t\.term === selectedTerm\.value/)
  })

  it('页头那句话里的学期就是页面选的那个（否则表格与标题会互相矛盾）', () => {
    expect(timetable).toMatch(/const semesterLabel = computed\(\(\) => selectedTerm\.value/)
  })
})

describe('② 新增 / 编辑 / 同格覆盖都落在某一学期里', () => {
  it('表单里有「学期」，留空跟着页头那个', () => {
    expect(timetable).toMatch(/\{ key: 'term', label: '学期', type: 'select', options: \(\) => termOptionList\(\)/)
    expect(timetable).toMatch(/const term = String\(data\.term \|\| selectedTerm\.value \|\| ''\)\.trim\(\)/)
    expect(timetable).toMatch(/const payload = \{[\s\S]*?className: target,[\s\S]*?term,/)
  })

  it('点空格子新增时预填当前学期', () => {
    expect(timetable).toMatch(/term: selectedTerm\.value,/)
  })

  it('编辑一节老课时把"它现在算的那一学期"填进表单（保存即固化，见 D2）', () => {
    expect(timetable).toMatch(/term: termOf\('timetable', lesson, legacyTerm\.value\)/)
  })

  it('同格覆盖按「班级 + 学期 + 格子」认 —— 少了学期，编辑老课会多出一节', () => {
    const code = stripComments(timetable)
    expect(code).toMatch(/const dup = [\s\S]{0,200}?t\.className === payload\.className && t\.dayOfWeek === payload\.dayOfWeek && t\.period === payload\.period &&/)
    expect(code).toMatch(/termOf\('timetable', t, legacyTerm\.value\) === term/)
  })

  it('落到别的班/别的学期时说清落在哪儿', () => {
    expect(timetable).toContain('（已保存到「${target}」的课表）')
    expect(timetable).toContain('（已保存到 ${term} 的课表）')
  })
})

describe('③ 导入 / 下载模板接在同一条路上', () => {
  it('页头有「导入课表」与「下载模板」，且走共用对话框与声明', () => {
    expect(timetable).toMatch(/@click="openImport"/)
    expect(timetable).toMatch(/@click="downloadTemplate"/)
    expect(timetable).toMatch(/downloadSheetTemplate\(DATA_SHEETS\.timetable\)/)
    expect(timetable).toMatch(/<ImportDialog v-model="importOpen" collection="timetable" @done="onImported" \/>/)
  })

  it('导完把视角切到刚导的那一块（否则看着像没导进去）', () => {
    expect(timetable).toMatch(/function onImported\(\{ scope \} = \{\}\) \{/)
    expect(timetable).toMatch(/if \(scope\?\.className\) selectedClass\.value = scope\.className/)
    expect(timetable).toMatch(/if \(scope\?\.term\) selectedTerm\.value = scope\.term/)
  })

  it('班级清单与导入对话框里那个「班级」下拉是同一批值（store.classList）', () => {
    expect(timetable).toMatch(/const classList = computed\(\(\) => store\.classList \|\| \[\]\)/)
  })
})

describe('④ 只显示一份课表的三个地方：走 currentTermOf 而不是空空如也', () => {
  const cases = [
    ['components/student/StudentProfileDrawer.vue', "currentTermOf('timetable', store.timetable, store.settings?.semesterLabel)"],
    ['views/Attendance.vue', "currentTermOf('timetable', store.timetable, store.settings?.semesterLabel)"]
  ]

  for (const [file, expr] of cases) {
    it(`${file} 先收出当前学期那一份，再按班/人筛`, () => {
      const src = read(file)
      expect(src).toContain(expr)
      expect(src).toContain("termOf('timetable', t, term) === term")
    })
  }

  it('出勤页的两张网格（个人课表 / 班级考勤）用的是同一份', () => {
    const attendance = stripComments(read('views/Attendance.vue'))
    expect(attendance).toMatch(/const classLessons = computed\(\(\) => \{[\s\S]*?currentLessons\.value\.filter/)
    expect(attendance).toMatch(/const lessons = currentLessons\.value\.filter\(t => t\.className === cls\)/)
  })
})

describe('⑤ 课表学分与档案显示', () => {
  it('课表不再单独编辑学分，保存时从课程主数据取值', () => {
    expect(timetable).not.toContain("{ key: 'credit', label: '学分', type: 'number'")
    expect(timetable).toContain('function courseOfLesson')
    expect(timetable).toContain("credit: course?.credit || existing?.credit || ''")
  })

  it('格子标题包含学分，档案小课表也显示地点/老师/学分', () => {
    expect(timetable).toContain(":title=\"lessonTitle(day.value, p.value)\"")
    const mini = read('components/student/MiniSchedule.vue')
    expect(mini).toContain('l.location')
    expect(mini).toContain('l.teacher')
    expect(mini).toContain('${l.credit} 学分')
  })
})
