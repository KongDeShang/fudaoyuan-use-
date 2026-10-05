import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { modulePolicyRef } from '../src/renderer/src/utils/policyRefs'
import { POLICY_CATEGORIES } from '../src/renderer/src/utils/policy'
import { domainAt } from '../src/renderer/src/domains/registry'

/**
 * 模块页顶部的「政策依据」入口（批次七 · 7E）。
 *
 * 分三段钉：
 *   ① **判定层**：什么时候出现、出现时指向哪、份数怎么数（modulePolicyRef）。
 *      大半用例是**否定**用例 —— 这个入口最坏的坏法不是链错，是**指向一片空**。
 *      "点进去什么都没有"的入口，用户学到的不是"这一类暂时没文件"，是"这个按钮没用"，
 *      而顶栏恰恰是这个功能最容易被发现的地方。
 *   ② **声明层**：14 个模块各自声明了哪个分类。分类名写错的后果是"筛选出 0 条"，
 *      长得和"政策库是空的"一模一样 —— 静默，且指向错误结论。
 *   ③ **接线层**：顶栏真的渲染了这个入口、入口读的是判定层、政策库真的消费了分类参数。
 */

const ROOT = path.resolve(__dirname, '..')
const stripComments = (src) =>
  src.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
const read = (p) => stripComments(fs.readFileSync(path.join(ROOT, p), 'utf8'))

const rec = (category, extra = {}) => ({ id: category + Math.random(), title: 'x', category, ...extra })
const domain = (policyCategory) => ({ id: 'd', policyCategory })

describe('modulePolicyRef：什么时候出现这个入口', () => {
  it('这一类下真有文件才出现，份数一起给出来', () => {
    const ref = modulePolicyRef(domain('学生管理'), [
      rec('学生管理'), rec('学生管理'), rec('资助政策')
    ])
    expect(ref).not.toBe(null)
    expect(ref.category).toBe('学生管理')
    expect(ref.count).toBe(2)
    expect(ref.to).toEqual({ path: '/policy', query: { category: '学生管理' } })
  })

  describe('什么时候**不**出现（重点：宁可少一个入口，也不给一个通向空列表的入口）', () => {
    it('模块没声明分类 —— 谈心谈话、家长联系这类没有成文规定可依的，就是不出现', () => {
      expect(modulePolicyRef(domain(undefined), [rec('学生管理')])).toBe(null)
      expect(modulePolicyRef({ id: 'talks' }, [rec('学生管理')])).toBe(null)
    })

    it('声明了，但这一类下一份文件都没有', () => {
      // 库里有别的类的文件，唯独没有这个模块的 —— 这不是"库是空的"，
      // 是这个模块确实无据可依，那就什么都不出现
      expect(modulePolicyRef(domain('心理教育'), [rec('学生管理'), rec('资助政策')])).toBe(null)
    })

    it('库整个是空的（还没导过文件的新装机器）', () => {
      expect(modulePolicyRef(domain('学生管理'), [])).toBe(null)
    })

    it('分类字段是空白字符串 —— 和没声明等价，不能被当成"某一类"', () => {
      expect(modulePolicyRef(domain(''), [rec('')])).toBe(null)
      expect(modulePolicyRef(domain('   '), [rec('   ')])).toBe(null)
    })

    it('域还没认出来（首页、设置页这些不是业务模块的页面）', () => {
      // 顶栏在 /home 上也渲染这个组件：认不出域就是不出现，不是报错
      expect(modulePolicyRef(null, [rec('学生管理')])).toBe(null)
      expect(modulePolicyRef(undefined, [rec('学生管理')])).toBe(null)
    })

    it('政策数据还没到位（store.policy 是 undefined/null）', () => {
      expect(modulePolicyRef(domain('学生管理'), undefined)).toBe(null)
      expect(modulePolicyRef(domain('学生管理'), null)).toBe(null)
    })
  })

  it('份数的口径与列表页的筛选**必须是同一个** —— 数的是 matchCategory 认的那些', () => {
    // 「未标注」是自由分类：一条 category 为空的记录，在列表页选「学生管理」时
    // 是看不见的，那它就不能被算进"这一页有 2 份依据"里
    const ref = modulePolicyRef(domain('学生管理'), [rec('学生管理'), { id: 'u', title: '没分类' }])
    expect(ref.count).toBe(1)
  })

  it('数组里混进 null / undefined 不至于把整页的入口弄没', () => {
    const ref = modulePolicyRef(domain('学生管理'), [null, undefined, rec('学生管理')])
    expect(ref.count).toBe(1)
  })

  it('声明的分类带前后空格时按去空格后比（否则会筛出 0 条）', () => {
    const ref = modulePolicyRef(domain('  学生管理  '), [rec('学生管理')])
    expect(ref).not.toBe(null)
    expect(ref.to.query.category).toBe('学生管理')
  })

  it('指向用属性对象而不是拼好的字符串 —— 中文分类名不能被当成 URL 编码一遍', () => {
    const ref = modulePolicyRef(domain('学生管理'), [rec('学生管理')])
    expect(typeof ref.to).toBe('object')
    expect(ref.to.path).toBe('/policy')
    // 只带分类：到了政策库之后，筛选、归组、现行版主行都是那边自己的事
    expect(Object.keys(ref.to.query)).toEqual(['category'])
  })
})

