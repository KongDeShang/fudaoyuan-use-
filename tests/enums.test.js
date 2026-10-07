import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { RECORD_EDITOR_FIELDS } from '../src/renderer/src/utils/recordEditorFields.js'
import * as statusConsts from '../src/renderer/src/utils/constants/status.js'
import * as dictConsts from '../src/renderer/src/utils/constants/dict.js'
import * as schoolConsts from '../src/renderer/src/utils/constants/school.js'
import * as focusLevel from '../src/renderer/src/utils/focusLevel.js'
import * as dates from '../src/renderer/src/utils/dates.js'
import { ZONGCE_DIMENSIONS, ZONGCE_TOTAL_MAX, WARN_YELLOW, WARN_RED, WARN_LEVELS } from '../src/renderer/src/utils/constants/status.js'
import { studyWarnLevelName } from '../src/renderer/src/utils/ai/policy.js'
import { generateDemoData } from '../src/renderer/src/utils/demo.js'

/**
 * 枚举口径的四道门。
 *
 * 前面那批漂移（见 constants/status.js 顶部的清单）单靠"改对一次"是不够的：
 * 每一条都是**同一个字段在三个地方各有一份**才发生的 —— 栏目页表单、档案抽屉、
 * 页面渲染/统计。这个文件把"只留一份"这件事变成可执行的断言：
 *
 *   ① 抽屉里每个下拉的选项数组，必须**就是** constants 里导出的那个数组（引用相等）
 *   ② 同一个名字不许从两个 constants 模块各导出一次
 *   ③ 综测各维度满分之和 = 总分上限（原先抽屉那份是 160 分制、页面是 100 分制）
 *   ④ 演示数据里出现的每个值，抽屉的下拉一定选得出来
 *      （这条最像"用户真会遇到的事"：打开一条记录、什么都不改、点保存，
 *        不该把值改掉 —— ④ 一旦失败，那条记录就已经在变成另一种东西了）
 */

// 常量数组的"仓库"。抽屉里的 options 必须能在其中找到**同一个引用**。
const POOLS = [
  ['constants/status.js', statusConsts],
  ['constants/dict.js', dictConsts],
  ['constants/school.js', schoolConsts],
  ['utils/focusLevel.js', focusLevel],
  ['utils/dates.js', dates]
]

function sourceOf(arr) {
  for (const [name, mod] of POOLS) {
    for (const [key, value] of Object.entries(mod)) {
      if (value === arr) return `${name} 的 ${key}`
    }
  }
  return null
}

function viewSource(file) {
  return readFileSync(new URL(`../src/renderer/src/views/${file}`, import.meta.url), 'utf8')
}

/** 渲染层所有 .vue（视图 + 组件，含子目录），返回 [相对名, 源码]。 */
function vueFiles() {
  const out = []
  const walk = (rel) => {
    const dir = new URL('../src/renderer/src/' + rel, import.meta.url)
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const child = rel + e.name
      if (e.isDirectory()) walk(child + '/')
      else if (e.name.endsWith('.vue')) out.push([child, readFileSync(new URL(child, new URL('../src/renderer/src/', import.meta.url)), 'utf8')])
    }
  }
  walk('views/')
  walk('components/')
  return out
}

describe('① 抽屉的选项直接引用 constants（不是抄一份内容相同的）', () => {
  it('每个 select 字段的 options 都能追到某个常量数组', () => {
    const orphans = []
    for (const [domain, cfg] of Object.entries(RECORD_EDITOR_FIELDS)) {
      for (const f of cfg.fields) {
        if (f.type !== 'select' || typeof f.options === 'function') continue
        if (sourceOf(f.options)) continue
        // 节次区间（考勤的 startPeriod/endPeriod）是**连续数字**，不是可漂移的枚举：
        // 它由上课时间表决定，1..10 就是 1..10，写成常量只是多一层间接。
        const contiguous = f.options.every((v, i) => v === i + 1)
        if (contiguous) continue
        orphans.push(`${domain}.${f.key} = ${JSON.stringify(f.options).slice(0, 80)}`)
      }
    }
    expect(orphans, `这些选项不是 constants 里的数组，等于又抄了一份：\n${orphans.join('\n')}`).toEqual([])
  })
})

describe('② 同一个常量名不许有两个出处', () => {
  it('constants/status.js、dict.js、school.js 之间没有重名导出', () => {
    const seen = new Map()
    const dup = []
    for (const [name, mod] of POOLS) {
      if (!name.startsWith('constants/')) continue
      for (const key of Object.keys(mod)) {
        if (seen.has(key)) dup.push(`${key}：${seen.get(key)} 与 ${name}`)
        else seen.set(key, name)
      }
    }
    // 同名两份的代价：改了一份、另一份还在被某个页面引用着，
    // 于是"改了却没生效" —— 上一版 HONOR_TYPES / FINANCE_TYPES / SCHOLARSHIP_LEVELS
    // / POLITICS 都是这么分裂的（值还不一样）。
    expect(dup, `重名导出：\n${dup.join('\n')}`).toEqual([])
  })
})

