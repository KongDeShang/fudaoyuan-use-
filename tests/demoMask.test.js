import { describe, it, expect } from 'vitest'
import {
  DEMO_NOTE, DEMO_MASK, demoModeOn, maskNameForDemo, maskStudentNoForDemo, maskPhoneForDemo,
  maskIdCardForDemo, maskAddressForDemo, maskValueForDemo, maskDeepForDemo, withDemoNote,
  maskTextForDemo, maskStringsForDemo, demoNamesOf, maskTableForDemo
} from '../src/renderer/src/utils/demoMask.js'

/**
 * 演示模式脱敏（第 6 期）。
 *
 * 这一层是**一处漏掉就等于没做**的地方，所以用例分两半：
 * 一半钉每个打码函数的形状，一半钉「认字段名」这张判据表 ——
 * 后者才是真正决定「有没有漏」的那部分。
 */

describe('开关：只有显式 true 才算开', () => {
  it('undefined / false / 真值型别的写法都不算开', () => {
    expect(demoModeOn(undefined)).toBe(false)
    expect(demoModeOn({})).toBe(false)
    expect(demoModeOn({ demoMode: false })).toBe(false)
    expect(demoModeOn({ demoMode: 'true' })).toBe(false)   // 字符串不算
    expect(demoModeOn({ demoMode: 1 })).toBe(false)
  })
  it('显式 true 才算开', () => {
    expect(demoModeOn({ demoMode: true })).toBe(true)
  })
})

describe('四个打码函数', () => {
  it('姓名保留姓氏；单字姓名不动（打码后就认不出了，反而没法讲）', () => {
    expect(maskNameForDemo('张三')).toBe('张*')
    expect(maskNameForDemo('欧阳修')).toBe('欧**')
    expect(maskNameForDemo('王')).toBe('王')
    expect(maskNameForDemo('')).toBe('')
  })
  it('学号留头 2 尾 2', () => {
    expect(maskStudentNoForDemo('20230101')).toBe('20****01')
  })
  it('电话留头 3 尾 4，且先把非数字去掉', () => {
    expect(maskPhoneForDemo('13800000000')).toBe('138****0000')
    expect(maskPhoneForDemo('138-0000-0000')).toBe('138****0000')
  })
  it('身份证留头 4 尾 4', () => {
    expect(maskIdCardForDemo('130100200501011234')).toBe('1301**********1234')
  })
  it('地址只留前 6 个字', () => {
    expect(maskAddressForDemo('河北省石家庄市某街道1号')).toBe('河北省石家庄…')   // 前 6 个字 + 省略号
    expect(maskAddressForDemo('石家庄')).toBe('石家庄')
  })
  it('太短的值整串打码（不能因为短就漏出去）', () => {
    expect(maskStudentNoForDemo('123')).toBe('***')
    expect(maskIdCardForDemo('1234')).toBe('****')
  })
})

describe('认字段名：这才是「有没有漏」的决定处', () => {
  it('姓名 / 电话 / 身份证 / 学号 / 地址各自走对规则', () => {
    expect(maskValueForDemo('name', '张三')).toBe('张*')
    expect(maskValueForDemo('studentName', '张三')).toBe('张*')
    expect(maskValueForDemo('姓名', '张三')).toBe('张*')
    expect(maskValueForDemo('phone', '13800000000')).toBe('138****0000')
    expect(maskValueForDemo('联系电话', '13800000000')).toBe('138****0000')
    expect(maskValueForDemo('idCard', '130100200501011234')).toBe('1301**********1234')
    expect(maskValueForDemo('studentNo', '20230101')).toBe('20****01')
    expect(maskValueForDemo('homeAddr', '河北省石家庄市某街道1号')).toBe('河北省石家庄…')
  })
  it('内容类整段换成 [已脱敏]（没有「打码后还能用」的中间态）', () => {
    expect(maskValueForDemo('content', '今天和张三谈了学习')).toBe('[已脱敏]')
    expect(maskValueForDemo('备注', '这个学生家里比较困难')).toBe('[已脱敏]')
  })
  it('认不出来的原样保留（演示要能讲下去）', () => {
    expect(maskValueForDemo('score', 88)).toBe(88)
    // **className 不是人名**：第一版用「以 Name 结尾」当判据，把它打成了 计****（用例逮到的）
    expect(maskValueForDemo('className', '计算机1班')).toBe('计算机1班')
    expect(maskValueForDemo('examName', '期末考试')).toBe('期末考试')
    expect(maskValueForDemo('ruleName', '学业预警')).toBe('学业预警')
  })
  it('空值不制造噪声', () => {
    expect(maskValueForDemo('name', '')).toBe('')
    expect(maskValueForDemo('name', null)).toBe(null)
  })
})

describe('整棵递归：导出物怎么长的就打什么样', () => {
  const student = {
    name: '张伟', studentNo: '20230101', phone: '13800000000', idCard: '130100200501011234', class: '计算机1班'
  }
  it('对象与数组都过一遍', () => {
    const out = maskDeepForDemo({ student, family: { members: [{ name: '张父', phone: '13900000000' }] } })
    expect(out.student.name).toBe('张*')
    expect(out.student.class).toBe('计算机1班')
    expect(out.family.members[0].name).toBe('张*')
    expect(out.family.members[0].phone).toBe('139****0000')
  })
  it('**不改原对象**（打码是导出物的事，不能把界面上的数据改了）', () => {
    const before = JSON.stringify(student)
    maskDeepForDemo({ student })
    expect(JSON.stringify(student)).toBe(before)
  })
  it('{ label, value } 对子按 label 判（档案里字段的语义在 label 上）', () => {
    const basics = [{ label: '姓名', value: '张伟' }, { label: '学号', value: '20230101' }, { label: '班级', value: '计算机1班' }]
    const out = maskDeepForDemo({ basics })
    expect(out.basics[0].value).toBe('张*')
    expect(out.basics[1].value).toBe('20****01')
    expect(out.basics[2].value).toBe('计算机1班')
  })
})

