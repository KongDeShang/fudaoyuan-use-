import { describe, it, expect } from 'vitest'
import {
  STUDENT_INFO_WORDS, STUDENT_FIELD_LABELS, SENSITIVE_STUDENT_FIELDS,
  buildStudentInfoAnswer
} from '../src/renderer/src/utils/ai/studentQuery.js'
import { toStoredMessages } from '../src/renderer/src/utils/ai/conversation.js'

/**
 * 「会话里的学生敏感字段全文保留」这一条产品决策。
 *
 * 用户已确认：数据纯本机、不加密、隐私开关已删除、所有信息都能查 ——
 * 所以学生信息答案（电话/身份证/住址/紧急联系人/家庭情况）当场输出完整值，
 * 会话落盘同样保留原文，不再做"留指针"式的第二份治理。
 *
 * 这个文件既测行为（答案与落盘都是全文），也维持名单治理：
 *   · 敏感名单 ↔ 字段标签（对得上 = 每个字段都能渲染出中文行首）；
 *   · 字段总表 ↔ 名单（新字段必须显式表态）。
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

  it('字段总表被穷尽表态：不是敏感名单的，就是明确留在会话里的', () => {
    const classified = new Set([...SENSITIVE_STUDENT_FIELDS, ...KEPT_IN_CHAT])
    const unclassified = Object.keys(STUDENT_INFO_WORDS).filter(k => !classified.has(k))
    expect(unclassified, `这些字段没人表态过：${unclassified.join('、')}`).toEqual([])
  })

  it('两份名单不重叠（一个字段不能既敏感又保留）', () => {
    const overlap = SENSITIVE_STUDENT_FIELDS.filter(k => KEPT_IN_CHAT.includes(k))
    expect(overlap).toEqual([])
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

  it('敏感值在盘上一个字节都不少（全文直出，不留指针）', () => {
    for (const secret of ['13812345678', '110101199001011234', '13900000000', '某路 1 号', '李母', '张父']) {
      expect(stored.authority, `「${secret}」没留在磁盘上`).toContain(secret)
    }
  })

  it('非敏感字段照旧留着（收干净不等于把答案掏空）', () => {
    expect(stored.authority).toContain('· 学号：2023001')
    expect(stored.authority).toContain('· 宿舍：1号楼101')
    expect(stored.authority).toContain('· 政治面貌：共青团员')
  })

  it('敏感行带完整值 —— 用户当场看得到原文，重启后也一样', () => {
    expect(stored.authority).toContain('· 身份证号：110101199001011234')
    expect(stored.authority).toContain('· 电话：13812345678')
  })
})