describe('③ 综测：维度满分与总分上限一致', () => {
  it('六个维度满分之和 = ZONGCE_TOTAL_MAX', () => {
    const sum = ZONGCE_DIMENSIONS.reduce((a, d) => a + d.max, 0)
    expect(sum).toBe(ZONGCE_TOTAL_MAX)
  })

  it('抽屉里每个维度的上限就是常量里的上限（原先抽屉是 30/50/20/20/20/20）', () => {
    for (const d of ZONGCE_DIMENSIONS) {
      const field = RECORD_EDITOR_FIELDS.zongce.fields.find(f => f.key === d.key)
      expect(field, `抽屉里缺少维度 ${d.key}`).toBeTruthy()
      expect(field.label).toBe(d.label)
      expect(field.max).toBe(d.max)
    }
    const total = RECORD_EDITOR_FIELDS.zongce.fields.find(f => f.key === 'total')
    expect(total.max).toBe(ZONGCE_TOTAL_MAX)
  })
})

describe('④ 演示数据里的值，抽屉一定选得出来', () => {
  // 报表模式：compAwards / compWorks 目前**不落盘**（科创的竞赛与成果还没有
  // 持久化的集合，见交付报告里未修清单）。它们一旦开始落盘，把域名从这份
  // 名单里删掉即可 —— 本用例会立刻开始检查它们；名单留着却已经不缺，用例会失败。
  const NOT_PERSISTED = ['compAwards', 'compWorks']

  it('每个 select 字段：数据里出现过的值都在可选项里', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const store = { markDirty: vi.fn() }
    generateDemoData(store, { studentCount: 40 })
    vi.restoreAllMocks()

    const missing = new Set()
    for (const [domain, cfg] of Object.entries(RECORD_EDITOR_FIELDS)) {
      const list = store[domain]
      if (!Array.isArray(list)) {
        missing.add(`集合 ${domain} 不在 store 上（未落盘？）`)
        continue
      }
      for (const f of cfg.fields) {
        if (f.type !== 'select' || typeof f.options === 'function') continue
        const allowed = f.options.map(o => (o && typeof o === 'object' ? o.value : o))
        for (const r of list) {
          const v = r[f.key]
          if (v === undefined || v === null || v === '') continue
          if (!allowed.includes(v)) missing.add(`${domain}.${f.key} = 「${v}」（可选：${allowed.join('/')}）`)
        }
      }
    }
    // 未落盘的集合单独报，别和"值选不出来"混在一起
    const absent = [...missing].filter(m => m.startsWith('集合 '))
    expect(
      absent.filter(m => !NOT_PERSISTED.some(d => m.includes(` ${d} `))),
      '这些集合在 store 上不存在，却也没有登记在 NOT_PERSISTED 里'
    ).toEqual([])
    expect([...missing].filter(m => !m.startsWith('集合 ')), '这些值在抽屉里选不出来').toEqual([])
  })

  it('未落盘的集合确实还没落盘（登记过期了就该把它从名单里删掉）', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const store = { markDirty: vi.fn() }
    generateDemoData(store, { studentCount: 40 })
    vi.restoreAllMocks()
    for (const d of NOT_PERSISTED) {
      expect(Array.isArray(store[d]), `${d} 已经落盘了，请从 NOT_PERSISTED 名单里删掉`).toBe(false)
    }
  })
})