describe('导出物上的说明', () => {
  it('末尾挂一句，且不重复挂', () => {
    const once = withDemoNote('正文')
    expect(once).toContain(DEMO_NOTE)
    expect(withDemoNote(once)).toBe(once)
  })
})

describe('按名单打自由文本（姓名被拼进句子里时唯一管用的办法）', () => {
  it('把出现过的姓名打掉', () => {
    expect(maskTextForDemo('张伟挂科 2 门', ['张伟'])).toBe('张*挂科 2 门')
  })
  it('**长的先换**：先「欧阳修文」再「欧阳修」，否则长的会被切成两半', () => {
    expect(maskTextForDemo('欧阳修文和欧阳修', ['欧阳修', '欧阳修文'])).toBe('欧***和欧**')
  })
  it('没出现的姓名不动；名单为空时原样返回', () => {
    expect(maskTextForDemo('李四挂科', ['张伟'])).toBe('李四挂科')
    expect(maskTextForDemo('张伟挂科', [])).toBe('张伟挂科')
  })
  it('单字姓名不参与（打掉就认不出了，且误伤太大）', () => {
    expect(maskTextForDemo('王老师来了', ['王'])).toBe('王老师来了')
  })
})

describe('递归打字符串（卡片这类结构用）', () => {
  it('数组与对象里的字符串都过一遍，数字与键名不动', () => {
    const cards = { kind: 'bars', points: [{ label: '张伟', value: 88 }], note: '张伟不及格' }
    const out = maskStringsForDemo(cards, ['张伟'])
    expect(out.points[0].label).toBe('张*')
    expect(out.points[0].value).toBe(88)
    expect(out.note).toBe('张*不及格')
    expect(out.kind).toBe('bars')
  })
  it('不改原对象（报告页不能把聊天里的数据改了）', () => {
    const cards = { points: [{ label: '张伟' }] }
    const before = JSON.stringify(cards)
    maskStringsForDemo(cards, ['张伟'])
    expect(JSON.stringify(cards)).toBe(before)
  })
})

describe('demoNamesOf：四处共用的那一份「该给谁打码」', () => {
  it('开关关着 → 空名单（等于不打码）', () => {
    expect(demoNamesOf({ settings: {}, students: [{ name: '张伟' }] })).toEqual([])
    expect(demoNamesOf({})).toEqual([])
    expect(demoNamesOf(null)).toEqual([])
  })
  it('开关开着 → 名册里的姓名，去掉空值', () => {
    expect(demoNamesOf({ settings: { demoMode: true }, students: [{ name: '张伟' }, { name: '' }, null] }))
      .toEqual(['张伟'])
  })
})

describe('DM-5：新增演示集合走同一份脱敏口径', () => {
  it('毕业就业 / 政策 / 会议记录按字段名打码', () => {
    const graduate = { id: 'g1', name: '张伟', studentNo: '20201234', contact: '13812340000', city: '石家庄' }
    const masked = maskDeepForDemo([graduate])
    expect(masked[0].name).toBe('张*')
    expect(masked[0].studentNo).toBe('20****34')
    expect(masked[0].contact).toBe('138****0000')
    expect(masked[0].city).toBe('石家庄')

    const policy = { id: 'p1', title: '国家奖学金办法', content: '第一条 申请条件……' }
    expect(maskDeepForDemo(policy).content).toBe(DEMO_MASK)

    const meeting = { id: 'm1', title: '推优会', summary: '讨论推优名单：张伟、李娜', attendees: '张伟、李娜' }
    const m = maskDeepForDemo(meeting)
    expect(m.summary).toBe(DEMO_MASK)
    // attendees 不是内容类字段名，按姓名打码。
    expect(m.attendees).toBe('张*、李*')
  })
})
describe('自由文本里的联系方式（G-7）', () => {
  it('手机号与身份证号在任意字符串里都会打码，姓名同时打码', () => {
    const text = '张三电话 13912345678，身份证 110101200001011234，挂科 2 门'
    const out = maskStringsForDemo(text, ['张三'])
    expect(out).toContain('张*')
    expect(out).not.toContain('13912345678')
    expect(out).toContain('139****5678')
    expect(out).not.toContain('110101200001011234')
    expect(out).toContain('挂科 2 门')
  })

  it('普通数字不被误伤（统计数字照常保留）', () => {
    const out = maskStringsForDemo('本周缺勤 12 人，平均分 78.5', ['张三'])
    expect(out).toBe('本周缺勤 12 人，平均分 78.5')
  })
})

describe('扁平表格导出（G-9：CSV / Excel / 打印模板共用）', () => {
  it('按表头字段名打码，认不出来的列原样保留', () => {
    const headers = ['学号', '姓名', '联系电话', '班级', '备注']
    const rows = [
      ['20230101', '张三', '13800000000', '计算机1班', '家庭困难'],
      ['20230102', '李四', '13911112222', '计算机2班', '']
    ]
    const out = maskTableForDemo(headers, rows)
    expect(out[0]).toEqual(['20****01', '张*', '138****0000', '计算机1班', DEMO_MASK])
    expect(out[1]).toEqual(['20****02', '李*', '139****2222', '计算机2班', ''])
  })

  it('不动入参，返回新数组', () => {
    const headers = ['姓名']
    const rows = [['张三']]
    const out = maskTableForDemo(headers, rows)
    expect(out).not.toBe(rows)
    expect(out[0]).not.toBe(rows[0])
    expect(rows[0][0]).toBe('张三')
  })
})
