import { describe, it, expect } from 'vitest'
import {
  MASK, maskName, maskStudentNo, maskPhone, maskIdCard, maskText,
  classifyField, desensitizeValue, desensitizeLog, desensitizeLogs
} from '../src/main/desensitize.js'

/**
 * 导出诊断包前的脱敏（批次四 · 4C）。
 *
 * 这一组用例的份量比别的重一点：这里漏一个，学生数据就跟着用户发出去的文件
 * 离开了这台机器。所以每条规则都按"边界值"验，而不是只验一个正例。
 */

describe('姓名：留首尾，中间打码', () => {
  it('两字姓名插一个星号（张*三），不是变成"张*"', () => {
    // "张*" 和单字姓名的打码结果长得一样，报告里就分不出这人叫张三还是叫张
    expect(maskName('张三')).toBe('张*三')
  })

  it('三字姓名只打中间（欧阳修 → 欧*修）', () => {
    expect(maskName('欧阳修')).toBe('欧*修')
    expect(maskName('李小明')).toBe('李*明')
  })

  it('更长的姓名中间全打（欧阳修文 → 欧**文）', () => {
    expect(maskName('欧阳修文')).toBe('欧**文')
  })

  it('单字姓名整个打掉 —— 一个姓氏也是姓名，留着等于没打', () => {
    expect(maskName('张')).toBe('*')
  })

  it('空值不抛，返回空串', () => {
    expect(maskName('')).toBe('')
    expect(maskName(null)).toBe('')
    expect(maskName(undefined)).toBe('')
  })
})

describe('学号：留头 4 尾 2', () => {
  it('十位学号 → 2024****01', () => {
    expect(maskStudentNo('2024010001')).toBe('2024****01')
  })

  it('六位及以下整个打掉 —— 留头留尾对短号什么也没挡住', () => {
    expect(maskStudentNo('202401')).toBe('******')
    expect(maskStudentNo('123')).toBe('***')
  })

  it('七位号按规则留 4+1+2，仍然是打码的', () => {
    expect(maskStudentNo('2024010')).toBe('2024*10')
  })
})

describe('手机号：留头 3 尾 4', () => {
  it('13812345678 → 138****5678', () => {
    expect(maskPhone('13812345678')).toBe('138****5678')
  })

  it('短号（如带区号的座机）整个打掉，不出现"留了半截"的结果', () => {
    expect(maskPhone('1234567')).toBe('*******')
  })
})

describe('身份证号：只留前 6 后 4', () => {
  it('18 位 → 6 + 8 个星 + 4', () => {
    expect(maskIdCard('130102200001010011')).toBe('130102********0011')
  })

  it('中间的空格先去掉再打（"照抄一下身份证"最容易连空格一起复制）', () => {
    expect(maskIdCard('130102 20000101 0011')).toBe('130102********0011')
  })
})

describe('兜底扫描：认不出的字段也不能让号码整串漏出去', () => {
  it('文本里嵌着的手机号 / 身份证号 / 长数字串都被打掉', () => {
    const out = maskText('电话13812345678，身份证130102200001010011，学号2024010001')
    expect(out).not.toContain('13812345678')
    expect(out).not.toContain('130102200001010011')
    expect(out).not.toContain('2024010001')
    expect(out).toContain('138****5678')
  })

  it('身份证先于长数字被匹配 —— 否则 18 位会被学号规则切碎、露出前 4 位以外的部分', () => {
    const out = maskText('130102200001010011')
    expect(out).toBe('130102********0011')
  })

  it('普通短数字、日期、中文原样留着（兜底不是无差别打码）', () => {
    expect(maskText('L2 → L1')).toBe('L2 → L1')
    expect(maskText('2026-10-05')).toBe('2026-10-05')
    expect(maskText('重点学生')).toBe('重点学生')
  })
})

describe('字段归类', () => {
  it('按 key 认', () => {
    expect(classifyField('idCard')).toBe('idcard')
    expect(classifyField('studentNo')).toBe('studentno')
    expect(classifyField('phone')).toBe('phone')
    expect(classifyField('name')).toBe('name')
  })

  it('key 认不出来时按中文标签认', () => {
    expect(classifyField('f1', '身份证号')).toBe('idcard')
    expect(classifyField('f1', '联系电话')).toBe('phone')
    expect(classifyField('f1', '学号')).toBe('studentno')
    expect(classifyField('f1', '学生姓名')).toBe('name')
  })

  it('className（班级名）**不能**因为含 name 就被当成人名', () => {
    // 用"包含"式判断的话，班级名会被打成"计*机"，而它根本不是隐私
    expect(classifyField('className', '班级')).toBe('')
  })

  it('内容类字段没有"打码后还能用"的中间态', () => {
    expect(classifyField('score')).toBe('content')
    expect(classifyField('familySituation')).toBe('content')
    expect(classifyField('x', '谈话记录')).toBe('content')
  })
})

