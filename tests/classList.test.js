import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  naturalCompare, sortClasses, classStats, managedClasses,
  classInfoOf, classInfoPatch, warnClue, toClassNameList, UNKNOWN_CLASS
} from '../src/renderer/src/utils/classList.js'

/**
 * 班级成为一等公民（用户：带 10 个班 / 300 名学生）。
 *
 * 这一批的动因是两个具体缺陷，两条都在这儿钉住：
 *   ① 班级清单是裸 `.sort()` —— 字符串排序，于是「计算机10班」排在
 *      「计算机2班」前面。这个清单喂的是全站十几个筛选下拉。
 *   ② 辅导员在设置里登记的班级（settings.classes）全站只被侧边栏那行摘要读过，
 *      而在学生表里冒出来的班名又没人认领 —— 两边各有各的信息，只取一边都丢东西。
 *
 * 另外钉住「班级成员不落库」这条纪律：人数永远从学生实时算，
 * 落一份到档案里就会出现两份真相（学生转班/退学不会同步）。
 */

const read = (p) => readFileSync(new URL(`../src/renderer/src/${p}`, import.meta.url), 'utf8')

/** 假 store：这一层只认字段，不需要 Pinia */
function fakeStore({ students = [], focus = [], psych = [], warnhelp = [], settings = {} } = {}) {
  const byName = new Map(students.map(s => [s.name, s]))
  return {
    students, focus, psych, warnhelp, settings,
    classOf: (name) => byName.get(name)?.class || ''
  }
}

describe('班级清单的自然序', () => {
  it('班号按数值排，不按字符排', () => {
    const list = ['计算机10班', '计算机2班', '计算机1班', '计算机20班', '计算机3班']
    expect(sortClasses(list)).toEqual([
      '计算机1班', '计算机2班', '计算机3班', '计算机10班', '计算机20班'
    ])
  })

  it('年级在前、专业居中、班号在后，三段都参与比较', () => {
    const list = ['2025级计科1班', '2024级计科10班', '2024级计科2班', '2024级软工1班']
    expect(sortClasses(list)).toEqual([
      '2024级计科2班', '2024级计科10班', '2024级软工1班', '2025级计科1班'
    ])
  })

  it('「未分班」永远垫底 —— 它是兜底分组，不是一个班', () => {
    expect(sortClasses(['未分班', '计科1班', '2024级软工2班']))
      .toEqual(['2024级软工2班', '计科1班', '未分班'])
  })

  it('排序是确定的：同样的输入任何次数都得到同样的顺序', () => {
    const list = ['1班', '01班', '甲班', 'A班', '2024级1班', '2024级01班']
    const once = sortClasses(list)
    for (let i = 0; i < 5; i++) expect(sortClasses([...list].reverse())).toEqual(once)
  })

  it('naturalCompare 对空值与前缀不炸', () => {
    expect(naturalCompare('', '1班')).toBeLessThan(0)
    expect(naturalCompare('计科1班', '计科1班')).toBe(0)
    // 前缀短的在前
    expect(naturalCompare('计科1班', '计科1班2组')).toBeLessThan(0)
    expect(naturalCompare(null, undefined)).toBe(0)
  })
})

describe('班名清单的兼容读法', () => {
  it('数组、逗号串、中文顿号串都能读', () => {
    expect(toClassNameList(['计科1班', ' 计科2班 '])).toEqual(['计科1班', '计科2班'])
    expect(toClassNameList('计科1班,计科2班')).toEqual(['计科1班', '计科2班'])
    expect(toClassNameList('计科1班、计科2班')).toEqual(['计科1班', '计科2班'])
    expect(toClassNameList('')).toEqual([])
    expect(toClassNameList(undefined)).toEqual([])
  })
})

