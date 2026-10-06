import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { reactive } from 'vue'
import { resetFormTo } from '../src/renderer/src/utils/formReset'

/**
 * 两个弹窗级的缺陷，都是「新增」这条路上翻出来的（批次七 · 7E 探针顺手抓到的）：
 *
 *   ① 保存之后再点「新增」，弹窗把**上一条记录原样带出来**。只改标题就保存，
 *      单位、文号、日期、摘要会一起复制过去，而界面上没有任何提示。
 *      —— 24 个列表页共用 EditorModal，所以每一页都中。
 *   ② 「政策库 → 手动新增」一打开就弹崩溃提示。options 传的是 computed 本身，
 *      v-for 去枚举它的内部字段（Vue 3.5 的 ref 上有 dep/subs），
 *      Element Plus 拒绝把循环结构序列化成 key。
 *
 * 两个都属于最难发现的那一类：不报错、不提示、结果还看着挺像回事。
 */

const ROOT = path.resolve(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

describe('resetFormTo：整份盖过去，而不是"只写有的那几个键"', () => {
  it('清得掉 target 有、source 没有的键（才是真的"新增"）', () => {
    // 这就是 ① 的形状：弹窗副本里还留着上一条，外部表单一句话没说
    const target = reactive({ title: '学生宿舍管理规定', status: '已废止', studentId: 's-1' })
    resetFormTo(target, { title: '', status: '现行' })

    expect(target.title).toBe('')
    expect(target.status).toBe('现行')   // ← 上一条选的「已废止」不该跟过来
    expect('studentId' in target).toBe(false)
  })

  it('键是删掉，不是写成空串', () => {
    const target = reactive({ a: 1, b: 2 })
    resetFormTo(target, { a: 1 })
    // 空串会让 el-select 显示成"选了一个空选项"，删除才是真的没填过
    expect(Object.keys(target)).toEqual(['a'])
  })

  it('外部表单里没有的东西，一个字也不留', () => {
    const target = reactive({})
    expect(Object.keys(resetFormTo(target, {})).length).toBe(0)
  })

  it('source 是 null / undefined 时不炸，也只是清空', () => {
    const a = reactive({ x: 1 })
    const b = reactive({ x: 1 })
    expect(() => resetFormTo(a, null)).not.toThrow()
    expect(() => resetFormTo(b, undefined)).not.toThrow()
    expect(Object.keys(a)).toEqual([])
    expect(Object.keys(b)).toEqual([])
  })

  it('target 没给（组件还没挂上）不炸', () => {
    expect(resetFormTo(null, { x: 1 })).toBe(null)
    expect(resetFormTo(undefined, { x: 1 })).toBe(undefined)
  })

  it('写进去的是值，不是 source 这个对象 —— 两次重置互不牵连', () => {
    const source = reactive({ status: '现行' })
    const one = reactive({})
    const two = reactive({})
    resetFormTo(one, source)
    resetFormTo(two, source)
    one.status = '已废止'
    expect(two.status).toBe('现行')
    expect(source.status).toBe('现行')
  })

  it('返回的就是 target 本体（不然"清完再赋值"会在调用处悄悄断掉）', () => {
    const target = reactive({ a: 1 })
    expect(resetFormTo(target, { b: 2 })).toBe(target)
  })

  it('响应式对象上先删后写不炸，值也真的换掉了', () => {
    const target = reactive({ deep: { k: 1 }, n: 0 })
    resetFormTo(target, { n: 2 })
    expect(target.n).toBe(2)
    expect('deep' in target).toBe(false)
  })
})

describe('接线：弹窗打开时必须自己跟外部表单对齐，不能只靠 watch', () => {
  const MODAL = 'src/renderer/src/components/modal/EditorModal.vue'

  it('open() 里不带 data 的分支用的是 resetFormTo', () => {
    const src = read(MODAL)
    const openFn = src.match(/function open\(data\)\s*\{[\s\S]*?\n\}/)
    expect(openFn, 'EditorModal 里找不到 open(data)').not.toBe(null)
    expect(openFn[0]).toMatch(/resetFormTo\(formData, props\.modelValue\)/)
  })

  it('那句 watch 还在（编辑回填走的就是它，别顺手删了）', () => {
    // open() 里主动对齐并不取代 watch：编辑态 openEdit 改的是外部表单，
    // 靠的还是这条同步
    expect(read(MODAL)).toMatch(/watch\(\(\) => props\.modelValue, \(val\) => \{\s*Object\.assign\(formData, val \|\| \{\}\)/)
  })

  it('草稿没弄丢：draftKey 那条分支还在 open() 里', () => {
    const src = read(MODAL)
    const openFn = src.match(/function open\(data\)\s*\{[\s\S]*?\n\}/)[0]
    expect(openFn).toMatch(/if \(props\.draftKey\) applyDraft\(\)/)
  })

  it('resetFormTo 自成一格、能单独测（不是写在 .vue 里的内联循环）', () => {
    expect(read('src/renderer/src/utils/formReset.js')).toMatch(/export function resetFormTo/)
  })
})

describe('下拉选项：一律传数组或函数，不能把 ref/computed 本身递进去', () => {
  /**
   * resolveOptions 只看两种：函数就调、其余当数组用。所以递个 ComputedRef
   * 进去，v-for 会去枚举它的内部字段（dep / subs / flags…），
   * Element Plus 拿去做 key 时抛「Converting circular structure to JSON」——
   * 而且是在打开弹窗那一刻抛，现场离真正的错处很远。
   *
   * `options: someComputed.value` 是对的（那是个数组），裸着写才是坏的，
   * 所以这里只抓**后面不跟着 `.` 的裸标识符**。
   */
  const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p, out)
      else if (e.name.endsWith('.vue')) out.push(p)
    }
    return out
  }
  const FILES = walk(path.join(ROOT, 'src/renderer/src'))
  const BARE = /options:\s*([A-Za-z_$][\w$]*)\s*[,}\n]/g

  const bareIds = (text) => {
    const out = []
    BARE.lastIndex = 0
    let m
    while ((m = BARE.exec(text)) !== null) out.push(m[1])
    return out
  }

  const sites = []
  for (const file of FILES) {
    const src = file.replace(/\\/g, '/').replace(ROOT.replace(/\\/g, '/') + '/', '')
    const text = read(src)
    for (const id of bareIds(text)) sites.push({ src, text, id })
  }

  it('扫描本身没走空（否则下面那条是空转）', () => {
    expect(FILES.length).toBeGreaterThan(30)
    expect(sites.length).toBeGreaterThan(30)
  })

  const isBad = ({ text, id }) => new RegExp(`const +${id} *= *(computed|ref)\\(`).test(text)

  it('这一条真的有牙 —— 拿修好之前的那一行试，得抓得住', () => {
    const head = 'const knownTags = computed(() => [])\n'
    const broken = head + "{ key: 'tags', label: '标签', type: 'tags', options: knownTags },"
    expect(bareIds(broken)).toEqual(['knownTags'])
    expect(isBad({ text: broken, id: 'knownTags' })).toBe(true)

    // 正确的两种写法都不该被误伤：`.value`（裸标识符后面跟着点，不算一处）
    // 和函数形式（options 后面是个箭头，压根没被当成标识符）
    const ok1 = head + "{ key: 'tags', options: knownTags.value },"
    const ok2 = head + "{ key: 'tags', options: () => knownTags.value },"
    expect(bareIds(ok1)).toEqual([])
    expect(bareIds(ok2)).toEqual([])
  })

  it('没有一个裸标识符是同一文件里的 computed / ref', () => {
    const bad = sites.filter(isBad)
    expect(bad.map(b => `${b.src}: options: ${b.id}`)).toEqual([])
  })

  it('政策库的「标签」是函数形式（这个字段就是踩过的那一处）', () => {
    const src = read('src/renderer/src/views/Policy.vue')
    expect(src).toMatch(/key: 'tags'[\s\S]{0,200}options: \(\) => knownTags\.value/)
  })
})

