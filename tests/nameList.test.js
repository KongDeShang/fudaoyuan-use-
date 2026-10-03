import { describe, it, expect } from 'vitest'
import { splitNames, joinNames } from '../src/renderer/src/utils/nameList.js'

/**
 * 姓名列表字符串的分隔符契约。
 *
 * 宿舍成员字段在三个地方被读写：Dorm 页展示、EditorModal 的学生多选、
 * 删学生后的成员清理。以前三处各写各的正则，改名级联只 split('、')，
 * 逗号分隔的老数据切不开 —— 表现是"改了一半"。这里把语法钉死。
 */
describe('splitNames', () => {
  it('顿号、半角逗号、全角逗号都认', () => {
    expect(splitNames('张三、李四、王五')).toEqual(['张三', '李四', '王五'])
    expect(splitNames('张三,李四,王五')).toEqual(['张三', '李四', '王五'])
    expect(splitNames('张三，李四，王五')).toEqual(['张三', '李四', '王五'])
  })

  it('混用分隔符也切得开（老数据是逗号，新数据是顿号）', () => {
    expect(splitNames('李四, 张三，王五')).toEqual(['李四', '张三', '王五'])
  })

  it('空格、换行、制表符都算分隔符', () => {
    expect(splitNames('张三 李四\n王五\t赵六')).toEqual(['张三', '李四', '王五', '赵六'])
  })

  it('空项被丢掉，不留空名字', () => {
    expect(splitNames('张三、、李四')).toEqual(['张三', '李四'])
    expect(splitNames('  张三  ')).toEqual(['张三'])
  })

  it('空值返回空数组，而不是只含一个空串的数组', () => {
    expect(splitNames('')).toEqual([])
    expect(splitNames(null)).toEqual([])
    expect(splitNames(undefined)).toEqual([])
  })

  it('单字姓名（姓与名同字）不被拆开', () => {
    expect(splitNames('丁一、李四')).toEqual(['丁一', '李四'])
  })
})

describe('joinNames', () => {
  it('统一用顿号拼，读回来还是同一个数组', () => {
    expect(joinNames(['张三', '李四'])).toBe('张三、李四')
    expect(splitNames(joinNames(['张三', '李四']))).toEqual(['张三', '李四'])
  })

  it('空数组与空值拼成空串', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(null)).toBe('')
  })
})
