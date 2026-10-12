import { describe, it, expect } from 'vitest'
import { matchColumn, parseCsvTable, mapRows, mapTable } from '../src/renderer/src/utils/importer.js'

/**
 * 字段映射的对抗性用例（深度测试·第二层）。
 *
 * 映射错与解析错的后果一样：**列错位**，而且全程静默。
 * 这里钉两类东西：
 *   ① 一批**真实表头**的映射结果（含括号、大小写、家长/学生同名干扰）；
 *   ② 两列映到同一字段时不许把前一列的值抹掉。
 */

describe('表头 → 字段：真实表头清单', () => {
  it('该认的认，不该认的不认', () => {
    const cases = [
      ['姓名', 'name'], ['学生姓名', 'name'], ['姓名（必填）', 'name'],
      ['家长姓名', 'parentName'],   // 短同义词不许抢走它（这里修过一个数据错位）
      ['学号', 'studentNo'], ['手机号', 'phone'], ['电话', 'phone'],
      ['家长电话', 'parentPhone'], ['QQ', 'qq'], ['身份证号', 'idCard'],
      ['班级', 'class'], ['家庭住址', 'homeAddr'], ['宿舍楼', 'dormBuilding'],
      ['备注', 'notes'],
      // 不该认的：认错了就是把无关的列塞进字段里
      ['课程名称', null], ['身高', null], ['爱好特长', null], ['', null], ['   ', null]
    ]
    for (const [header, expectField] of cases) {
      expect(matchColumn(header), header).toBe(expectField)
    }
  })
})

describe('多列映到同一字段：不许静默丢值', () => {
  it('后一列为空时，前面那列的值要留住（先到先得，空值不覆盖）', () => {
    const t = parseCsvTable('姓名,学生姓名,学号\n张伟,,2021001')
    const { fields } = mapTable({ name: ['姓名', '学生姓名'], studentNo: ['学号'] }, t)
    expect(fields[0]).toBe('name')
    expect(fields[1]).toBe('name')
    const { rows } = mapRows(fields, t)
    expect(rows[0].name, '后一列为空时把姓名抹掉了').toBe('张伟')
    expect(rows[0].studentNo).toBe('2021001')
  })

  it('两列都有值时，取**先出现**的那列（可预期，且与对话框里的顺序一致）', () => {
    const t = parseCsvTable('姓名,学生姓名\n张伟,李四')
    const { fields } = mapTable({ name: ['姓名', '学生姓名'] }, t)
    expect(mapRows(fields, t).rows[0].name).toBe('张伟')
  })

  it('一列都没有的行不进业务层（空行不是"多一条空记录"）', () => {
    const t = parseCsvTable('姓名,学号\n张伟,2021001\n,')
    const { fields } = mapTable({ name: ['姓名'], studentNo: ['学号'] }, t)
    const { rows } = mapRows(fields, t)
    expect(rows).toHaveLength(1)
  })
})
