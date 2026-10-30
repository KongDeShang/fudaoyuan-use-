import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

/**
 * 顶部统计跟着筛选走（审查 C6）——接线部分。
 *
 * 四个页面（谈心谈话 / 学业预警 / 毕业生就业 / 重点学生）的共同毛病：
 * 筛选只作用在下面的列表上，顶上那几个数读的是**未经筛选**的全量 ——
 * 筛到一个班，列表只剩一个班，上面还写着全年级的总数。
 *
 * 行为那一半在 tests/talksStats.test.js 里（真跑 talkStats）；这里管的是
 * **这些页面的数字确实取自与列表同一个变量**，以及三件容易悄悄回退的事：
 *   ① 统计又改回读 store.xxx（本次修的就是这个）；
 *   ② 标记「已按筛选统计」的那枚 tag 被拿掉 —— 数字跟着筛选走之后，
 *      没有它就会出现"就业率 100%"这种分不清真假的情况；
 *   ③ tag 上列出的条件清不掉（清空按钮漏了某个筛选框）—— 用户看得见
 *      某个条件在生效，却关不掉它。
 *
 * .vue 在这个环境里挂不起来（environment: 'node'），所以这里读源码。
 */

const VIEW_DIR = new URL('../../src/renderer/src/views/', import.meta.url)
const viewSource = (file) => readFileSync(new URL(file, VIEW_DIR), 'utf8')

const TAG_PATH = '../../src/renderer/src/components/data-display/StatScopeTag.vue'

