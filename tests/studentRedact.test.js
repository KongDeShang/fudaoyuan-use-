import { describe, it, expect } from 'vitest'
import {
  STUDENT_INFO_WORDS, STUDENT_FIELD_LABELS, SENSITIVE_STUDENT_FIELDS,
  REDACTED_VALUE, redactStudentSensitive, buildStudentInfoAnswer
} from '../src/renderer/src/utils/ai/studentQuery.js'
import { toStoredMessages } from '../src/renderer/src/utils/ai/conversation.js'

/**
 * 「会话里的学生敏感字段只留指针」这一条闸门。
 *
 * 为什么单独一个文件：这条规则**失效的方式是静默的** —— 少写了一处，
 * 表现不是报错，而是"磁盘上多了一份身份证号"，没有任何界面会告诉你。
 * 所以这里既不测算法也不测边界，测的是**两处名单对不对得上**：
 *   · 敏感名单 ↔ 字段标签（对不上 = redact 拼不出行首，等于没打码）；
 *   · 字段总表 ↔ 敏感名单（新字段必须显式表态"留还是不留"）；
 *   · 答案产出 ↔ 落盘（端到端跑一遍真实的 buildStudentInfoAnswer）。
 */

/**
 * 明确**留在**会话里的学生字段。
 *
 * 这串不是"不重要"，是"留着有用"：学号/宿舍/班级是校内定位信息，
 * 回头再看一眼「张伟住哪个宿舍」比删掉更有用。**新加一个学生字段时
 * 必须在这里或 SENSITIVE_STUDENT_FIELDS 里表态**，否则下面那条穷尽性
 * 断言会红 —— 这正是它存在的理由：不能让一个新字段因为"没人提过"而默认保留。
 */
const KEPT_IN_CHAT = [
  'studentNo', 'dorm', 'hometown', 'birthday', 'nation', 'gender', 'class',
  'major', 'department', 'politicalStatus', 'email', 'qq', 'hukou', 'notes'
]

describe('敏感名单本身', () => {
  it('每个敏感字段都有中文标签（没有标签就拼不出 `· 身份证号：` 这个行首）', () => {
    for (const k of SENSITIVE_STUDENT_FIELDS) {
      expect(STUDENT_FIELD_LABELS[k], `字段 ${k} 没有标签`).toBeTruthy()
    }
  })

  it('字段总表被穷尽表态：不是敏感的，就是明确留在会话里的', () => {
    const classified = new Set([...SENSITIVE_STUDENT_FIELDS, ...KEPT_IN_CHAT])
    const unclassified = Object.keys(STUDENT_INFO_WORDS).filter(k => !classified.has(k))
    expect(unclassified, `这些字段没人表态过：${unclassified.join('、')}`).toEqual([])
  })

  it('两份名单不重叠（一个字段不能既敏感又保留）', () => {
    const overlap = SENSITIVE_STUDENT_FIELDS.filter(k => KEPT_IN_CHAT.includes(k))
    expect(overlap).toEqual([])
  })
})

describe('redactStudentSensitive', () => {
  it('只动 `· 字段名：` 开头的行，普通句子原样', () => {
    expect(redactStudentSensitive('· 电话：13812345678')).toBe(`· 电话：${REDACTED_VALUE}`)
    expect(redactStudentSensitive('电话是两个学生都留了')).toBe('电话是两个学生都留了')
  })

  it('不靠"值"匹配：值换一种写法（括号/空格/连接符）照样拦得住', () => {
    // 按值替换会在这种格式变化上静默漏掉
    expect(redactStudentSensitive('· 紧急联系人：张父 （父亲） 13900000000'))
      .toBe(`· 紧急联系人：${REDACTED_VALUE}`)
    expect(redactStudentSensitive('· 家庭情况：3 口人：父 张父；母 李母'))
      .toBe(`· 家庭情况：${REDACTED_VALUE}`)
  })

  it('幂等', () => {
    const once = redactStudentSensitive('· 身份证号：110101199001011234')
    expect(redactStudentSensitive(once)).toBe(once)
  })

  it('空值/非字符串不炸', () => {
    expect(redactStudentSensitive('')).toBe('')
    expect(redactStudentSensitive(null)).toBe('')
    expect(redactStudentSensitive(undefined)).toBe('')
  })
})

describe('端到端：真实的 buildStudentInfoAnswer 产出落到盘上', () => {
  const stu = {
    id: 'stu1', name: '张伟', class: '计算机1班', gender: '男',
    studentNo: '2023001', phone: '13812345678', idCard: '110101199001011234',
    dormBuilding: '1号楼', dormRoom: '101',
    homeAddr: '某省某市某区某路 1 号',
    politicalStatus: '共青团员', nation: '汉族', birthday: '1990-01-01',
    emergencyContact: '张父', emergencyRelation: '父亲', emergencyPhone: '13900000000',
    family: { count: 3, members: [{ role: '父', name: '张父', job: '务农' }, { role: '母', name: '李母', job: '' }] }
  }
  const store = { students: [stu] }

  const draft = buildStudentInfoAnswer('张伟', { names: ['张伟'] }, store, { force: true })
  const stored = toStoredMessages([{ id: 1, role: 'assistant', authority: draft.lines.join('\n') }])[0]

  it('这是一条真的学生信息答案（不是空跑一场）', () => {
    expect(draft).toBeTruthy()
    expect(draft.containsNames).toBe(true)
    expect(draft.lines[0]).toContain('张伟')
  })

  it('五类敏感值在盘上一个字节都不剩', () => {
    for (const secret of ['13812345678', '110101199001011234', '13900000000', '某路 1 号', '李母', '张父']) {
      expect(stored.authority, `「${secret}」还在磁盘上`).not.toContain(secret)
    }
  })

  it('非敏感字段照旧留着（收干净不等于把答案掏空）', () => {
    expect(stored.authority).toContain('· 学号：2023001')
    expect(stored.authority).toContain('· 宿舍：1号楼101')
    expect(stored.authority).toContain('· 政治面貌：共青团员')
  })

  it('敏感行留在原处、只是换了值 —— 用户看得出问题问到了、答案在哪', () => {
    expect(stored.authority).toContain(`· 身份证号：${REDACTED_VALUE}`)
    expect(stored.authority).toContain(`· 电话：${REDACTED_VALUE}`)
  })
})
