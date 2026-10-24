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
import { createMutationService } from '../../src/renderer/src/stores/mutation.js'

/** 相对今天的日期字符串，让用例不随运行日期漂移 */
function dayOffset(n) {
  const d = new Date(toDateStr())
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

const MONTH = toDateStr().slice(0, 7)
const TODAY_DAY = ((new Date().getDay() + 6) % 7) + 1

/**
 * 上个月的 "YYYY-MM"：显式算出来（setMonth 会自己处理跨年）。
 * 不能用 `dayOffset(-N)` 反推——"今天往前 40 天"在每月 1-10 号会落到上上个月。
 */
const _prevD = new Date()
_prevD.setDate(1)
_prevD.setMonth(_prevD.getMonth() - 1)
const PREV_MONTH = `${_prevD.getFullYear()}-${String(_prevD.getMonth() + 1).padStart(2, '0')}`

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

  const store = {
    students,
    courses: [
      { id: 'c1', name: '高等数学（一）', term: '2025-2026学年第一学期', credit: 4, assessmentMethod: '闭卷考试', gradeMode: 'total', fullScore: 100, classNames: ['计算机1班'], status: 'active' },
      { id: 'c2', name: '大学英语（二）', term: '2025-2026学年第一学期', credit: 3, assessmentMethod: '闭卷考试', gradeMode: 'total', fullScore: 100, classNames: ['计算机1班'], status: 'active' },
      { id: 'c3', name: '数据结构', term: '2025-2026学年第一学期', credit: 4, assessmentMethod: '闭卷考试', gradeMode: 'total', fullScore: 100, classNames: ['计算机2班'], status: 'active' }
    ],
    scores: [
      { id: 'sc1', studentId: 's1', studentName: '张伟', courseId: 'c1', subject: '高等数学（一）', score: 78.5, fullScore: 100 },
      { id: 'sc2', studentId: 's2', studentName: '丁一', courseId: 'c2', subject: '大学英语（二）', score: 52, fullScore: 100 },
      { id: 'sc3', studentId: 's3', studentName: '李四', courseId: 'c3', subject: '数据结构', score: 91, fullScore: 100 },
      { id: 'sc4', studentId: 's4', studentName: '王芳', courseId: 'c3', subject: '数据结构', score: 66, fullScore: 100 }
    ],
    // 本月内的谈话刻意用 `${MONTH}-NN` 而不是 dayOffset(-n)：
    // 后者在月初会落到上个月，让"本月完成 N 人次"随运行日期飘。下同。
    talks: [
      { id: 't1', studentId: 's1', studentName: '张伟', date: `${MONTH}-05`, followUp: true, followUpDone: false, followUpDate: dayOffset(2) },
      { id: 't2', studentId: 's2', studentName: '丁一', date: `${MONTH}-08`, followUp: true, followUpDone: false, followUpDate: dayOffset(-2) },
      // 上个月的记录：显式构造。"今天-40天"在每月 1-10 号会漂到上上个月，
      // 那不是"必然在上月"—— 不能用 offset 造这个日期（见 brief 时段过滤用例）
      { id: 't3', studentId: 's3', studentName: '李四', date: `${PREV_MONTH}-10`, followUp: false }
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
    timetable: [
      {
        id: 'tt1', className: '计算机1班', term: '', dayOfWeek: TODAY_DAY, period: 1,
        course: '高等数学', teacher: '张老师', location: 'A101', weeks: '每周', credit: 4
      }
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
    /**
     * 政策库（批次七 · 7D 起进 AI 的检索范围）。
     *
     * **假数据里有内容**不是"顺手多写几条"：`quickAsks.test.js` 里有一条硬规矩 ——
     * 快捷问法登记的依赖必须是**真的读了那份数据**（把登记的集合清空，答案得有变化）。
     * `policy` 若在这里是空的，「清空之后没变化」就会被判成"依赖登记错了"，
     * 而那其实是假数据没给内容。所以这几条既是 7D 用例的素材，也是那条规矩的前提。
     *
     * 内容**刻意不碰「学业预警 / 预警标准」**：那几个词由人工录入的制度条目
     * （utils/ai/policy.js 的 STUDY_WARN_RULE）负责，正是"政策库空着时不许把
     * 正确答案换成没找到"的样板。往假数据里塞一份讲预警的文件，就等于把那条
     * 备用路径从测试里删掉了。
     */
    policy: [
      {
        id: 'pol1',
        title: '关于做好2026年推荐优秀应届本科毕业生免试攻读研究生工作的通知',
        category: '教学管理',
        issuer: '教务处',
        docNo: '校教〔2025〕48号',
        date: '2025-09-01',
        status: '现行',
        parsed: { kind: 'pdf', pages: [
          { n: 1, text: '第一条 申请推免的学生须拥护中国共产党的领导，品德良好，遵纪守法。\n第二条 申请推免的学生前三年必修课无不及格记录，平均学分绩点排名本专业前 30%。\n第三条 申请推免的学生须通过全国大学英语四级考试，成绩 425 分及以上。' },
          { n: 2, text: '第四条 推免名额按各专业应届毕业生人数与学科建设需要分配，由学院推免工作小组集体研究确定。\n第五条 推免工作按学生申请、学院审核、学校推免工作领导小组审定的程序进行。' }
        ] }
      },
      {
        id: 'pol2',
        title: '关于印发《本科生奖学金评定办法》的通知',
        category: '学生管理',
        issuer: '学生工作处',
        docNo: '校学〔2024〕19号',
        date: '2024-07-10',
        status: '现行',
        parsed: { kind: 'pdf', pages: [
          { n: 1, text: '第一条 奖学金评定坚持公开、公平、公正的原则，每学年评定一次。\n第二条 申请奖学金的学生须当学年必修课无不及格记录，综合素质测评排名本专业前 40%。' }
        ] }
      },
      {
        id: 'pol3',
        title: '关于开展2026年家庭经济困难学生认定工作的通知',
        category: '资助政策',
        issuer: '学生资助管理中心',
        docNo: '校学〔2026〕12号',
        date: '2026-09-05',
        status: '现行',
        parsed: { kind: 'docx', pages: [
          { n: null, text: '第一条 家庭经济困难学生认定分三档：特别困难（A等）、困难（B等）、一般困难（C等）。\n第二条 认定以学生家庭经济状况为主要依据，结合在校日常消费情况综合评定。' }
        ] }
      }
    ],
    settings: {},
    ...overrides
  }
  store.mutations = createMutationService({
    getCollection: name => store[name],
    markDirty: part => store.markDirty?.(part),
    actor: () => store.settings?.userName || store.settings?.counselor || '本机用户',
    role: () => 'local',
    deviceId: () => 'local-browser',
    onAudit: entry => store.addLog?.(entry)
  })
  return store
}

/** 一份全空的 store，用来验证"没数据"路径 */
function emptyStore() {
  return {
    students: [], courses: [], scores: [], talks: [], tasks: [], warnhelp: [], focus: [],
    psych: [], attendance: [], graduate: [], discipline: [], safety: [], timetable: [],
    policy: [], settings: {}
  }
}

export { dayOffset, MONTH, makeStore, emptyStore }