describe('⑤ 栏目页不自抄枚举', () => {
  // [文件, 必须引用的常量, 不许再出现的字面量片段]
  const CASES = [
    ['Safety.vue', ['SAFETY_TYPES', 'SAFETY_LEVELS', 'SAFETY_STATUS'], /'重大',\s*'较大'|'一般',\s*'较重'/],
    ['Discipline.vue', ['DISCIPLINE_TYPES', 'DISCIPLINE_REFLECTION', 'DISCIPLINE_STATUS'], /'警告',\s*'严重警告'|'不要求',\s*'待上交'/],
    ['Graduate.vue', ['GRADUATE_STATUS'], /'已签约',\s*'待就业'/],
    ['Psych.vue', ['PSYCH_RISK_LEVELS'], /'高危',\s*'中危'/],
    ['Dorm.vue', ['DORM_CHECK_LEVELS'], /'优',\s*'良',\s*'差'/],
    ['Meeting.vue', ['MEETING_TYPES'], /'辅导员主题班会',\s*'团日活动'/],
    ['Party.vue', ['PARTY_KINDS', 'PARTY_STAGES', 'LEAGUE_STAGES'], /'入党申请',\s*'入党积极分子'|'入团申请',\s*'入团积极分子'/],
    ['Focus.vue', ['FOCUS_CATEGORIES', 'FOCUS_LEVEL_OPTIONS'], /'心理',\s*'学业',\s*'经济'/],
    ['Leave.vue', ['LEAVE_STATUS', 'LEAVE_HOLIDAYS', 'LEAVE_TRANSPORTS', 'LEAVE_ARRIVE'], /'国庆假期',\s*'寒假'|'高铁',\s*'火车'/],
    ['Warnhelp.vue', ['WARNHELP_STATUS', 'WARNHELP_TYPES'], /'预警中',\s*'已帮扶'/],
    ['Students.vue', ['ENROLL_STATUS', 'HUKOU_TYPES', 'POLITICS', 'GRADES', 'ETHNICITIES'], /'农业户口',\s*'非农业户口'|'汉族',\s*'蒙古族'/],
    ['Comp.vue', ['COMP_LEVELS', 'COMP_GRADES', 'COMP_WORK_TYPES', 'AUTHOR_ORDERS'], /'国家级',\s*'省级',\s*'校级'|'一等奖',\s*'二等奖'/],
    ['Scores.vue', ['ZONGCE_GRADES', 'ZONGCE_DIMENSIONS', 'ZONGCE_TOTAL_MAX'], /'优秀',\s*'良好',\s*'合格'/],
    ['Tasks.vue', ['TASK_STATUS_OPTIONS', 'PRIO_OPTIONS', 'SOURCES'], /'学校下发',\s*'学院安排'|'紧急',\s*'常规'|'待办',\s*'进行中'/],
    // 设置页的「管理年级」原先就地抄了一份 GRADES（逐字相同，改一处忘一处）
    ['Settings.vue', ['GRADES'], /'2022级',\s*'2023级'/]
  ]

  for (const [file, consts, forbidden] of CASES) {
    it(`${file}：用 ${consts.join('/')}，不再就地写数组`, () => {
      const src = viewSource(file)
      for (const c of consts) expect(src, `${file} 没有引用 ${c}`).toContain(c)
      expect(src, `${file} 里还留着一份抄本：${forbidden}`).not.toMatch(forbidden)
    })
  }
})