describe('desensitizeValue：值按字段归类处理', () => {
  it('认得的字段按各自规则打码', () => {
    expect(desensitizeValue('张三', { field: 'studentName' })).toBe('张*三')
    expect(desensitizeValue('2024010001', { field: 'studentNo' })).toBe('2024****01')
    expect(desensitizeValue('13812345678', { field: 'phone' })).toBe('138****5678')
  })

  it('内容类字段整个换成 [已脱敏]', () => {
    expect(desensitizeValue('该生家庭困难，父亲患病', { field: 'familySituation' })).toBe(MASK)
    expect(desensitizeValue('88', { field: 'score', label: '成绩' })).toBe(MASK)
  })

  it('认不出的字段也过兜底扫描，而不是原样放行', () => {
    expect(desensitizeValue('备注：学号2024010001', { field: 'whatever' })).toBe('备注：学号2024****01')
    expect(desensitizeValue('L1', { field: 'level' })).toBe('L1')
  })

  it('数组逐项处理，不整体串成 JSON 再打（串起来会抹掉边界）', () => {
    expect(desensitizeValue(['2024010001', 'ok'], { field: 'whatever' })).toEqual(['2024****01', 'ok'])
  })

  it('null / undefined 原样返回，不变成字符串 "null"', () => {
    expect(desensitizeValue(null, { field: 'x' })).toBe(null)
    expect(desensitizeValue(undefined, { field: 'x' })).toBe(undefined)
  })
})

describe('desensitizeLog：一条日志的导出形式', () => {
  const entry = {
    id: 'a1',
    timestamp: '2026-10-05T04:00:00.000Z',
    actor: '本机用户',
    module: '重点学生',
    action: '编辑',
    target: '张伟',
    person: true,
    source: 'manual',
    detail: '重点学生 · 张伟',
    diff: [{ field: 'phone', label: '联系电话', old: '13812345678', new: '13900000000' }],
    before: { phone: '13812345678' },
    after: { phone: '13900000000' },
    undo: { full: { studentName: '张伟', idCard: '130102200001010011' } }
  }

  it('目标按人名打码，detail 里也跟着换（两处不能一个打一个不打）', () => {
    const out = desensitizeLog(entry)
    expect(out.target).toBe('张*伟')
    expect(out.detail).toBe('重点学生 · 张*伟')
  })

  it('diff / before / after 的值按字段打码，字段名与中文名留着', () => {
    const out = desensitizeLog(entry)
    expect(out.diff[0]).toEqual({ field: 'phone', label: '联系电话', old: '138****5678', new: '139****0000' })
    expect(out.before.phone).toBe('138****5678')
    expect(out.after.phone).toBe('139****0000')
  })

  it('白名单以外的键一律不导出 —— `undo` 里存着整条记录的快照', () => {
    const out = desensitizeLog(entry)
    expect(out).not.toHaveProperty('undo')
    expect(out).not.toHaveProperty('person')
    expect(JSON.stringify(out)).not.toContain('130102200001010011')
  })

  it('不改动传进来的对象（导出不该有副作用）', () => {
    desensitizeLog(entry)
    expect(entry.target).toBe('张伟')
    expect(entry.diff[0].old).toBe('13812345678')
  })

  it('批量：坏条目丢掉而不是让整份导出挂掉', () => {
    expect(desensitizeLogs([entry, null, '不是对象'])).toHaveLength(1)
    expect(desensitizeLogs(null)).toEqual([])
  })
})

describe('整份导出里不该出现任何学生具体数据', () => {
  it('构造一条最坏情况的日志：值全被打掉，能读到的只剩"谁在什么时候改了什么字段"', () => {
    const worst = [{
      id: 'x', timestamp: '2026-10-05T04:00:00.000Z', actor: '本机用户',
      module: '成绩管理', action: '编辑', target: '2024010001', source: 'manual',
      diff: [
        { field: 'studentName', label: '学生姓名', old: '张三', new: '张四' },
        { field: 'score', label: '成绩', old: 88, new: 92 },
        { field: 'notes', label: '备注', old: '该生父亲患病', new: '' }
      ],
      before: { studentName: '张三', score: 88, notes: '该生父亲患病' },
      after: { studentName: '张四', score: 92, notes: '' }
    }]
    const json = JSON.stringify(desensitizeLogs(worst))
    for (const leak of ['张三', '张四', '88', '92', '父亲患病', '2024010001']) {
      expect(json).not.toContain(leak)
    }
    // 但"改了哪几个字段"必须还在，否则这份日志对排查没有任何用处
    expect(json).toContain('学生姓名')
    expect(json).toContain('成绩')
    expect(json).toContain('备注')
  })
})
