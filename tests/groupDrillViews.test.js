import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 分组页统一到 `useGroupDrill`（批次 3 · B 族）。
 *
 * 这一族页面（班会 / 往届毕业生 / 党团 / 财务 / 心理 / 荣誉 / 综测 / 组织）
 * 此前各自手写一份「遍历 → 累加成 map → Object.entries → sort」，于是同一套
 * 分组在九个文件里各有一个版本：分组键有的用记录自己的班名字段、有的用
 * `store.classOf()`，兜底组名有的写 `'未分班'` 有的写 `'未知班级'`，排序一律
 * `localeCompare` —— 「计算机10班」排在「计算机2班」前面，而「未分班」按拼音
 * 插在十个真班中间。
 *
 * 这里核的是**接线**（node 环境没有 DOM，`.vue` 只能读源码）：骨架确实来自
 * 那一份实现、页面自己不再重写分组、卡片上的数与点进去的列表出自同一个
 * `classGroups`（两处各算一份就会对不上）。分组的实际行为在
 * tests/useGroupDrill.test.js 里真跑。
 */

const read = (p) => readFileSync(new URL(`../src/renderer/src/${p}`, import.meta.url), 'utf8')

/**
 * 去掉注释再断言"旧写法没了"。
 *
 * 必须去注释：这些文件里正留着解释"为什么不再那么写"的注释，里面会引用旧写法，
 * 直接全文找会把说明文字当成代码命中（tests/b3ViewGaps.test.js 踩过）。
 */
