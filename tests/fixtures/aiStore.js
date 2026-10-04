/**
 * AI 助手的**共享假 store**。
 *
 * 从 tests/answer.test.js 原样搬出来 —— 评测集（tests/eval.test.js）要拿
 * **同一份**数据跑，才能把"某条用例过了"和"评测集命中率是多少"放在一起看。
 * 各写各的假数据会让两个数字互相说不通：评测集挂了，你分不清是代码退步还是
 * 假数据不一样。
 *
 * 搬动时一行未改，包括那些看似啰嗦的注释 —— 它们记的是"为什么假数据长这样"。
 *
 * 唯一的例外是学生的 `grade`：原先写的是 `'2021'` / `'2023'`（裸年份）。
 * 真实数据不会长这样 —— 它一定过 normalizeStudent，出来是 `'2021级'`；
 * 假数据照抄裸年份，等于把"不会出现的形状"当成常态来测，数据体检的
 * 「年级写法不规范」也就永远测不到干净那一侧。这里改成与线上一致的写法。
 */

import { toDateStr } from '../../src/renderer/src/utils/dates.js'

/** 相对今天的日期字符串，让用例不随运行日期漂移 */
function dayOffset(n) {
  const d = new Date(toDateStr())
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

const MONTH = toDateStr().slice(0, 7)

/**
 * 一份"什么都有"的假 store。
 * 注意 focus / warnhelp / discipline / safety 只写 studentName —— 这是全项目既有约定
 * （useCrud 写出来的记录没有 studentId），buildContext 与各视图都按姓名匹配。
 * 假数据必须照抄这个形状，否则测出来的东西和线上不是一回事。
 */
function makeStore(overrides = {}) {
  const students = [
    { id: 's1', name: '张伟', studentNo: '2021001', class: '计算机1班', grade: '2021级', eduYears: '4',
      gender: '男', phone: '13800000001', idCard: '530102200101010011', birthday: '2001-01-01',
      nation: '汉族', politicalStatus: '共青团员', hometown: '云南·昆明',
      dormBuilding: '2号楼', dormRoom: '301', homeAddr: '昆明市五华区某某路1号',
      emergencyContact: '张建国', emergencyRelation: '父亲', emergencyPhone: '13900000001',
      family: { count: 3, members: [
        { role: '父亲', name: '张建国', phone: '13900000001', health: '健康', job: '务农', note: '' },
        { role: '母亲', name: '李秀英', phone: '13900000002', health: '良好', job: '家庭主妇', note: '高血压，长期服药' }
      ] } },
    { id: 's2', name: '丁一', studentNo: '2021002', class: '计算机1班', grade: '2021级', eduYears: '4',
      gender: '男', phone: '13800000002', idCard: '530102200202020022', birthday: '2002-02-02',
      nation: '汉族', politicalStatus: '中共党员', hometown: '云南·曲靖',
      dormBuilding: '2号楼', dormRoom: '302', homeAddr: '曲靖市麒麟区某某路2号',
      emergencyContact: '丁大伟', emergencyRelation: '父亲', emergencyPhone: '13900000003',
      family: { count: 2, members: [
        { role: '父亲', name: '丁大伟', phone: '13900000003', health: '健康', job: '务工', note: '' }
      ] } },
    { id: 's3', name: '李四', studentNo: '2021003', class: '计算机2班', grade: '2023级', eduYears: '4',
      gender: '女', phone: '13800000003', idCard: '530103200303030033', birthday: '2003-03-03',
      nation: '彝族', politicalStatus: '群众', hometown: '云南·大理',
      dormBuilding: '5号楼', dormRoom: '501', homeAddr: '大理市下关镇某某路3号',
      emergencyContact: '李春花', emergencyRelation: '母亲', emergencyPhone: '13900000004',
      family: { count: 2, members: [
        { role: '母亲', name: '李春花', phone: '13900000004', health: '健康', job: '个体经营', note: '' }
      ] } },
    { id: 's4', name: '王芳', studentNo: '2021004', class: '计算机2班', grade: '2023级', eduYears: '4',
      gender: '女', phone: '13800000004', idCard: '530104200404040044', birthday: '2004-04-04',
      nation: '汉族', politicalStatus: '共青团员', hometown: '云南·丽江',
      dormBuilding: '5号楼', dormRoom: '502', homeAddr: '丽江市古城区某某路4号',
      emergencyContact: '王桂英', emergencyRelation: '母亲', emergencyPhone: '13900000005',
      family: { count: 2, members: [
        { role: '母亲', name: '王桂英', phone: '13900000005', health: '一般', job: '无', note: '' }
      ] } }
  ]

  return {
    students,
    scores: [
      { id: 'sc1', studentId: 's1', studentName: '张伟', subject: '高等数学（一）', score: 78.5, fullScore: 100 },
      { id: 'sc2', studentId: 's2', studentName: '丁一', subject: '大学英语（二）', score: 52, fullScore: 100 },
      { id: 'sc3', studentId: 's3', studentName: '李四', subject: '数据结构', score: 91, fullScore: 100 },
      { id: 'sc4', studentId: 's4', studentName: '王芳', subject: '数据结构', score: 66, fullScore: 100 }
    ],
    // 本月内的谈话刻意用 `${MONTH}-NN` 而不是 dayOffset(-n)：
    // 后者在月初会落到上个月，让"本月完成 N 人次"随运行日期飘。下同。
    talks: [
      { id: 't1', studentId: 's1', studentName: '张伟', date: `${MONTH}-05`, followUp: true, followUpDone: false, followUpDate: dayOffset(2) },
      { id: 't2', studentId: 's2', studentName: '丁一', date: `${MONTH}-08`, followUp: true, followUpDone: false, followUpDate: dayOffset(-2) },
      // 40 天前必然落在上个月，可以安全用 offset
      { id: 't3', studentId: 's3', studentName: '李四', date: dayOffset(-40), followUp: false }
    ],
    tasks: [
      { id: 'k1', title: '完成学籍核对', status: 'todo', priority: 'P0', dueDate: dayOffset(-4) },
      { id: 'k2', title: '组织班会', status: 'doing', priority: 'P1', dueDate: dayOffset(5) },
      { id: 'k3', title: '上交总结', status: 'done', priority: 'P1', dueDate: dayOffset(-20) }
    ],
    warnhelp: [
      { id: 'w1', studentName: '丁一', warnType: '成绩预警', status: '预警中', date: dayOffset(-6) },
      { id: 'w2', studentName: '李四', warnType: '学分预警', status: '已帮扶', date: dayOffset(-20) }
    ],
    focus: [
      { id: 'f1', studentName: '张伟', level: 'L1', category: '心理' },
      { id: 'f2', studentName: '丁一', level: 'L2', category: '学业' },
      { id: 'f3', studentName: '李四', level: 'L3', category: '经济' }
    ],
    psych: [
      // 示例数据的 schema
      { id: 'p1', studentName: '张伟', level: '危机', scale: 'SCL-90', score: 280, relieved: false, date: dayOffset(-30) },
      // 「心理摸排」表单的 schema
      { id: 'p2', studentName: '王芳', riskLevel: '高危', scale: 'SDS', score: 62, date: dayOffset(-2) }
    ],
    attendance: [
      { id: 'a1', studentId: 's1', studentName: '张伟', date: `${MONTH}-03`, status: '出勤' },
      { id: 'a2', studentId: 's2', studentName: '丁一', date: `${MONTH}-03`, status: '缺勤' },
      { id: 'a3', studentId: 's2', studentName: '丁一', date: `${MONTH}-02`, status: '缺勤' },
      { id: 'a4', studentId: 's2', studentName: '丁一', date: `${MONTH}-01`, status: '缺勤' }
    ],
    graduate: [
      { id: 'g1', studentName: '张伟', status: '已签约', signDate: dayOffset(-10) },
      { id: 'g2', studentName: '丁一', status: '待就业' }
    ],
    // ── 只报条数/人数的域（口径未登记）──
    stay: [
      { id: 'st1', studentName: '李四', address: '校外某小区' },
      { id: 'st2', studentName: '王芳', address: '亲戚家' }
    ],
    dorm: [
      { id: 'd1', studentName: '张伟', room: '301', score: 95 },
      { id: 'd2', studentName: '丁一', room: '302', score: 88 }
    ],
    leave: [
      { id: 'lv1', studentName: '张伟', type: '事假', status: '已批准' }
    ],
    pcontact: [
      { id: 'pc1', studentName: '丁一', way: '电话', date: dayOffset(-3) }
    ],
    discipline: [
      // 键名是 `type`：处分类型全项目（栏目页表单、档案抽屉、AI 明细行）都读它。
      // 写 `level` 是旧抽屉的幽灵字段，没有任何读取方 —— 假数据照抄旧 schema 的话，
      // "明细里能显示警告"这条断言测的是假的。
      { id: 'di1', studentName: '李四', type: '警告', reason: '旷课' }
    ],
    honor: [
      { id: 'ho1', studentName: '王芳', title: '三好学生' }
    ],
    finance: [
      { id: 'fi1', studentName: '李四', level: '一般困难' }
    ],
    party: [
      { id: 'pa1', studentName: '张伟', stage: '入党积极分子' }
    ],
    org: [
      { id: 'or1', studentName: '丁一', role: '团支书' }
    ],
    safety: [
      { id: 'sa1', studentName: '王芳', level: '一般', event: '宿舍用电' }
    ],
    comp: [
      { id: 'cp1', studentName: '张伟', name: '数学建模', award: '省级三等奖' }
    ],
    meeting: [
      { id: 'me1', title: '开学第一课', date: dayOffset(-5) }
    ],
    alumni: [
      { id: 'al1', studentName: '往届甲', year: '2020' }
    ],
    settings: {},
    ...overrides
  }
}

/** 一份全空的 store，用来验证"没数据"路径 */
function emptyStore() {
  return {
    students: [], scores: [], talks: [], tasks: [], warnhelp: [], focus: [],
    psych: [], attendance: [], graduate: [], discipline: [], safety: [], settings: {}
  }
}

export { dayOffset, MONTH, makeStore, emptyStore }
