import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

/**
 * 六个批量页面接的是同一份落地实现（审查 C5）。
 *
 * 行为那一半在 tests/batchEntry.test.js 里（真跑 applyBatchEntry）。这里管的是
 * **接线**：批量入口确实画在页面上、字段确实来自编辑弹窗那一份、提交确实走
 * 共用的那一步。这三件事各自都出过错：
 *
 *   · 页面有批量弹窗但没人接 `@submit` —— 点确定什么都不发生；
 *   · 字段另抄一份 —— 编辑弹窗加了字段、批量那份没有（这个项目的老毛病）；
 *   · 各自在视图里手写 for 循环 —— 那正是"四十条记录全挂在同一个人名下"
 *     这类错误有六个地方可以发生的原因。
 *
 * .vue 在这个测试环境里没有 DOM 可挂（environment: 'node'），所以这里读源码。
 */

const VIEW_DIR = new URL('../src/renderer/src/views/', import.meta.url)
const viewSource = (file) => readFileSync(new URL(file, VIEW_DIR), 'utf8')

/** 六个页面：collection → 页面文件（每个页面可能有多份批量字段，见 Comp） */
const PAGES = {
  'Talks.vue': ['talks'],
  'Pcontact.vue': ['pcontact'],
  'Honor.vue': ['honor'],
  'Org.vue': ['org'],
  'Party.vue': ['party'],
  'Comp.vue': ['comp_awards', 'comp_works']
}

describe('C5 六个页面都画了批量入口，且都接上了提交', () => {
  for (const [file, collections] of Object.entries(PAGES)) {
    it(`${file}：有 <BatchBar>，传了学生选项与字段，并接了 @submit`, () => {
      const src = viewSource(file)
      expect(src).toMatch(/import BatchBar from '\.\.\/components\/batch\/BatchBar\.vue'/)
      expect(src).toMatch(/<BatchBar\b/)
      expect(src).toMatch(/:student-options="batchStudents"/)
      expect(src).toMatch(/:fields="batch\w*Fields"/)
      // 每个集合各有一个提交处理函数
      for (const c of collections) {
        expect(src, `${file} 没有用集合 ${c}`).toContain(`collection: '${c}'`)
      }
    })
  }

  it('每个页面的提交都走同一个 applyBatchEntry（不许再手写循环）', () => {
    for (const file of Object.keys(PAGES)) {
      const src = viewSource(file)
      expect(src, file).toMatch(/import \{ applyBatchEntry, batchStudentOptions \} from '\.\.\/utils\/batchEntry'/)
      expect(src, `${file} 里还留着手写的批量循环`).not.toMatch(/for \(const name of names\)/)
    }
  })

  it('字段来自编辑弹窗那一份（去掉「学生」），不另抄一份', () => {
    // 这四个页面就是 C5 补的；字段声明的来源必须是页面自己的 formFields
    const derived = {
      'Honor.vue': /batchFields = formFields/,
      'Org.vue': /batchFields = formFields/,
      'Party.vue': /batchFields = formFields/,
      'Comp.vue': /batchAwardFields = awardFormFields[\s\S]*batchWorkFields = workFormFields/
    }
    for (const [file, re] of Object.entries(derived)) {
      const src = viewSource(file)
      expect(src, `${file} 的批量字段不是从编辑弹窗那份推出来的`).toMatch(re)
      // 一律要滤掉「学生」：姓名由多选框里的每个人给，不是公共字段
      expect(src, file).toContain("filter(f => f.key !== 'studentName')")
    }
  })

  it('分组维度在那个页面里是必填的（漏填会让整批落到「其他」里去）', () => {
    const required = {
      'Honor.vue': /f\.key === 'type'/,
      'Org.vue': /f\.key === 'position'/,
      'Comp.vue': /f\.key === 'compName'[\s\S]*f\.key === 'type'/,
      'Party.vue': /f\.key === 'kind' \|\| f\.key === 'stage'/
    }
    for (const [file, re] of Object.entries(required)) {
      const src = viewSource(file)
      expect(src, file).toMatch(re)
      expect(src, `${file} 没有把必填标记挂上去`).toMatch(/required: true/)
    }
  })
})

describe('C5 批量选择框的选项只有一份（utils/batchEntry 的 batchStudentOptions）', () => {
  it('没有页面再自己 map 一遍 store.students（字段名漂了批量框就选不动）', () => {
    const files = readdirSync(VIEW_DIR).filter(f => f.endsWith('.vue'))
    for (const file of files) {
      const src = viewSource(file)
      expect(src, `${file} 又抄了一份学生选项映射`).not.toMatch(/students\.map\(s => \(\{ id: s\.id, name: s\.name/)
    }
  })

  it('BatchBar 的下拉认函数型 options（与 EditorModal 同一份契约）', () => {
    const bar = readFileSync(new URL('../src/renderer/src/components/batch/BatchBar.vue', import.meta.url), 'utf8')
    expect(bar).toMatch(/typeof raw === 'function' \? \(raw\(form\.value\) \|\| \[\]\)/)
    // hidden 也要认，否则批量表单会比编辑弹窗多出几个格子
    expect(bar).toMatch(/visibleFields/)
    expect(bar).toMatch(/f\.hidden\(form\.value\)/)
  })

  it('BatchBar 与 RecordTable 共用同一套批量选择去重逻辑', () => {
    const bar = readFileSync(new URL('../src/renderer/src/components/batch/BatchBar.vue', import.meta.url), 'utf8')
    const table = readFileSync(new URL('../src/renderer/src/components/table/RecordTable.vue', import.meta.url), 'utf8')
    expect(bar).toMatch(/import \{ batchOptionIds, batchSelectedNames \} from '\.\.\/\.\.\/utils\/batchSelection'/)
    expect(bar).toContain('全选学生名单')
    expect(bar).toContain('清除选择')
    expect(bar).toContain('<template v-else><b>选择</b></template>')
    expect(table).toMatch(/import \{ uniqueBatchIds as uniqueIds \} from '\.\.\/\.\.\/utils\/batchSelection'/)
  })
})
