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
 * **这些页面的数字确实取自与列表同一个变量**，以及一件容易悄悄回退的事：
 * 统计又改回读 store.xxx（本次修的就是这个）。
 *
 * （D · 2026-11-02 用户口径）「已按筛选统计」标识已全部移除：
 * 统计与列表同源后，筛选清空由筛选控件自身承担，统计区不再挂筛选标识。
 * 本文件同时钉住「任何页面不得再出现该标识」。
 *
 * .vue 在这个环境里挂不起来（environment: 'node'），所以这里读源码。
 */

const VIEW_DIR = new URL('../../src/renderer/src/views/', import.meta.url)
const viewSource = (file) => readFileSync(new URL(file, VIEW_DIR), 'utf8')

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

describe('D 「已按筛选统计」标识已移除（2026-11-02 用户口径）', () => {
  it('任何页面都不再渲染 StatScopeTag，也不再出现这句文案', () => {
    const files = readdirSync(VIEW_DIR).filter((f) => f.endsWith('.vue'))
    for (const f of files) {
      const src = viewSource(f)
      expect(src, `${f} 又挂了 StatScopeTag`).not.toContain('<StatScopeTag')
      const tpl = src.slice(0, src.indexOf('</template>'))
      expect(tpl, `${f} 的模板里出现了「已按筛选统计」`).not.toContain('已按筛选统计')
    }
  })

  it('组件本体已删除（文案只有一处事实源，不留半死组件）', () => {
    const gone = () => readFileSync(new URL('../../src/renderer/src/components/data-display/StatScopeTag.vue', import.meta.url), 'utf8')
    expect(gone).toThrow()
  })

  it('科创竞赛：班委端（singleClass）不显示「缺材料筛选」按钮，筛选标识只留在辅导员端', () => {
    const src = viewSource('Comp.vue')
    // 两处按钮都带 v-if="!singleClass"
    const hits = src.match(/<el-button v-if="!singleClass" size="small" :type="onlyMissingMaterials[^>]*>[\s\S]*?缺材料筛选/g) || []
    expect(hits, '缺材料筛选按钮没有按 !singleClass 收口').toHaveLength(2)
  })
})
