/**
 * 演示数据生成器
 * 参考辅导员平台 demo.js + 矿山智工 fleetData.js
 * 生成逼真的中文学生数据
 */

import { toDateStr } from './dates'

const SURNAMES = ['王', '李', '张', '刘', '陈', '杨', '黄', '赵', '周', '吴', '徐', '孙', '马', '胡', '朱', '郭', '何', '林', '罗', '高']
const MALE_NAMES = ['伟', '强', '磊', '洋', '勇', '军', '杰', '涛', '明', '辉', '鹏', '华', '飞', '刚', '波', '宁', '浩', '斌', '宇', '彬']
const FEMALE_NAMES = ['芳', '娜', '敏', '静', '丽', '婷', '艳', '慧', '玲', '秀英', '雪', '洁', '琳', '晶', '倩', '雅', '佳', '美', '欣', '璐']
const MAJORS = ['计算机科学与技术', '软件工程', '人工智能', '数据科学', '信息安全', '网络工程', '物联网工程']
const CLASSES = ['1班', '2班', '3班']

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min }
function randPhone() { return '1' + pick(['3', '5', '7', '8', '9']) + String(randInt(100000000, 999999999)) }
function randDate(year = new Date().getFullYear()) {
  const m = randInt(1, 12)
  const d = randInt(1, 28)
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

// 生成相对于今天的日期字符串
function relativeDate(daysOffset) {
  const d = new Date()
  d.setDate(d.getDate() + daysOffset)
  return toDateStr(d)
}


let counter = 0

function generateStudent() {
  const gender = Math.random() > 0.5 ? '男' : '女'
  const surname = pick(SURNAMES)
  const given = gender === '男' ? pick(MALE_NAMES) : pick(FEMALE_NAMES)
  const name = surname + given
  const major = pick(MAJORS)
  const cls = `24${major.slice(0, 2)}${pick(CLASSES)}`

  return {
    id: `stu_${++counter}`,
    studentNo: `2024${String(counter).padStart(4, '0')}`,
    name, gender, class: cls, major,
    department: '计算机学院',
    phone: randPhone(),
    email: `stu${counter}@edu.cn`,
    status: '在读',
    grade: '2024',
    eduYears: '4',
    joinedAt: '2024-09-01',
    notes: ''
  }
}

function generateTask() {
  const titles = [
    '提交班级学期工作总结', '组织主题班会', '完成学生谈话记录',
    '更新学生信息台账', '提交奖学金评审材料', '组织安全教育活动',
    '完成心理摸排', '提交就业统计', '组织班级活动', '完成宿舍检查'
  ]
  return {
    id: `task_${++counter}`,
    title: pick(titles),
    duty: pick(['思想引领', '学风建设', '日常管理', '心理健康', '就业创业']),
    source: pick(['学校下发', '学院安排', '自主计划']),
    dueDate: randDate(),
    priority: pick(['P0', 'P1', 'P1', 'P2']),
    status: pick(['todo', 'todo', 'doing', 'done']),
    notes: ''
  }
}

function generateTalk(students) {
  const student = pick(students)
  return {
    id: `talk_${++counter}`,
    date: relativeDate(-randInt(5, 30)),
    studentId: student?.id || '',
    studentName: student?.name || '未指定',
    way: pick(['面谈', '电话', '线上']),
    topic: pick(['学业情况', '心理状态', '就业规划', '日常生活', '家庭情况']),
    content: '了解了学生近期的学习和生活状况。',
    assessment: '', measures: '',
    followUp: Math.random() > 0.7,
    followUpDate: '', followUpDone: false
  }
}

/**
 * 生成完整演示数据（增强版）
 * 生成逼真的数据，让仪表盘和预警引擎产生有趣的结果
 * @param {Object} store - appStore 实例
 * @param {Object} options
 * @param {number} options.studentCount - 学生数量，默认 30
 */
export function generateDemoData(store, options = {}) {
  const { studentCount = 30 } = options
  counter = 0

  const students = Array.from({ length: studentCount }, () => generateStudent())
  store.students = students

  // 任务：包含一些逾期的
  const tasks = Array.from({ length: 12 }, () => generateTask())
  // 让前 3 个任务逾期
  tasks[0].dueDate = relativeDate(-15); tasks[0].status = 'todo'
  tasks[1].dueDate = relativeDate(-5); tasks[1].status = 'doing'
  tasks[2].dueDate = relativeDate(-2); tasks[2].status = 'todo'
  store.tasks = tasks

  // 谈话：包含回访和心理关键词
  const talks = []
  for (let i = 0; i < 15; i++) {
    const t = generateTalk(students)
    // 让部分谈话有回访逾期
    if (i < 3) {
      t.followUp = true
      t.followUpDate = relativeDate(-3)
      t.followUpDone = false
    }
    // 让第 5 个谈话有心理关键词
    if (i === 4) {
      t.topic = '心理状态跟进'
      t.content = '学生反映近期焦虑情绪较重，有失眠情况。'
    }
    // 让第 6 个谈话有家庭关键词
    if (i === 5) {
      t.topic = '家庭情况了解'
      t.content = '了解到学生父母离异，经济困难。'
    }
    talks.push(t)
  }
  store.talks = talks

  // 考勤：包含连续缺勤
  const attendance = []
  for (const s of students) {
    // 正常出勤记录
    for (let d = 1; d <= 5; d++) {
      attendance.push({
        id: `att_${++counter}`,
        date: relativeDate(d - 6),
        studentId: s.id, studentName: s.name,
        status: Math.random() > 0.1 ? '到校' : pick(['迟到', '请假']),
        notes: ''
      })
    }
  }
  // 让前 2 个学生连续缺勤
  for (let d = 0; d < 4; d++) {
    attendance.push({
      id: `att_${++counter}`,
      date: relativeDate(d - 4),
      studentId: students[0].id, studentName: students[0].name,
      status: '缺勤', notes: ''
    })
    attendance.push({
      id: `att_${++counter}`,
      date: relativeDate(d - 4),
      studentId: students[1].id, studentName: students[1].name,
      status: '缺勤', notes: ''
    })
  }
  store.attendance = attendance

  // 重点学生
  store.focus = students.slice(0, 6).map((s, i) => ({
    id: `focus_${++counter}`, studentId: s.id, studentName: s.name,
    studentNumber: s.studentNo,
    category: pick(['心理', '学业', '经济', '行为']),
    level: i < 2 ? 'L1' : pick(['L2', 'L3']),
    reason: '需要持续关注',
    measure: i < 2 ? '每周谈话一次' : '每月跟进',
    tags: [pick(['心理', '学业', '经济'])],
    notes: ''
  }))

  // 心理摸排：包含危机
  store.psych = [
    {
      id: `psych_${++counter}`,
      studentId: students[0].id,
      studentName: students[0].name,
      studentNumber: students[0].studentNo,
      level: '危机',
      scale: 'SCL-90',
      score: 280,
      assessment: '重度焦虑倾向',
      intervention: '已转介心理咨询中心',
      relieved: false,
      date: relativeDate(-30)
    },
    {
      id: `psych_${++counter}`,
      studentId: students[3].id,
      studentName: students[3].name,
      studentNumber: students[3].studentNo,
      level: '关注',
      scale: 'SDS',
      score: 55,
      assessment: '轻度抑郁',
      intervention: '定期谈话观察',
      relieved: false,
      date: relativeDate(-10)
    }
  ]

  // 学业预警
  store.warnhelp = students.slice(5, 9).map((s, i) => ({
    id: `warn_${++counter}`,
    studentId: s.id, studentName: s.name,
    studentNumber: s.studentNo,
    warnType: pick(['成绩预警', '学分预警', '考勤预警']),
    course: pick(['高等数学', '大学英语', '线性代数']),
    level: pick(['红', '橙', '黄']),
    date: relativeDate(-randInt(5, 30)),
    reason: '期末成绩不及格',
    measures: '安排补考辅导',
    status: i < 2 ? '预警中' : '已解除',
    notes: ''
  }))

  // 成绩
  const subjects = ['高等数学', '大学英语', '线性代数', '程序设计', '思想政治理论']
  store.scores = []
  for (const s of students.slice(0, 10)) {
    for (const sub of subjects) {
      store.scores.push({
        id: `score_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        subject: sub,
        score: String(randInt(45, 98)),
        fullScore: '100',
        examName: `${new Date().getFullYear() - 1}-${new Date().getFullYear()}学年第二学期期末`,
        date: relativeDate(-90)
      })
    }
  }

  // 安全事件
  store.safety = [
    {
      id: `safety_${++counter}`,
      type: '宿舍矛盾',
      level: '一般',
      date: relativeDate(-15),
      studentId: students[10].id,
      studentName: students[10].name,
      description: '宿舍同学之间发生口角冲突',
      status: '处理中',
      handler: '辅导员',
      notes: ''
    }
  ]

  // 设置
  store.settings = {
    ...store.settings,
    department: '计算机学院',
    grade: '2024级',
    counselor: '示例老师',
    classes: students.map(s => s.class).filter((v, i, a) => a.indexOf(v) === i).join(',')
  }

  // 标记脏数据
  ;['students', 'tasks', 'talks', 'attendance', 'focus', 'psych', 'warnhelp', 'scores', 'safety', 'settings'].forEach(p => store.markDirty(p))

  return {
    students: students.length,
    tasks: store.tasks.length,
    talks: store.talks.length,
    attendance: store.attendance.length,
    focus: store.focus.length,
    psych: store.psych.length,
    warnhelp: store.warnhelp.length,
    scores: store.scores.length,
    safety: store.safety.length
  }
}