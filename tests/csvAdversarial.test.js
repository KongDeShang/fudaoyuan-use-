import { describe, it, expect } from 'vitest'
import { parseCsvTable, mapRows } from '../src/renderer/src/utils/importer.js'

/**
 * CSV 解析的**对抗性输入**（深度测试·第二层）。
 *
 * 这是所有导入数据的第一道门，输入完全来自用户文件 —— 而"用户文件"包括
 * 从 Word/网页/别的系统里复制粘贴出来的东西，里面什么引号都有。
 * 这一层的错法很隐蔽：解析不报错，只是**列错位**，于是张三的成绩记到李四头上。
 */

describe('CSV：引号规则要按 RFC 4180 来', () => {
  it('引号包住的字段：逗号、换行、双引号都还原得对', () => {
    const t = parseCsvTable('姓名,备注\n张伟,"含,逗号"\n丁一,"两\n行"\n李四,"他说""好"""')
    expect(t.rows[0]).toEqual(['张伟', '含,逗号'])
    expect(t.rows[1]).toEqual(['丁一', '两\n行'])
    expect(t.rows[2]).toEqual(['李四', '他说"好"'])
  })

  it('**未加引号**的字段里出现 " ：逗号仍然是分隔符', () => {
    // 中文备注里写英文引号极常见：他说"马上交",结果没交 ——
    // 旧实现遇到这个引号就翻成"引号内"，后面所有逗号都不再分隔，整行并成一列。
    const t = parseCsvTable('姓名,备注,性别\n张伟,他说"马上交",男')
    expect(t.headers).toEqual(['姓名', '备注', '性别'])
    expect(t.rows[0]).toEqual(['张伟', '他说"马上交"', '男'])
  })

  it('尺寸/分数里的英寸记号不许把后面的列吃掉', () => {
    const t = parseCsvTable('姓名,身高,备注\n张伟,5\'6",矮\n丁一,180,高')
    expect(t.rows[0]).toEqual(['张伟', '5\'6"', '矮'])
    expect(t.rows[1]).toEqual(['丁一', '180', '高'])
  })

  it('引号只出现在**字段开头**才算引号（前后的空格不算）', () => {
    const t = parseCsvTable('a,b\n"x,y",z')
    expect(t.rows[0]).toEqual(['x,y', 'z'])
  })
})

describe('CSV：结构异常不能丢行或串行', () => {
  it('参差行：列少了补空，列多了不丢（不静默丢整行）', () => {
    const t = parseCsvTable('姓名,学号\n张伟\n丁一,2021002,多余')
    expect(t.rows.length).toBe(2)
    const { rows } = mapRows(['name', 'studentNo'], t)
    expect(rows[0]).toEqual({ name: '张伟', studentNo: '' })
    expect(rows[1].name).toBe('丁一')
    expect(Object.keys(rows[1])).not.toContain('extra')
  })

  it('CRLF / BOM / 空行 / 全空格行：行号仍指向原文件', () => {
    const text = '\uFEFF姓名,学号\r\n张伟,2021001\r\n\r\n   \r\n丁一,2021002\r\n'
    const t = parseCsvTable(text)
    expect(t.headers[0]).toContain('姓名')       // BOM 不能粘在第一个表头上
    expect(t.rows.length).toBe(2)
    expect(t.lines).toEqual([2, 5])              // 中间的空行占了行号，不能顺移
  })

  it('只有表头 / 空文本 / 纯空白：给空表而不是抛', () => {
    for (const text of ['', '   ', '姓名,学号', '\n\n\n']) {
      const t = parseCsvTable(text)
      expect(t.rows).toEqual([])
    }
  })

  it('前后空格照旧要 trim（用户从表格里复制出来的值经常带空格）', () => {
    const t = parseCsvTable('姓名,学号\n  张伟 , 2021001 ')
    expect(t.rows[0]).toEqual(['张伟', '2021001'])
  })
})