/** 每个页面：统计与列表共同的那个数据源，以及本轮之前的写法 */
const PAGES = {
  'Talks.vue': {
    scope: 'filteredTalks',
    strip: /const stat = computed\(\(\) => talkStats\(filteredTalks\.value\)\)/,
    list: /source: \(\) => filteredTalks\.value/,
    old: [
      /computed\(\(\) => store\.talks\.length\)/,
      /store\.talks\.filter\(t => t\.followUp/,
      /new Set\(store\.talks\.map/
    ]
  },
  'Warnhelp.vue': {
    scope: 'scopedRecords',
    strip: /const scopedRecords = computed\(/,
    // B-10：班级卡片换成平铺列表后，列表由 flatRecords 从 scopedRecords 派生。
    list: /const flatRecords = computed\(\(\) => \{\s*return \[\.\.\.scopedRecords\.value\]/,
    old: [/computed\(\(\) => store\.warnhelp\.filter/]
  },
  'Graduate.vue': {
    scope: 'filteredRecords',
    strip: /const stats = computed\(\(\) => employmentStats\(filteredRecords\.value\)\)/,
    list: /v-for="record in filteredRecords"/,
    old: [/employmentStats\(store\.graduate\)/]
  },
  'Focus.vue': {
    scope: 'filteredRecords',
    strip: /const filteredRecords = computed\(/,
    list: /:records="filteredRecords"/,
    old: [/computed\(\(\) => store\.focus\.filter/]
  }
}

// B-15：重点学生 / 毕业生就业已去掉「已按筛选统计」标签；统计同源的守护仍保留在 PAGES。
const TAGGED_PAGES = ['Talks.vue', 'Warnhelp.vue']

describe('C6 四个页面的顶部统计取自与列表同一份数据', () => {
  for (const [file, { strip, list }] of Object.entries(PAGES)) {
    it(`${file}：统计与列表同源`, () => {
      const src = viewSource(file)
      expect(src, `${file} 的统计没有从筛选后的那份取`).toMatch(strip)
      expect(src, `${file} 的列表与统计不是同一份数据`).toMatch(list)
    })
  }

  it('谈心谈话：五个数出自 talkStats(filteredTalks)（不是各写一遍 filter）', () => {
    const src = viewSource('Talks.vue')
    expect(src).toMatch(/import \{ talkStats, isFollowUpOverdue, followUpOverdueDays \} from '\.\.\/utils\/talksStats'/)
    // 统计条上五个数都读 stat.xxx —— 少一个就说明有人又手写了一遍
    for (const key of ['total', 'month', 'followUp', 'overdue', 'students']) {
      expect(src, `统计条上没有 stat.${key}`).toContain(`{{ stat.${key} }}`)
    }
  })

  it('谈心谈话：逾期判定收进 utils/talksStats（页面里不再留一份同名函数）', () => {
    const src = viewSource('Talks.vue')
    expect(src).not.toMatch(/function isFollowUpOverdue\s*\(/)
    expect(src).not.toMatch(/function followUpOverdueDays\s*\(/)
    // 但模板与 tlType 仍在用它们（从 utils 引入的那两个）
    expect(src).toMatch(/isFollowUpOverdue\(talk\)/)
    expect(src).toMatch(/followUpOverdueDays\(talk\)/)
  })

  it('谈心谈话：分析面板是**有意**读全量的（跨班对比），别与统计混成一个来源', () => {
    const src = viewSource('Talks.vue')
    expect(src).toMatch(/const panelStats = computed\(\(\) => talkStats\(store\.talks\)\)/)
    // 面板的 KPI 从 panelStats 取
    expect(src).toMatch(/value: panelStats\.value\.total/)
    expect(src).toMatch(/value: panelStats\.value\.students/)
  })

  it('学业预警：五个数全读 scopedRecords（少一个就是有人又读了全量）', () => {
    const src = viewSource('Warnhelp.vue')
    const hits = src.match(/\w+Count = computed\(\(\) => scopedRecords\.value\.filter/g) || []
    expect(hits).toHaveLength(5)
    // 等级筛选是"只看该等级的记录"，不再是"挑出有该等级的班级"
    expect(src).toMatch(/levelLabel\(w\) === filterLevel\.value/)
    expect(src).not.toMatch(/g\.records\.some\(r => levelLabel\(r\) === filterLevel\.value\)/)
  })

  it('重点学生：三个数全读 filteredRecords', () => {
    const src = viewSource('Focus.vue')
    const hits = src.match(/l\dCount = computed\(\(\) => filteredRecords\.value\.filter/g) || []
    expect(hits).toHaveLength(3)
  })

  it('四个页面都不再拿未经筛选的集合去算顶上的数', () => {
    for (const [file, { old }] of Object.entries(PAGES)) {
      const src = viewSource(file)
      for (const re of old) {
        expect(src, `${file} 又读全量了：${re}`).not.toMatch(re)
      }
    }
  })
})

describe('C6 「已按筛选统计」那枚标记（一份实现，保留页面共用）', () => {
  it('保留页面都引同一个 StatScopeTag，且没人另抄一份文案', () => {
    for (const file of TAGGED_PAGES) {
      const src = viewSource(file)
      expect(src, file).toMatch(/import StatScopeTag from '\.\.\/components\/data-display\/StatScopeTag\.vue'/)
      expect(src, `${file} 没把 tag 画上`).toMatch(/<StatScopeTag :filters="scopeFilters" @clear="clearFilters" \/>/)
      // 文案只有组件那一份：页面的**模板**里不该自己写一遍这句（注释里提到不算）
      const tpl = src.slice(0, src.indexOf('</template>'))
      expect(tpl, `${file} 的模板里自己抄了一份文案`).not.toContain('已按筛选统计')
    }
  })

  it('tag 只在真的筛了的时候出现，并把生效条件写进 title', () => {
    const tag = readFileSync(new URL(TAG_PATH, import.meta.url), 'utf8')
    expect(tag).toMatch(/v-if="active"/)
    expect(tag).toMatch(/defineEmits\(\['clear'\]\)/)
    expect(tag).toMatch(/@close="\$emit\('clear'\)"/)
    // 空值（''/空白）不算生效条件，否则没筛选时也常驻一枚黄标签
    expect(tag).toMatch(/props\.filters\.filter\(f => f && f\.value && String\(f\.value\)\.trim\(\)\)/)
    expect(tag).toMatch(/顶部数字只统计当前筛选出的记录/)
  })

  /** tag 上列出的筛选项（如 ui.filterClass）—— 清空时必须全都清掉 */
  function taggedRefs(src) {
    const block = src.match(/const scopeFilters = computed\(\(\) => \[([\s\S]*?)\]\)/)?.[1] || ''
    const refs = [...block.matchAll(/value:\s*(ui\.[A-Za-z_$][\w$]*|[A-Za-z_$][\w$]*)/g)].map(m => m[1])
    // 日期区间在 tag 上显示成拼好的字符串（dateRangeText），清空的是它背后那个 ref
    return refs.map(r => (r === 'dateRangeText' ? 'dateRange' : r))
  }

  function clearBody(src) {
    return src.match(/function clearFilters\s*\(\)\s*\{([\s\S]*?)\n\}/)?.[1] || ''
  }

  for (const file of TAGGED_PAGES) {
    const { scope } = PAGES[file]
    it(`${file}：tag 上列出的每个条件，✕ 都能清掉`, () => {
      const src = viewSource(file)
      const refs = taggedRefs(src)
      const body = clearBody(src)
      // 先保证解析真的抓到了东西（否则下面几条会变成永远为真的空断言）
      expect(refs.length, `${file} 的 scopeFilters 没解析出来`).toBeGreaterThanOrEqual(2)
      expect(refs.some(r => r.endsWith('filterClass')), `${file} 的 tag 上少了班级筛选`).toBe(true)
      for (const r of refs) {
        expect(body, `${file} 的 clearFilters 没清 ${r}`).toContain(r)
      }
      expect(body, `${file} 的 clearFilters 是空的`).toMatch(/= ''|= null/)
      // 顺带：统计那一份变量名在页面里是唯一的来源（不是名字对不上的另一份）
      expect(src).toContain(scope)
    })
  }

  it('没有别的页面在照抄这套（只有保留的两个页面画了 tag）', () => {
    const files = readdirSync(VIEW_DIR).filter(f => f.endsWith('.vue'))
    const withTag = files.filter(f => viewSource(f).includes('<StatScopeTag'))
    expect(withTag.sort()).toEqual([...TAGGED_PAGES].sort())
  })
})