describe('每班的人数 / 男女 / 重点关注', () => {
  const students = [
    { id: 's1', name: '张三', class: '计科1班', gender: '男' },
    { id: 's2', name: '李四', class: '计科1班', gender: '女' },
    { id: 's3', name: '王五', class: '计科2班', gender: '男' },
    { id: 's4', name: '赵六', class: '', gender: '男' }
  ]

  it('人数与男女按班级统计', () => {
    const m = classStats(fakeStore({ students }))
    expect(m.get('计科1班')).toMatchObject({ total: 2, male: 1, female: 1 })
    expect(m.get('计科2班')).toMatchObject({ total: 1, male: 1, female: 0 })
  })

  it('没填班级的学生进「未分班」组，不是被丢掉', () => {
    const m = classStats(fakeStore({ students }))
    expect(m.get(UNKNOWN_CLASS)).toMatchObject({ total: 1 })
  })

  it('重点关注 = 关注名单里有的 ∪ 心理危机（与 Students 页原来那个口径一致）', () => {
    const m = classStats(fakeStore({
      students,
      focus: [{ studentId: 's1', studentName: '张三', level: 'L1' }],
      psych: [
        // 现行 schema 是 riskLevel；旧备份里是 level（两套都要认，见 utils/psych.js）
        { studentId: 's2', studentName: '李四', riskLevel: '高危' },
        // 已缓解的不算危机
        { studentId: 's3', studentName: '王五', level: '危机', relieved: true },
        // 中危只是"要盯着"，不是危机
        { studentId: 's3', studentName: '王五', riskLevel: '中危' }
      ]
    }))
    expect(m.get('计科1班').focus).toBe(2)
    expect(m.get('计科2班').focus).toBe(0)
  })

  it('按 name 而不是 id 也能匹配（老记录里只有姓名）', () => {
    const m = classStats(fakeStore({
      students,
      focus: [{ studentName: '张三', level: 'L2' }]
    }))
    expect(m.get('计科1班').focus).toBe(1)
  })
})

describe('我管的班 = 登记的 ∪ 学生里出现过的', () => {
  const students = [
    { id: 's1', name: '张三', class: '计科1班' },
    { id: 's2', name: '李四', class: '临时托管班' }
  ]

  it('两边都要，并标出哪一边来的', () => {
    const rows = managedClasses(fakeStore({
      students,
      settings: { classes: ['计科1班', '计科2班'] }
    }))
    expect(rows.map(r => r.className)).toEqual(['计科1班', '计科2班', '临时托管班'])
    expect(rows.find(r => r.className === '计科1班').registered).toBe(true)
    // 登记了但一个学生都没有：留着，人数 0 —— 这是"开学前先把班建好"的正常状态
    expect(rows.find(r => r.className === '计科2班')).toMatchObject({ registered: true, total: 0 })
    // 有学生但没登记：也留着，标未登记
    expect(rows.find(r => r.className === '临时托管班')).toMatchObject({ registered: false, total: 1 })
  })

  it('旧版的逗号串也算数（老用户升级后班级不会凭空消失）', () => {
    const rows = managedClasses(fakeStore({ students, settings: { classes: '计科1班,计科2班' } }))
    expect(rows.map(r => r.className)).toEqual(['计科1班', '计科2班', '临时托管班'])
  })

  it('一个班都没有时返回空数组，不返回一条空名字的假班', () => {
    expect(managedClasses(fakeStore())).toEqual([])
  })

  it('顺序是自然序（登记与未登记混在一起也按班号排）', () => {
    const rows = managedClasses(fakeStore({
      students: [{ id: 'x', name: '甲', class: '计科10班' }],
      settings: { classes: ['计科2班'] }
    }))
    expect(rows.map(r => r.className)).toEqual(['计科2班', '计科10班'])
  })
})

describe('班级档案：改一个班的班主任 / 备注 / 标签', () => {
  const store = fakeStore({ settings: { classInfo: { 计科1班: { headTeacher: '王老师' } } } })

  it('读一个没登记过的班返回空对象，不是 undefined', () => {
    expect(classInfoOf(store, '计科1班')).toEqual({ headTeacher: '王老师' })
    expect(classInfoOf(store, '查无此班')).toEqual({})
  })

  it('写进去不改原对象（store.settings 是整体替换的，不能就地改）', () => {
    const before = JSON.parse(JSON.stringify(store.settings))
    const next = classInfoPatch(store, '计科1班', { notes: '校企合作班' })
    expect(next.classInfo['计科1班']).toEqual({ headTeacher: '王老师', notes: '校企合作班' })
    expect(store.settings).toEqual(before)
  })

  it('清空某一项时把键删掉，不留空壳（否则"什么都没有"会被当成有档案）', () => {
    const next = classInfoPatch(store, '计科1班', { headTeacher: '', tags: [] })
    expect(next.classInfo['计科1班']).toBeUndefined()
    expect(next.classInfo).toEqual({})
  })
})