describe('⑥ 备注/措施类字段的键：单数形式只出现在已确认的语义上', () => {
  // `note` 与 `notes` 在同一份记录里是**两个不同的字段**（说明 / 备注）才是合法的，
  // 项目里目前只有这几处。除此之外一律用复数：单数 note 曾经造成"抽屉写 note、
  // 页面读 notes"这种填了不显示的问题（org 与 graduate 两处就是这么错的，
  // 已改为 notes）。这份名单是一道棘轮：新出现单数键就会失败，逼着写的人
  // 先说明"这确实是另一个字段"，而不是顺手抄错。
  const ALLOWED_DRAWER = ['party.note'] // 党团发展：说明（与备注 notes 并存，档案页也读它）
  const ALLOWED_VIEWS = ['Dorm.vue:note', 'Party.vue:note'] // 宿舍安全/住宿信息说明、党团说明

  it('抽屉里只有 party.note 一处单数', () => {
    const found = []
    for (const [domain, cfg] of Object.entries(RECORD_EDITOR_FIELDS)) {
      for (const f of cfg.fields) {
        if (['note', 'measure', 'tag'].includes(f.key)) found.push(`${domain}.${f.key}`)
      }
    }
    expect(found.sort()).toEqual(ALLOWED_DRAWER)
  })

  it('栏目页里也只有这两处单数', () => {
    const files = readdirSync(new URL('../src/renderer/src/views/', import.meta.url)).filter(f => f.endsWith('.vue'))
    const found = new Set()
    for (const file of files) {
      const src = viewSource(file)
      for (const m of src.matchAll(/(?:^|[{,\s])(note|measure|tag)\s*:/gm)) found.add(`${file}:${m[1]}`)
    }
    expect([...found].sort()).toEqual(ALLOWED_VIEWS)
  })
})

describe('⑦ 模板里不再就地写一份下拉选项', () => {
  // 表单字段里的抄本有 ⑤ 看着，模板里的 v-for 数组是另一半 ——
  // Leave.vue 的批量弹窗里就藏着假期/交通工具/是否到家三份就地数组，
  // 与表单里的那份各改各的。
  // 白名单曾经是 ['Tasks.vue'] —— 那张星期表 ['一','二','三','四','五','六','日'] 是
  // 普通的工作日写法、不是业务枚举。2026-10 那次改动静把它挪进了
  // `utils/calendarGrid.js`（`WEEKDAY_LABELS`，与周视图的排布放在一起），
  // 页面里不再有字面量数组，所以这条豁免删掉 —— 留着一个不再需要的白名单，
  // 只会让下一个人以为这一页"允许就地写选项"。
  const ALLOWED = []

  it('没有 v-for 直接遍历字面量数组', () => {
    const files = readdirSync(new URL('../src/renderer/src/views/', import.meta.url)).filter(f => f.endsWith('.vue'))
    const bad = []
    for (const file of files) {
      if (ALLOWED.includes(file)) continue
      const src = viewSource(file)
      for (const m of src.matchAll(/v-for="\w+ in \[[^\]]{4,}\]"/g)) bad.push(`${file}: ${m[0]}`)
    }
    expect(bad, `这些下拉的选项就地写在模板里，应改为 import constants：\n${bad.join('\n')}`).toEqual([])
  })
})

describe('⑨ 模板里不再就地写一份 el-option 列表', () => {
  // ⑤ 是一张**手工维护的文件白名单**，所以它只看得见名单里那 16 个文件；
  // 筛选栏里的就地列表（既不是 formFields，也不走 v-for）它一处都看不见 ——
  // 实际漏掉的那些：Graduate 的就业状态只抄了 5 档（GRADUATE_STATUS 是 6 档，
  // 少了「未就业」）、Students 的学籍只抄了 4 档（ENROLL_STATUS 是 9 档）、
  // Focus 的级别把内部代号 `L1` 当标签显示（而 focusLevel.js 存在的理由
  // 恰恰是"别把 L1 给用户看"）、Warnhelp / Stay 把推导出来的状态字面量
  // 各写了两三遍。
  //
  // 判据不看文件名单，只看形状：**标签是中文、值也是中文**的字面量选项，
  // 就是一份"业务枚举的抄本"。两条豁免都不需要白名单：
  //   · `:value="常量"` —— 值来自某处定义，本来就该那样写；
  //   · `value="any"` —— 英文短码是**筛选伪值**（在 filteredStudents 里映射成谓词），
  //     不是枚举值，中文 label 只是给人看的。
  const CN = '[\\u4e00-\\u9fa5]'
  const re = new RegExp(
    `<el-option[^>]*(?:\\s)label="${CN}[^"]*"[^>]*(?:\\s)value="${CN}[^"]*"`
    + `|<el-option[^>]*(?:\\s)value="${CN}[^"]*"[^>]*(?:\\s)label="${CN}[^"]*"`,
    'g'
  )

  it('没有"中文 label + 中文 value"的字面量选项（属性两种顺序都查）', () => {
    const bad = []
    for (const [name, src] of vueFiles()) {
      for (const m of src.matchAll(re)) bad.push(`${name}: ${m[0].trim()}`)
    }
    expect(bad, `这些下拉的选项就地写死在模板里，应改为 import constants 后 v-for：\n${bad.join('\n')}`).toEqual([])
  })
})

describe('⑩ 预警等级的字面量：界面与 AI 取同一份', () => {
  it('WARN_LEVELS 就是这两个字面量，且 AI 的 levelName 返回它们', () => {
    // 这两处原先各写了一份「黄色预警/红色预警」：Warnhelp.vue 的筛选栏按自己那份筛、
    // 统计卡与卡片比较又各写一遍，utils/ai/policy.js 按自己那份回答 ——
    // 改了一处也不会报错，只是"筛选什么结果都没有"/"AI 的说法和界面对不上"。
    expect(WARN_LEVELS).toEqual([WARN_YELLOW, WARN_RED])
    expect(studyWarnLevelName('red')).toBe(WARN_RED)
    expect(studyWarnLevelName('yellow')).toBe(WARN_YELLOW)
    expect(studyWarnLevelName('purple')).toBe(null)
    // 传中文名（而不是等级码）时给 null，不硬猜 —— 免得"红色预警"被当成一种新等级
    expect(studyWarnLevelName(WARN_RED)).toBe(null)
  })
})

describe('⑧ 民族词表也只有一份（AI 的筛选词表不许再抄一个子集）', () => {
  // queryFilters.js 原先手写了 33 个民族当下拉的兜底词表，而字典是 56 个。
  // 漏掉的那 23 个（门巴族、珞巴族、基诺族……）的现象很隐蔽：档案里选得出来、
  // 按民族筛得出来，唯独对 AI 说「珞巴族的学生」它认不出 —— 而"库里还没有这个人"
  // 恰恰是最需要它去找人的时候。现在它引用 ETHNICITIES。
  const src = readFileSync(new URL('../src/renderer/src/utils/ai/queryFilters.js', import.meta.url), 'utf8')

  it('引用 constants/dict.js 的 ETHNICITIES', () => {
    expect(src).toContain('ETHNICITIES')
  })

  it('文件里不再有手写的民族数组', () => {
    expect(src, 'queryFilters.js 里又出现了一份手写民族列表').not.toMatch(/'[^']{1,8}族'\s*,\s*'[^']{1,8}族'/)
  })
})
