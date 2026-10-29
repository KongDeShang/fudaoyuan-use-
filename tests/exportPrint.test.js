import { describe, it, expect } from 'vitest'
import { buildPrintHtml } from '../src/renderer/src/utils/exportSheets'

describe('buildPrintHtml（G-9 打印模板纯函数）', () => {
  it('把标题与各表段拼成自包含 HTML，且转义特殊字符', () => {
    const html = buildPrintHtml('学生档案', [
      { title: '名册', headers: ['姓名', '备注'], rows: [['张三', '<a>内容</a>']] }
    ])
    expect(html).toContain('<h1>学生档案</h1>')
    expect(html).toContain('名册')
    expect(html).toContain('<td style="border:1px solid #ddd;padding:5px 8px;">&lt;a&gt;内容&lt;/a&gt;</td>')
    expect(html).toContain('<meta charset="utf-8">')
  })

  it('表格段与纯 HTML 段都能渲染', () => {
    const html = buildPrintHtml('报告', [
      { title: '表格', headers: ['A'], rows: [['1']] },
      { title: '说明', html: '<p>一段话</p>' }
    ])
    expect(html).toContain('<table')
    expect(html).toContain('<p>一段话</p>')
  })
})
