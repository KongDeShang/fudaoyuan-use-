import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  DAYS, PERIODS, DAY_OPTIONS, PERIOD_OPTIONS, dayLabel, periodLabel, slotLabel
} from '../src/renderer/src/utils/schedule.js'

/**
 * 一周七天、一天十节（审查 C8）。
 *
 * 两件事在这里钉住：
 *   ① 题面上的那一半 —— 课表编辑弹窗里「星期 / 节次」给的是**中文标签**
 *      （周一、第3节 10:00-10:45），不是裸数字 1…7 / 1…10；
 *   ② 表只有一份 —— 这张表原先在课表管理、出勤页、档案小课表里各有一份
 *      （出勤那份的注释还写着"与课表管理一致"，靠手抄保持一致）。
 *      改一处忘一处，同一个「第 5 节」就会在不同页面上是两段时间。
 */

describe('C8 星期与节次的表', () => {
  it('七天：值 1~7 连续、中文写法与短写法一一对上', () => {
    expect(DAYS.map(d => d.value)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(DAYS.map(d => d.label)).toEqual(['周一', '周二', '周三', '周四', '周五', '周六', '周日'])
    expect(DAYS.map(d => d.short)).toEqual(['一', '二', '三', '四', '五', '六', '日'])
  })

  it('十节：值 1~10 连续，每节都有起止时间', () => {
    expect(PERIODS.map(p => p.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    for (const p of PERIODS) {
      expect(p.time, `第 ${p.value} 节没有时间`).toMatch(/^\d{2}:\d{2}-\d{2}:\d{2}$/)
    }
  })

  it('时间本身讲得通：上午早于下午、每节结束早于开始、节与节不重叠', () => {
    const minutes = (s) => {
      const [h, m] = s.split(':').map(Number)
      return h * 60 + m
    }
    let prevEnd = -1
    for (const p of PERIODS) {
      const [start, end] = p.time.split('-')
      const s = minutes(start)
      const e = minutes(end)
      expect(e, `第 ${p.value} 节 ${p.time} 结束早于开始`).toBeGreaterThan(s)
      expect(s, `第 ${p.value} 节 ${p.time} 与上一节重叠`).toBeGreaterThanOrEqual(prevEnd)
      prevEnd = e
    }
  })

  it('下拉选项是 {label, value}，且标签不是数字本身（这就是 C8 的毛病）', () => {
    // EditorModal 的 select 认 {label, value}（见 resolveOptions 那里的 opt.label || opt）
    expect(DAY_OPTIONS[0]).toEqual({ value: 1, label: '周一' })
    expect(PERIOD_OPTIONS[0]).toEqual({ value: 1, label: '第1节 08:00-08:45' })
    // 裸数字是原来的样子：值 1~7 显示成 1~7
    expect(DAY_OPTIONS.every(o => o.label !== String(o.value))).toBe(true)
    expect(PERIOD_OPTIONS.every(o => o.label !== String(o.value))).toBe(true)
    // 节次的标签里要带时间 —— 选课时序靠它（"第 5 节是下午第一节"）
    expect(PERIOD_OPTIONS.every(o => /\d{2}:\d{2}/.test(o.label))).toBe(true)
  })

  it('dayLabel：数字与字符串都认，认不出来给空串（不编"周X"）', () => {
    expect(dayLabel(1)).toBe('周一')
    expect(dayLabel('3')).toBe('周三')
    expect(dayLabel(7)).toBe('周日')
    expect(dayLabel(1, true)).toBe('一')
    for (const bad of [0, 8, '', null, undefined, 'abc', {}]) {
      expect(dayLabel(bad)).toBe('')
    }
  })

  it('periodLabel / slotLabel：给人读的节次称呼', () => {
    expect(periodLabel(3)).toBe('第3节 10:00-10:45')
    expect(periodLabel('10')).toBe('第10节 19:55-20:40')
    expect(periodLabel(11)).toBe('')
    expect(slotLabel(1, 3)).toBe('周一 第3节')
    // 有一边认不出来时，别拼出"周undefined"，能写一半就写一半
    expect(slotLabel(99, 3)).toBe('第3节')
    expect(slotLabel(1, 99)).toBe('周一')
    expect(slotLabel(null, null)).toBe('')
  })
})

/**
 * 去掉注释再查"有没有抄第二份表"。
 *
 * 因为讲解**为什么**要改成共享表，注释里会引用旧写法与旧字面量
 * （"原先 options 是 `DAYS.map(d => d.value)`"、"格子表头写着第3节 10:00-10:45"）。
 * 注释里出现这些字样正是留痕，不该被判成"又抄了一份"。只留整行 `// `、
 * `/* *\/` 与 `<!-- -->` 三种写法 —— 够用，也不会误伤 `https://`。
 */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')
}

describe('C8 这张表只有一份：课表管理 / 出勤 / 档案小课表都从 utils/schedule 取', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  const IMPORTED = {
    '../src/renderer/src/views/Timetable.vue': "../utils/schedule",
    '../src/renderer/src/views/Attendance.vue': "../utils/schedule",
    '../src/renderer/src/components/student/MiniSchedule.vue': "../../utils/schedule"
  }

  for (const [path, from] of Object.entries(IMPORTED)) {
    it(`${path} 从 ${from} 引入，不自己再写一份作息表`, () => {
      const src = read(path)
      expect(src).toContain(`from '${from}'`)
      // 作息时间字面量只该出现在 utils/schedule.js 里
      const code = stripComments(src)
      expect(code, '又抄了一份节次时间').not.toMatch(/\d{2}:\d{2}-\d{2}:\d{2}/)
      expect(code, '又抄了一份节次表').not.toMatch(/const PERIODS = \[/)
    })
  }

  it('课表管理的下拉用带标签的那两份选项，不再是"把值当选项"', () => {
    const code = stripComments(read('../src/renderer/src/views/Timetable.vue'))
    expect(code).toMatch(/options: DAY_OPTIONS/)
    expect(code).toMatch(/options: PERIOD_OPTIONS/)
    expect(code).not.toMatch(/DAYS\.map\(d => d\.value\)/)
    expect(code).not.toMatch(/PERIODS\.map\(p => p\.value\)/)
  })
})

describe('C8 删掉一节课（以前课表里没有删除入口）', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/views/Timetable.vue', import.meta.url),
    'utf8'
  )

  it('走 useCrud 的 confirmDelete（B9 之后全应用同一个删除：确认 + 日志里能撤销）', () => {
    expect(src).toMatch(/const \{ confirmDelete: confirmDeleteLesson \} = useCrud\(store, \{/)
    expect(src).toMatch(/collection: 'timetable'/)
    expect(src).toMatch(/@click\.stop="confirmDeleteLesson\(lesson\(/)
  })

  it('删课按钮带对象名（标题/aria-label 都说清是哪一节）', () => {
    expect(src).toMatch(/slotLabel\(day\.value, p\.value\)/)
    expect(src).toMatch(/:title="`删除/)
    expect(src).toMatch(/:aria-label="`删除/)
  })

  it('✕ 平时不吃点击、悬停或键盘聚焦才显形（不然右上角是个隐形删除键）', () => {
    expect(src).toMatch(/\.lesson__del \{/)
    expect(src).toMatch(/opacity: 0;/)
    expect(src).toMatch(/pointer-events: none;/)
    expect(src).toMatch(/\.schedule-cell--occupied:hover \.lesson__del,/)
    expect(src).toMatch(/\.lesson__del:focus-visible \{/)
  })

  it('页头提示告诉用户去哪删（✕ 只在悬停时出现，不写就没人知道）', () => {
    expect(src).toMatch(/删课程用格子右上角的 ✕/)
  })
})
