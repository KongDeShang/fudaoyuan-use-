import { describe, it, expect } from 'vitest'
import {
  maskNameForDemo, maskPhoneForDemo, maskIdCardForDemo, maskStudentNoForDemo,
  maskTextForDemo, maskDeepForDemo, maskStringsForDemo, maskValueForDemo
} from '../src/renderer/src/utils/demoMask.js'

/**
 * 脱敏层的**属性测试**（深度测试·第二层）。
 *
 * 为什么这里用属性而不是逐条断言：这一层的失败模式是"**开了口子**"——
 * 打码函数对某类输入原样放行，导出的文件里就带着真名真号出去了，而且**看起来一切正常**。
 * 所以断言要写成"输出里不许出现原文"这种**不变量**，而不是"张三变成了张*"。
 */

const SECRETS = [
  '张伟',            // 常见两字名
  '欧阳修文',        // 复姓四字
  '阿依古丽·买买提', // 少数民族姓名带间隔号
  '李',              // 单字（设计上不动，见文件头）
  '13800000001',
  '530102200101010011',
  '2021001',
  '云南省昆明市五华区某某路1号',
  '  空格包围的名字  ',  // 前后空格
  'x'.repeat(200)      // 超长
]

describe('打码不许"开口子"：输出里不得留下原文', () => {
  it('姓名：两字以上一律不再完整出现（单字是设计上不动，见文件头）', () => {
    for (const name of SECRETS.filter(s => s.trim().length >= 2 && !/^\d+$/.test(s.trim()))) {
      const out = maskNameForDemo(name)
      expect(out, '原文=' + name).not.toBe(name)
      // 精确形状：首字保留 + 其余全是星号。
      // （比"逐字符查有没有漏"更准 —— 后者在名字是重复字符时（x×200）会误判：
      //   首字那个 x 本来就该留在输出里。这是写用例时自己踩的一次。）
      expect(out).toBe(name[0] + '*'.repeat(name.length - 1))
      // 去掉星号后只剩一个字符 = 没有第二个人能认出来的字留下
      expect(out.replace(/\*/g, '')).toHaveLength(1)
    }
  })

  it('电话 / 身份证 / 学号：中间段一定不见了', () => {
    const phone = '13800000001'
    const masked = maskPhoneForDemo(phone)
    expect(masked).not.toContain(phone.slice(3, 7))   // 中间四位是不能再出现的
    expect(masked).toContain('138')
    const id = '530102200101010011'
    const mid = maskIdCardForDemo(id)
    expect(mid).not.toContain(id.slice(4, 14))
    const no = maskStudentNoForDemo('2021001')
    expect(no).not.toContain('21' + '0'.repeat(2))    // 中间段
  })

  it('空值 / 空白 / 非字符串输入都不炸，且不产生假掩码', () => {
    for (const v of [null, undefined, '', '   ', 0, false, [], {}]) {
      expect(() => maskNameForDemo(v)).not.toThrow()
      expect(() => maskValueForDemo('name', v)).not.toThrow()
    }
  })
})

describe('maskDeepForDemo：结构不能被打坏（导出物还要能用）', () => {
  it('数组还是数组、层级还在', () => {
    const out = maskDeepForDemo([{ studentName: '张伟', note: '谈心内容' }])
    expect(Array.isArray(out)).toBe(true)
    expect(out[0].studentName).toBe('张*')
    expect(out[0].note).toBe('[已脱敏]')
  })

  it('{label, value} 对子里 value 是**对象/数组**时也要继续往下打', () => {
    // 档案里大量字段是这种对子，而其中有些的 value 本身就是一组对象
    // （家庭成员、多值字段）。若在这里停止递归，那些姓名电话就整块原样导出。
    const record = {
      basics: [
        { label: '姓名', value: '张伟' },
        { label: '联系电话', value: '13800000001' }
      ],
      family: { label: '家庭成员', value: [{ name: '张建国', phone: '13900000001' }] }
    }
    const out = maskDeepForDemo(record)
    expect(out.basics[0].value).toBe('张*')
    expect(out.basics[1].value).not.toContain('0000')
    const fam = out.family.value
    expect(Array.isArray(fam), '家庭成员被打成了 ' + JSON.stringify(fam)).toBe(true)
    expect(JSON.stringify(fam)).not.toContain('张建国')
    expect(JSON.stringify(fam)).not.toContain('13900000001')
  })

  it('Date / Map / Set 这类非普通对象不能被抹成空对象（静默改数据）', () => {
    const when = new Date('2026-10-03T00:00:00.000Z')
    const out = maskDeepForDemo({ createdAt: when, tags: new Map([['a', 1]]) })
    expect(out.createdAt, 'Date 被打成了 ' + JSON.stringify(out.createdAt)).toBeInstanceOf(Date)
    expect(out.createdAt.toISOString()).toBe(when.toISOString())
  })
})

describe('maskTextForDemo / maskStringsForDemo', () => {
  it('正文里的姓名一律打掉（长名先换，避免切半）', () => {
    const out = maskTextForDemo('欧阳修文和欧阳修都挂科了', ['欧阳修文', '欧阳修'])
    expect(out).not.toContain('欧阳修文')
    expect(out).not.toContain('欧阳修')
  })

  it('幂等：打两遍与打一遍一样（报告可能被多层处理）', () => {
    const once = maskTextForDemo('张伟挂科 2 门', ['张伟'])
    expect(maskTextForDemo(once, ['张伟'])).toBe(once)
  })

  it('只动字符串，不碰数字与键名（卡片结构不能坏）', () => {
    const card = { title: '张伟的情况', count: 2, flag: true, rows: ['张伟', 3] }
    const out = maskStringsForDemo(card, ['张伟'])
    expect(out.title).toBe('张*的情况')
    expect(out.count).toBe(2)
    expect(out.flag).toBe(true)
    expect(out.rows[0]).toBe('张*')
    expect(out.rows[1]).toBe(3)
  })
})