describe('卡片上那条线索：学业预警', () => {
  const students = [
    { id: 's1', name: '张三', class: '计科1班' },
    { id: 's2', name: '李四', class: '计科2班' }
  ]
  const store = fakeStore({
    students,
    warnhelp: [
      { studentName: '张三', failCredits: 12 },   // 红（≥10）
      { studentName: '张三', failCredits: 6 },    // 黄
      { studentName: '李四', failCredits: 7 }     // 黄
    ]
  })

  it('按班级归类，并单独点出红色条数', () => {
    expect(warnClue(store, '计科1班')).toBe('学业预警 2 人（红 1）')
    expect(warnClue(store, '计科2班')).toBe('学业预警 1 人')
  })

  it('没有预警记录时返回空串 —— 不等于「一切正常」', () => {
    // 「没查到记录」和"这个班确实都好好的"是两件事：更可能是这学期还没录。
    // 要不要把它显示成「一切正常」，由页面决定（ClassCard 的 ok-text）。
    expect(warnClue(store, '查无此班')).toBe('')
  })
})

// ---------- 源码守卫 ----------

describe('ClassCard：能被放进 <transition mode="out-in"> 的视图里', () => {
  const card = read('components/class/ClassCard.vue')

  it('模板是单根 —— 多一个顶层节点会让页面永久空白', () => {
    const tpl = card.slice(card.indexOf('<template>'), card.indexOf('</template>'))
    const roots = [...tpl.matchAll(/^<([a-zA-Z][\w-]*)/gm)]
    expect(roots).toHaveLength(1)
  })

  it('卡片自己挂 v-activate（可点击的非按钮元素必须键盘够得着）', () => {
    expect(card).toMatch(/v-activate/)
    expect(card).toContain('role="button"')
  })

  it('click 是**声明过的**自定义事件', () => {
    // 不声明的话，调用方写在 <ClassCard @click> 上的监听会同时落成根元素上的
    // 原生监听，一次点击触发两遍（打开两次抽屉）。
    expect(card).toMatch(/defineEmits\(\['click'\]\)/)
  })

  it('不认识 store —— 纯展示组件，数据由调用方传', () => {
    expect(card).not.toContain('useAppStore')
  })
})

describe('班级卡片不再各页一份', () => {
  // 成绩、学生都已改为“左班级导航 + 右内容”的紧凑结构，不再使用班级卡片。
  const PAGES = ['Discipline', 'Warnhelp']

  it('仍使用班级卡片的页面都用共享的 ClassGrid + ClassCard', () => {
    for (const p of PAGES) {
      const src = read(`views/${p}.vue`)
      expect(src, `${p}.vue 应当 import ClassCard`).toContain("import ClassCard from '../components/class/ClassCard.vue'")
      expect(src, `${p}.vue 应当用 <ClassCard`).toContain('<ClassCard')
    }
  })

  it('那些各写一份的 .xxx-class-card 样式规则都删干净了', () => {
    // 只认"行首的选择器"，注释里提到旧名字是在说明删了什么，不是死规则。
    for (const sel of ['.class-card', '.disc-class-card', '.warn-class-card', '.score-class-card']) {
      for (const p of PAGES) {
        const src = read(`views/${p}.vue`)
        const re = new RegExp('^\\s*\\' + sel + '\\s*[,{]', 'm')
        expect(re.test(src), `${p}.vue 里还留着 ${sel} 规则`).toBe(false)
      }
    }
  })

  it('同一个数不在同一张卡上说两遍（关注人数只走 chips）', () => {
    // Home 与 Students 一度既传 focus（组件内部的「关注 N」chip）又挂
    // 「重点 N 人」的 badge —— 一排十张卡片看过去，同一个数出现两次就是噪音。
    // 处分/成绩/预警那些页都只用 chip 说这个数。
    for (const p of ['Home', 'Students']) {
      const src = read(`views/${p}.vue`)
      expect(src, `${p}.vue 又给同一张卡挂了一个重复的关注数胶囊`).not.toMatch(/:badge="[^"]*(focus|重点)/)
    }
  })

  it('首页有「我的班级」区', () => {
    const home = read('views/Home.vue')
    expect(home).toContain('我的班级')
    // 概念 A 起首页班级区收敛成右侧「今日状态」栏里的一个入口胶囊（点击进学生页），不再铺整张 ClassGrid
    expect(home).toContain('ws-cap')
    expect(home).toContain('managedClasses(store)')
  })

  it('学生页使用紧凑班级导航，不再退回大块班级卡墙', () => {
    const students = read('views/Students.vue')
    expect(students).toContain('students-class-rail')
    expect(students).toContain('students-class-item')
    expect(students).not.toContain('<ClassCard')
  })
})