describe('模块声明：每个 policyCategory 都必须落在一个真实存在的分类上', () => {
  const dir = path.join(ROOT, 'src/renderer/src/domains')
  const declared = fs.readdirSync(dir)
    .map((id) => ({ id, file: path.join(dir, id, 'domain.js') }))
    .filter((x) => fs.existsSync(x.file))
    .map(({ id, file }) => {
      const src = fs.readFileSync(file, 'utf8')
      const m = src.match(/policyCategory:\s*'([^']*)'/)
      return { id, category: m ? m[1] : null }
    })

  it('扫到的模块不止一两个（扫描本身没走空，否则下面两条是空转）', () => {
    expect(declared.length).toBeGreaterThan(20)
  })

  it('写上去的分类都是 POLICY_CATEGORIES 里的一个', () => {
    // 写错的后果不是报错，是"筛选出 0 条"—— 看着像库空了，而库其实是好的
    const bad = declared.filter(d => d.category && !POLICY_CATEGORIES.includes(d.category))
    expect(bad).toEqual([])
  })

  it('确实有模块声明了分类（全都不声明=这个功能根本没接上）', () => {
    const withCat = declared.filter(d => d.category)
    expect(withCat.length).toBeGreaterThanOrEqual(10)
  })

  it('同一个模块只声明一次（重复声明时后一个会静默覆盖前一个）', () => {
    for (const { id, file } of declared.map(x => ({ id: x.id, file: path.join(dir, x.id, 'domain.js') }))) {
      const src = fs.readFileSync(file, 'utf8')
      expect((src.match(/policyCategory:/g) || []).length, id).toBeLessThanOrEqual(1)
    }
  })

  describe('这些模块**不该**挂这个入口', () => {
    // 它们不是"漏了"，是确实没有成文规矩可依（或者页面上已经有更直接的入口）。
    // 钉在这里是为了挡住以后一句"顺手给所有模块都加上"——
    // 那会把入口变成 33 个里 19 个点进去是空的。
    const byId = new Map(declared.map(d => [d.id, d.category]))
    const SHOULD_NOT = [
      'talks', 'pcontact', 'alumni', 'students', 'learning',
      'comp', 'docs', 'material', 'focus', 'meeting', 'org',
      'home', 'settings', 'policy', 'models', 'logs', 'health', 'tasks', 'ai'
    ]
    for (const id of SHOULD_NOT) {
      it(`「${id}」不声明分类`, () => {
        expect(byId.get(id) || null).toBe(null)
      })
    }
  })
})

describe('domainAt：顶栏问"我现在在哪一页"', () => {
  it('认出 /<id> 这个口径（与 getMenus 给的菜单 path 同源）', async () => {
    await import('../src/renderer/src/domains/dorm/domain')
    expect(domainAt('/dorm')).not.toBe(null)
    expect(domainAt('/dorm').id).toBe('dorm')
  })

  it('认不出的路径给 null（路径不认识就是不出现，不是报错）', () => {
    expect(domainAt('/nowhere-at-all')).toBe(null)
  })

  it('子路径不算（模块页只有一层，多出来的段是别的页面）', () => {
    expect(domainAt('/dorm/detail')).toBe(null)
  })

  it('空值不炸', () => {
    expect(domainAt('')).toBe(null)
    expect(domainAt(null)).toBe(null)
    expect(domainAt(undefined)).toBe(null)
  })
})

describe('接线：这个入口真的挂在界面上，并且真的接上了政策库', () => {
  const HEADER = 'src/renderer/src/components/layout/AppHeader.vue'
  const LINK = 'src/renderer/src/components/policy/PolicyRefLink.vue'
  const VIEW = 'src/renderer/src/views/Policy.vue'
  const REGISTRY = 'src/renderer/src/domains/registry.js'

  it('顶栏渲染了这个入口', () => {
    const src = read(HEADER)
    expect(src).toMatch(/<PolicyRefLink\s*\/>/)
    expect(src).toMatch(/import PolicyRefLink from '\.\.\/policy\/PolicyRefLink\.vue'/)
  })

  it('入口自己认路，判据来自 policyRefs（不在组件里各算一遍）', () => {
    const src = read(LINK)
    expect(src).toMatch(/modulePolicyRef\(domainAt\(route\.path\), store\.policy\)/)
    expect(src).toMatch(/v-if="entry"/)
  })

  it('政策库消费 category 参数：写进筛选、并且用完就把参数清掉', () => {
    const src = read(VIEW)
    // 消费的是 ui.filterCategory —— 也就是列表真正筛的那一个
    expect(src).toMatch(/watch\(\(\) => route\.query\.category/)
    expect(src).toMatch(/ui\.filterCategory = String\(c\)/)
    expect(src).toMatch(/router\.replace\(\{ query: \{ \.\.\.route\.query, category: undefined \} \}\)/)
  })

  it('ui.filterCategory 确实是筛选用的那个字段（改了名而这里没跟上=点了没反应）', () => {
    const src = read(VIEW)
    expect(src).toMatch(/matchCategory\(r, ui\.filterCategory\)/)
  })

  it('registry 导出 domainAt 供顶栏用', () => {
    expect(read(REGISTRY)).toMatch(/export function domainAt/)
  })
})
