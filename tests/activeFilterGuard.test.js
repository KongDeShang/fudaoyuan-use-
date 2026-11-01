import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

/**
 * B8 · 「隐形筛选」护栏
 *
 * 这四页都是「分组卡片 → 钻进去看明细」的结构，筛选控件只画在分组那一层。
 * 缺陷是：钻进去之后控件没了，**筛选还在生效** —— 明细比预期少，
 * 页面上却没有任何东西提示"你还在被一个看不见的条件过滤着"。
 *
 * 这里没法挂载组件（仓库只有 node 测试环境，没有 jsdom / @vue/test-utils），
 * 所以护栏是源码级的：对每一处「分组页的筛选」，断言它在钻取视图里
 * **同时**满足两件事 ——
 *   ① 引用了 ActiveFilterTag（看得见）
 *   ② @clear 把那个状态清成空串（点得掉）
 * 缺任何一半，这条用例就红。
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

/** 页头/返回条里承载「仍在生效的筛选」的那个标记 */
const TAG = 'ActiveFilterTag'

function drillBars(src) {
  // 钻取视图的返回条：.sub-back 里的整段模板（Q-3 起班委端带 v-if，正则要兼容）
  return [...src.matchAll(/<div[^>]*class="sub-back">([\s\S]*?)<\/div>/g)].map(m => m[1])
}

describe('B8 · 钻取后仍在生效的筛选必须看得见、点得掉', () => {
  const cases = [
    { name: '心理摸排', file: 'src/renderer/src/views/Psych.vue', filter: 'ui.filterClass', bars: 2 },
    { name: '评优榜样', file: 'src/renderer/src/views/Honor.vue', filter: 'ui.filterTerm', bars: 1 },
    { name: '科创竞赛 · 获奖', file: 'src/renderer/src/views/Comp.vue', filter: 'filterTerm', bars: 1 },
    { name: '科创竞赛 · 成果', file: 'src/renderer/src/views/Comp.vue', filter: 'worksFilterTerm', bars: 1 },
    { name: '班团组织', file: 'src/renderer/src/views/Org.vue', filter: 'ui.filterClass', bars: 1 }
  ]

  for (const c of cases) {
    it(`${c.name}：返回条上带着 ${c.filter} 的可关闭标记`, () => {
      const src = read(c.file)
      const bars = drillBars(src)
      // 每一段返回条都该带标记（有的页面有好几层钻取，漏一层就有一条明细说不清）
      const hit = bars.filter(b => b.includes(`:value="${c.filter}`) || b.includes(':' + 'value="') && b.includes(c.filter))
      expect(hit.length).toBeGreaterThanOrEqual(1)
      for (const b of bars) {
        if (b.includes(c.filter)) {
          expect(b).toContain(`<${TAG}`)
          expect(b).toContain('@clear=')
        }
      }
    })

    it(`${c.name}：标记上的 ✕ 清的是 ${c.filter} 本身`, () => {
      const src = read(c.file)
      // @clear="ui.filterClass = ''" —— 必须是同一个状态，清错变量等于标记是假的
      const re = new RegExp(`<${TAG}[^>]*${c.filter}[^>]*@clear="\\s*${c.filter}\\s*=\\s*''\\s*"|<${TAG}[^>]*@clear="\\s*${c.filter}\\s*=\\s*''\\s*"[^>]*${c.filter}`)
      expect(re.test(src)).toBe(true)
    })

    it(`${c.name}：这个筛选确实还在钻进来的那份数据上生效（不是无害标记）`, () => {
      const src = read(c.file)
      // 该页所有「先收窄再分组」的计算属性（scopedXxx / scopedRecords），
      // 钻取列表用的就是其中一个。Comp 有两套（获奖 / 成果），取全部来匹配。
      const scoped = [...src.matchAll(/const scoped\w+ = computed\(\(\) => \{[\s\S]*?\n\}\)/g)].map(m => m[0])
      expect(scoped.length).toBeGreaterThan(0)
      // 变量名可能带 ui. 前缀也可能不带
      const bare = c.filter.replace(/^ui\./, '')
      expect(scoped.some(s => s.includes(bare) || s.includes(c.filter))).toBe(true)
    })
  }

  it('心理摸排：班级筛选在两种视图下都画得出下拉（原先只在按班级视图里画，切过去就隐形）', () => {
    const src = read('src/renderer/src/views/Psych.vue')
    const sel = src.match(/<el-select v-if="([^"]*)" v-model="ui\.filterClass"/)
    expect(sel).not.toBe(null)
    // v-if 里不许再出现 viewMode 限定 —— 两种视图都该看得见这个下拉
    expect(sel[1]).not.toContain('viewMode')
    expect(sel[1]).toContain('!ui.level1')
  })

  it('班团组织：班级筛选只在「按职务」视图里生效（在按班级视图里它是分组维度本身）', () => {
    const src = read('src/renderer/src/views/Org.vue')
    const scoped = src.match(/const scopedRecords = computed\(\(\) => \{[\s\S]*?\n\}\)/)
    expect(scoped).not.toBe(null)
    // 判据里必须带上视图判断，不能只看"值非空"
    expect(scoped[0]).toMatch(/ui\.filterClass\s*&&\s*effectiveViewMode\.value === 'position'/)
  })

  it('标记组件本身：值为空就不画（免得每个页面都挂一个空壳）', () => {
    const src = read('src/renderer/src/components/data-display/ActiveFilterTag.vue')
    expect(src).toMatch(/<el-tag[^>]*v-if="value"/)
    expect(src).toContain("defineEmits(['clear'])")
  })

  it('四个页面都真的引进了这个组件（模板里用了但没 import 会直接白屏）', () => {
    for (const f of ['Psych', 'Honor', 'Comp', 'Org']) {
      const src = read(`src/renderer/src/views/${f}.vue`)
      expect(src).toMatch(new RegExp(`import ${TAG} from '\\.\\./components/data-display/${TAG}\\.vue'`))
    }
  })
})