/**
 * B 族（2026-10-07）。批次 1 只换了 A 族四页，另外八页的卡片当时仍是各写一份：
 * 圆角 14px、列宽 220/230px 两种、hover 又一套，与 A 族刚统一的卡片并排看就是
 * 两种货。这一批随 useGroupDrill 铺开时一并换掉。
 */
describe('B 族八个分组页也用同一张卡片', () => {
  const PAGES = ['Psych', 'Finance', 'Honor', 'Comp', 'Org', 'Meeting', 'Party', 'Alumni']

  it('八个页面都 import 了共享的 ClassGrid + ClassCard', () => {
    for (const p of PAGES) {
      const src = read(`views/${p}.vue`)
      expect(src, `${p}.vue 应当 import ClassCard`).toContain("import ClassCard from '../components/class/ClassCard.vue'")
      expect(src, `${p}.vue 应当 import ClassGrid`).toContain("import ClassGrid from '../components/class/ClassGrid.vue'")
      expect(src, `${p}.vue 应当用 <ClassCard`).toContain('<ClassCard')
    }
  })

  it('各写一份的 .xxx-group-card 样式规则都删干净了', () => {
    // 只认"行首的选择器"：注释里提到旧名字是在说明删了什么，不是死规则。
    for (const p of PAGES) {
      const src = read(`views/${p}.vue`)
      expect(src, `${p}.vue 里还留着 .xxx-group-card 规则`)
        .not.toMatch(/^\s*\.\w+-group-card[\w-]*\s*[,{]/m)
    }
  })

  it('按班级分的那一层：大数字是花名册人数，本栏目自己的数挂成一条 chip', () => {
    // 这六页的班名来自学生档案，查得到人数；Meeting/Alumni 的班名是记录里
    // 手填/归档时的字面量，查不到也不能瞎写一个「0 人」（见各自 cardProps 的注释）。
    for (const p of ['Psych', 'Finance', 'Honor', 'Comp', 'Org']) {
      const src = read(`views/${p}.vue`)
      expect(src, `${p}.vue 应当用 classStats 取班级人数`).toContain('classStats(store)')
      expect(src, `${p}.vue 的卡片应当把本栏目的数挂成 chip`)
        .toMatch(/extraChips: \[\{ text: `[^`]*\$\{g\.count\}/)
    }
    // 党团这一页的分组来自 useGroupDrill，组上没有 count 字段 —— 那条
    // 「每名学生只留最新一条」的流程让 records.length 本身就是团员人数。
    const party = read('views/Party.vue')
    expect(party).toContain('classStats(store)')
    expect(party).toMatch(/extraChips: \[\{ text: `[^`]*\$\{g\.records\.length\}/)
    for (const p of ['Meeting', 'Alumni']) {
      const src = read(`views/${p}.vue`)
      expect(src, `${p}.vue 不该去查花名册人数`).not.toContain('classStats(store)')
    }
  })
})