/**
 * 弹窗的第三条老账：**改了一半点取消，内容无声消失**。
 * 另有两条同源的交互缺口一起收在这里（没有 DOM，只能用源码守卫钉住形状）：
 *   · 防连点：保存按钮能连点两次 → 同一条记录存两遍
 *   · loading：saving 只在 emit 前后一瞬为 true，界面根本来不及画出"正在保存"
 */
describe('EditorModal：关闭前拦截 / 防连点 / loading 交给页面', () => {
  const MODALSRC = read('src/renderer/src/components/modal/EditorModal.vue')

  it('对话框挂了 before-close（× 和 ESC 走它），取消按钮走同一道关', () => {
    expect(MODALSRC).toMatch(/:before-close="handleBeforeClose"/)
    // 「取消」原先是 @click="visible = false" —— 直接赋值绕开 before-close 这道关，
    // 于是改了内容照样静默丢弃
    expect(MODALSRC).not.toMatch(/@click="visible = false"/)
    expect(MODALSRC).toMatch(/@click="close"/)
  })

  it('基准取在 open() 里，且在草稿套用之后（草稿不算"用户改的"）', () => {
    const openFn = MODALSRC.match(/function open\(data\)\s*\{[\s\S]*?\n\}/)
    expect(openFn).not.toBe(null)
    const at = openFn[0].indexOf('baseline = formSignature()')
    expect(at, 'open() 里没取基准').toBeGreaterThan(-1)
    expect(at, '基准取得比草稿还早，一打开就会被当成"改过"').toBeGreaterThan(openFn[0].indexOf('applyDraft()'))
  })

  it('防连点：saving 的置位在校验之前（否则双击能挤进两次 emit）', () => {
    const fn = MODALSRC.match(/async function onSubmit\(\)\s*\{[\s\S]*?\n\}/)
    expect(fn).not.toBe(null)
    const guard = fn[0].indexOf('if (saving.value) return')
    const set = fn[0].indexOf('saving.value = true')
    const validate = fn[0].indexOf('await formRef.value.validate()')
    expect(guard).toBeGreaterThan(-1)
    expect(set).toBeLessThan(validate)
  })

  it('footer 插槽把 saving 递给页面（Talks 自带的保存按钮要用它做 loading）', () => {
    expect(MODALSRC).toMatch(/:saving="saving"/)
  })
})