function stripComments(src) {
  return src.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/[^'"\n]*$/gm, '')
}

/** 取出某个 useGroupDrill(...) 调用的参数段（从调用处到配平的右括号） */
function drillOptions(src, from = 0) {
  const start = src.indexOf('useGroupDrill(', from)
  if (start === -1) return ''
  let depth = 0
  for (let i = src.indexOf('(', start); i < src.length; i++) {
    if (src[i] === '(') depth++
    else if (src[i] === ')') {
      depth--
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  return src.slice(start)
}

const pages = {
  Meeting: read('views/Meeting.vue'),
  Alumni: read('views/Alumni.vue'),
  Party: read('views/Party.vue')
}

describe('B 族分组页 · 骨架来自 useGroupDrill 那一份', () => {
  for (const [name, src] of Object.entries(pages)) {
    it(`${name} 用 useGroupDrill 分组，不再手写遍历累加`, () => {
      expect(src).toMatch(/import \{ useGroupDrill \} from '\.\.\/utils\/useGroupDrill'/)
      expect(src).toContain('useGroupDrill(store, {')
      // 旧写法的签名是"一张普通对象当 map，累加完再 Object.entries 出来排序"。
      // 只认这两步：`const map = {}` 本身在别处是正当写法（Party 的 latestOf
      // 正是用它做"每人只留最新一条"），按它断言会把好代码判成回归。
      const code = stripComments(src)
      expect(code).not.toMatch(/Object\.entries\(map\)/)
      expect(code).not.toMatch(/map\[[a-z]+\] = \(map\[[a-z]+\] \|\| 0\) \+ 1/)
    })

    it(`${name} 的卡片数与钻取列表出自同一个 classGroups`, () => {
      const code = stripComments(src)
      // 卡片遍历的是分组结果（经 sortClasses 排过序的那份）；变量名各页不同
      // （Party 是 leagueClassGroups），所以只钉形状
      expect(code).toMatch(/const byName = new Map\([A-Za-z]+\.value\.map\(g => \[g\.className, g\]\)\)/)
      expect(code).toMatch(/sortClasses\(\[\.\.\.byName\.keys\(\)\]\)\.map\(n => byName\.get\(n\)\)/)
      // 点进去那条详情也从同一份里取，不是另 filter 一遍原始数据
      expect(code).toMatch(/\.value\.find\(x => x\.className ===/)
    })

    it(`${name} 的卡片数用的是 records.length（不再另存一个 count 字段）`, () => {
      // 卡片本身改由共享的 ClassCard 画（2026-10-07），数字从模板里的
      // `{{ g.records.length }}` 挪进了 cardProps —— 核的还是同一件事：
      // 那个数出自这一份分组结果，而不是分组时另存的一个 count 字段。
      const code = stripComments(src)
      expect(code).toContain('g.records.length')
      expect(code).not.toMatch(/\bg\.count\b/)
    })

    it(`${name} 的分组卡片走共享的 ClassGrid + ClassCard`, () => {
      const code = stripComments(src)
      expect(src).toContain("import ClassCard from '../components/class/ClassCard.vue'")
      expect(src).toContain("import ClassGrid from '../components/class/ClassGrid.vue'")
      expect(code).toMatch(/<ClassGrid[^>]*class="[a-z-]+-groups"/)
      expect(code).toMatch(/v-bind="cardProps\(g\)"/)
      // 页面本地那份复制出来的卡片样式（八页逐字相同的那份）要删干净。
      // 只认"行首的选择器"：注释里提到旧名字是在说明删了什么，不算死规则。
      expect(code).not.toMatch(/^\s*\.\w+-group-card[\w-]*\s*[,{]/m)
      expect(code).not.toMatch(/^\s*\.\w+-groups\s*[,{]/m)
    })
  }

  it('班级按班号自然序排（「计算机10班」不再排到「计算机2班」前面）', () => {
    for (const src of Object.values(pages)) {
      expect(src).toMatch(/import \{[^}]*sortClasses[^}]*\} from '\.\.\/utils\/classList'/)
    }
  })
})

describe('B 族分组页 · 每页真正独有的那点差异', () => {
  it('班会的分组键是记录自己的班级（它是一场开给某个班的活动，没有学生）', () => {
    const opts = drillOptions(pages.Meeting)
    expect(opts).toContain("collection: 'meeting'")
    expect(opts).toContain('source: () => scopedRecords.value')
    expect(opts).toMatch(/keyOf: \(r\) => r\.class \|\| UNKNOWN_CLASS/)
  })

  it('往届毕业生一条记录就是一名学生，分组键读记录自己的 class（不反查学生档案）', () => {
    const opts = drillOptions(pages.Alumni)
    expect(opts).toContain("collection: 'alumni'")
    expect(opts).toContain('source: () => filtered.value')
    expect(opts).toMatch(/nameOf: \(s\) => s\.name/)
    expect(opts).toMatch(/dateOf: \(s\) => s\.graduatedAt/)
    expect(opts).toMatch(/keyOf: \(s\) => s\.class \|\| UNKNOWN_CLASS/)
    // 届别是分组级信息：用 groupExtra 带上，卡片不必自己去扫一遍这些记录
    expect(opts).toMatch(/groupExtra: \(records\) => \(\{ batch: \(records\[0\] \|\| \{\}\)\.graduateBatch \|\| '' \}\)/)
  })

  it('党团的分组键用默认口径（按学生现在归哪个班），只有团员发展那一支走分组', () => {
    const opts = drillOptions(pages.Party)
    expect(opts).toContain("collection: 'party'")
    expect(opts).toContain('source: () => leagueScoped.value')
    // 不传 keyOf —— 传了就该是 store.classOf，重复写一遍反而是两个真相
    expect(opts).not.toContain('keyOf')
    expect(stripComments(pages.Party)).not.toContain("store.classOf(r.studentName) || '未分班'")
  })

  it('兜底组名「未分班」只由 classList/useGroupDrill 提供，页面不再各写一份', () => {
    // 班会的 keyOf 与往届毕业生的 keyOf 都引用常量；党团用默认 keyOf，一个字都不写
    expect(stripComments(pages.Party)).not.toContain('未分班')
    for (const name of ['Meeting', 'Alumni']) {
      expect(pages[name]).toMatch(/import \{[^}]*UNKNOWN_CLASS[^}]*\} from '\.\.\/utils\/classList'/)
    }
  })
})
