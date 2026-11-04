/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 演示数据生成器
 * 参考辅导员平台 demo.js + 矿山智工 fleetData.js
 * 生成逼真的中文学生数据
 *
 * 生成策略：
 * - 学生姓名全局去重（不同名），支持到 120+ 人仍无重名
 * - 学生基础字段全部填充（照片用内联 SVG 首字头像，离线可用）
 * - 关联记录（谈话/考勤/成绩/重点/心理/预警/安全/任务）随学生数扩展
 */

import { toDateStr, today, termOfDate, TERM_RULES, TERM_OPTIONS } from './dates'
// 学院 → 专业、班级简称统一来自 constants/school.js（12 学院，用户提供的招生专业表）
import {
  SCHOOL_MAJORS, DEPT_SHORT, ORG_POSITIONS, SCHOLARSHIP_LEVELS, SINGLE_SCHOLARSHIP_TYPES,
  HONOR_TYPES, FINANCE_TYPES, FINANCE_STATUS
} from './constants/school'
// 演示数据写的每个枚举值，都必须是页面上选得出来的值 —— 否则"演示数据能显示、
// 打开编辑框选不出当前值"。党团阶段这两份原先在本文件里另抄了一遍。
import {
  PARTY_STAGES, LEAGUE_STAGES, SAFETY_TYPES, SAFETY_LEVELS, SAFETY_STATUS, DORM_CHECK_LEVELS,
  DISCIPLINE_TYPES, DISCIPLINE_STATUS, DISCIPLINE_REFLECTION, WARNHELP_TYPES, WARNHELP_STATUS,
  ATTENDANCE_TYPES, TALK_WAYS, PCONTACT_WAYS, PCONTACT_RESULTS, LEAVE_STATUS, LEAVE_HOLIDAYS,
  LEAVE_TRANSPORTS, LEAVE_ARRIVE, PSYCH_RISK_LEVELS, PSYCH_MOODS, GRADUATE_STATUS,
  COMP_LEVELS, COMP_GRADES, COMP_WORK_TYPES, COMP_STATUS, ZONGCE_GRADES, MEETING_TYPES,
  PARTY_KINDS, STATUS_TXT
} from './constants/status'
import { FOCUS_CATEGORIES } from './constants/dict'
import {
  DEMO_GENERATED_COLLECTIONS,
  DEMO_CLEARED_COLLECTIONS,
  DEMO_GENERATED_OBJECTS,
  DEMO_CLEARED_OBJECTS,
  isDemoRecord
} from './demoState'
import { ROUTINE_SEED } from './taskRoutines'
import { normalizeCourseName, courseIdFor, computeCourseTotal, roundScore1 } from './courseModel'

// 兼容既有导入；真正的轻量状态在 demoState，点击生成/清理时才加载本文件。
export {
  isDemoRecord,
  hasDemoData,
  DEMO_COLLECTION_PARTITION,
  DEMO_GENERATED_COLLECTIONS,
  DEMO_CLEARED_COLLECTIONS,
  DEMO_GENERATED_OBJECTS,
  DEMO_CLEARED_OBJECTS
} from './demoState'

const DEPT_MAJORS = Object.entries(SCHOOL_MAJORS)
const CLASSES = ['1班', '2班']

const SURNAMES = ['王', '李', '张', '刘', '陈', '杨', '黄', '赵', '周', '吴', '徐', '孙', '马', '胡', '朱', '郭', '何', '林', '罗', '高']
const MALE_NAMES = ['伟', '强', '磊', '洋', '勇', '军', '杰', '涛', '明', '辉', '鹏', '华', '飞', '刚', '波', '宁', '浩', '斌', '宇', '彬']
const FEMALE_NAMES = ['芳', '娜', '敏', '静', '丽', '婷', '艳', '慧', '玲', '雪', '洁', '琳', '晶', '倩', '雅', '佳', '美', '欣', '璐', '颖']

// 生源地（省·市·区县），云南在前（本地用户场景占比高一些）
const REGIONS = [
  ['云南省', '曲靖市', '麒麟区'], ['云南省', '曲靖市', '沾益区'], ['云南省', '昆明市', '五华区'],
  ['云南省', '宣威市', '宛水街道'], ['河北省', '石家庄市', '长安区'], ['河北省', '保定市', '莲池区'],
  ['河南省', '郑州市', '金水区'], ['河南省', '洛阳市', '涧西区'], ['山东省', '济南市', '历下区'],
  ['四川省', '成都市', '武侯区'], ['四川省', '绵阳市', '涪城区'], ['湖南省', '长沙市', '岳麓区'],
  ['广西壮族自治区', '南宁市', '青秀区'], ['贵州省', '贵阳市', '南明区'], ['陕西省', '西安市', '雁塔区'],
  ['重庆市', '重庆市', '渝北区'], ['江西省', '南昌市', '青山湖区'], ['湖北省', '武汉市', '洪山区'],
  ['江苏省', '南京市', '鼓楼区'], ['浙江省', '杭州市', '西湖区'], ['山西省', '太原市', '小店区'],
  ['辽宁省', '沈阳市', '和平区'], ['广东省', '广州市', '天河区'], ['安徽省', '合肥市', '蜀山区']
]

// 民族（汉族为主，掺入云南特色民族，让档案更真实）
const NATIONS = ['汉族', '汉族', '汉族', '汉族', '汉族', '汉族', '汉族', '汉族', '汉族',
  '回族', '壮族', '苗族', '彝族', '满族', '土家族', '白族', '哈尼族', '傣族']

const PARENT_GIVEN = ['建国', '志强', '国庆', '建军', '国华', '文军', '海军', '卫东', '永强',
  '德江', '春生', '立新', '明德', '忠祥', '建华', '玉兰', '秀兰', '桂英', '凤英', '淑芬']

const TALK_TOPICS = [
  ['学业情况', '该生本学期成绩波动较大，已建议参加学业帮扶小组，定期反馈学习进度。'],
  ['心理状态', '该生近期情绪总体平稳，睡眠饮食正常，未发现明显异常。'],
  ['就业规划', '已沟通职业规划方向，学生意向较明确，后续按节点持续跟进。'],
  ['日常生活', '该生作息规律，课余时间主要用于体育锻炼和社团活动。'],
  ['家庭情况', '家庭关系融洽，家长对学生学习生活较为支持。'],
  ['人际交往', '与室友相处融洽，班级融入度较好，未发现矛盾。'],
  ['经济情况', '家庭经济状况一般，已协助申请困难补助并关注其在校消费。'],
  ['思想动态', '该生思想上进，积极参加团组织活动和志愿服务。']
]

const STREETS = ['建设路', '人民路', '文化路', '学府路', '朝阳街', '解放路', '中山路', '平安街', '幸福路', '青年路']

// ── 随机源：固定种子，而不是 Math.random ──────────────────────────
// 演示数据原先有 46 处随机的取值。同一个安装包，每次点「载入示例数据」出来的
// 东西都不一样，于是三件事都跟着漂：录屏/截图的画面每次不同，回归测试里
// 「示例数据中应当有一位最近缺勤的学生」这类断言随机落空（tests/demo.test.js
// 因此被标成"已知会偶发失败"）——偶发失败的测试很快就会被所有人无视。
//
// 换成一个固定种子的 PRNG：同一次构建永远生成同一份数据。
// 想换一套演示数据，显式传 options.seed（或改 DEMO_SEED），不再听天由命。
const DEMO_SEED = 20240901

/**
 * 一间宿舍几张床。生成与自检共用这一个数：改床位数只要改这里
 * （自检按记录里的 `capacity` 反推"最多能满几间"，两边写岔了它会红）。
 */
const DORM_CAPACITY = 4
/** @param {any} seed */
function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// 每次 generateDemoData 开头重新播种，所以"生成两次"得到的是同一份数据
let rand = mulberry32(DEMO_SEED)

/** @param {any[]} arr */
function pick(arr) { return arr[Math.floor(rand() * arr.length)] }
/** @param {any} min @param {any} max */
function randInt(min, max) { return Math.floor(rand() * (max - min + 1)) + min }
function randPhone() { return '1' + pick(['3', '5', '7', '8', '9']) + String(randInt(100000000, 999999999)) }
function randDate(year = new Date().getFullYear()) {
  const m = randInt(1, 12)
  const d = randInt(1, 28)
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
function randQQ() { return String(randInt(10000000, 999999999)) }

// 生成相对于今天的日期字符串
/** @param {any} daysOffset */
function relativeDate(daysOffset) {
  const d = new Date()
  d.setDate(d.getDate() + daysOffset)
  return toDateStr(d)
}

/**
 * 当前学期规则 —— 一律从 dates.js 的 TERM_RULES **推断**，不写死。
 *
 * 这里以前写死成 `semesterLabel: '2025-2026学年春季学期'` +
 * `semesterStart: '2026-02-23'`。到了 2026 年 10 月，Timetable 按这个起始日
 * 算出的周次是「第 32 周」，而 app 别处按 dates.js 算的是「第 5 周」——
 * 同一份示例数据自己跟自己打架。示例数据的学期口径必须跟着 dates.js 走，
 * 否则生成一次就把"过期学期"固化成数据。
 *
 * 取不到（今天落在学期表覆盖范围外）时退到最后一个学期，不返回空。
 */
function currentTermRule() {
  const t = termOfDate(today())
  return TERM_RULES.find(r => r.term === t) || TERM_RULES[TERM_RULES.length - 1]
}

// 身份证地址码（前 6 位，与 REGIONS 大体对应）
const IDCARD_AREA = ['530300', '530100', '130100', '410100', '370100', '510100', '430100', '450100', '520100', '610100', '500100', '360100', '420100', '320100', '330100', '140100', '210100', '440100', '340100']
/** @param {any} birthday */
function randIdCard(birthday) {
  const area = pick(IDCARD_AREA)
  const seq = String(randInt(0, 999)).padStart(3, '0')
  const check = pick(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'X'])
  return area + birthday.replace(/-/g, '') + seq + check
}

// 内联 SVG 首字头像（data URI，离线可用；坏图时 AvatarChip 自动回落首字）
/**
 * @param {any} name
 * @param {any} gender
 */
function makeAvatar(name, gender) {
  const colors = gender === '男'
    ? ['#6B8AFF', '#38BDF8', '#34D399', '#F59E0B', '#8B5CF6', '#22C55E']
    : ['#F87171', '#F472B6', '#FB923C', '#A78BFA', '#FBBF24', '#EC4899']
  const c = colors[name.length % colors.length]
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' rx='60' fill='${c}'/><text x='60' y='78' font-size='52' text-anchor='middle' fill='#fff' font-family='PingFang SC, Microsoft YaHei, sans-serif'>${name[0]}</text></svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

// 政治面貌按真实比例分布
function randPolitical() {
  const r = rand()
  if (r < 0.55) return '共青团员'
  if (r < 0.85) return '群众'
  if (r < 0.95) return '中共预备党员'
  return '中共党员'
}

// 学籍状态：在读为主，少量休学/保留学籍让筛选有意义
function randStatus() {
  const r = rand()
  if (r < 0.93) return '在读'
  if (r < 0.98) return '休学'
  return '保留学籍'
}

const NOTE_POOL = [
  '家庭经济困难，已申请国家助学金。',
  '体育特长生，担任班级体育委员。',
  '曾获校级程序设计竞赛二等奖。',
  '性格内向，建议多参与集体活动。',
  '担任班长，工作认真负责。',
  '视力不佳，建议调整座位。',
  '家庭为单亲家庭，需多加关注。',
  '暑期参加三下乡社会实践。',
  '',
  '',
  '',
  ''
]

let counter = 0
const usedNames = new Set()

/**
 * 生成单个学生，所有业务字段全部填充
 */
/** @param {any} combo */
function generateStudent(combo) {
  const gender = rand() > 0.5 ? '男' : '女'

  // 名字全局去重：重了换名，最多尝试 60 次后换姓
  let name = ''
  let tries = 0
  while (!name || usedNames.has(name)) {
    const surname = pick(SURNAMES)
    const given = gender === '男' ? pick(MALE_NAMES) : pick(FEMALE_NAMES)
    name = surname + given
    if (++tries > 60) break
  }
  usedNames.add(name)

  const surname = name[0]
  // combo 用于均衡分配班级；为空时保持随机（兼容旧的直接调用方式）
  const deptOf = (combo && combo.dept) || pick(DEPT_MAJORS)[0]
  const majorOf = (combo && combo.major) || pick((DEPT_MAJORS.find(([d]) => d === deptOf) || DEPT_MAJORS[7])[1])
  const department = deptOf
  const major = majorOf
  const cls = combo ? combo.cls : `24${/** @type {any} */ (DEPT_SHORT)[department]}${pick(CLASSES)}`
  const region = pick(REGIONS)
  const [province, city, district] = region
  const birthday = randDate(randInt(2005, 2006))
  const street = pick(STREETS)
  const homeAddr = `${province}${city}${district}${street}${randInt(1, 199)}号`
  const dormBuildings = gender === '男' ? ['1号楼', '2号楼', '3号楼'] : ['4号楼', '5号楼', '6号楼']
  const parentRelation = gender === '男' ? pick(['父亲', '母亲']) : pick(['父亲', '母亲'])
  const emergencyName = surname + pick(PARENT_GIVEN)

  // 家庭情况：父母为主，部分有兄弟姐妹/祖辈；个别父母一方去世改用监护人；
  // 未收集到的信息统一填「无」；部分成员带备注（病情/特殊情况）
  const HEALTH = ['健康', '健康', '良好', '一般', '无']
  const MEMBER_NOTES = ['', '', '', '无', '高血压，长期服药', '腿伤，行动不便', '慢性胃炎']
  const members = [
    {
      role: '父亲',
      name: `${surname}${pick(PARENT_GIVEN)}`,
      phone: randPhone(),
      health: pick(HEALTH),
      job: pick(['务农', '务工', '个体经营', '工厂职工', '无']),
      note: pick(MEMBER_NOTES)
    },
    {
      role: '母亲',
      name: `${pick(SURNAMES)}${pick(FEMALE_NAMES)}`,
      phone: randPhone(),
      health: pick(HEALTH),
      job: pick(['务农', '务工', '个体经营', '家庭主妇', '无']),
      note: pick(MEMBER_NOTES)
    }
  ]
  // 父母一方去世：该成员改为监护人
  if (rand() < 0.07) {
    const idx = rand() < 0.5 ? 0 : 1
    members[idx] = {
      role: '监护人',
      name: `${pick(SURNAMES)}${pick(PARENT_GIVEN)}`,
      phone: randPhone(),
      health: pick(HEALTH),
      job: pick(['务农', '务工', '个体经营', '退休', '无']),
      note: pick(MEMBER_NOTES)
    }
  }
  // 兄弟姐妹 0-2 个（约 65% 概率有）
  if (rand() < 0.65) {
    const roles = ['哥哥', '姐姐', '妹妹', '弟弟']
    const count = randInt(1, 2)
    for (let i = 0; i < count; i++) {
      members.push({
        role: pick(roles),
        name: `${surname}${gender === '男' ? pick(MALE_NAMES) : pick(FEMALE_NAMES)}`,
        phone: randPhone(),
        health: pick(['健康', '健康', '良好', '无']),
        job: pick(['学生', '学生', '务工', '无']),
        note: ''
      })
    }
  }
  // 祖辈 0-2 个（约 40% 概率）
  if (rand() < 0.4) {
    members.push({
      role: '爷爷',
      name: `${surname}${pick(PARENT_GIVEN)}`,
      phone: randPhone(),
      health: pick(['健康', '良好', '高血压', '无']),
      job: '退休',
      note: pick(MEMBER_NOTES)
    })
  }
  if (rand() < 0.3) {
    members.push({
      role: '奶奶',
      name: `${pick(SURNAMES)}${pick(FEMALE_NAMES)}`,
      phone: randPhone(),
      health: pick(['健康', '良好', '冠心病', '无']),
      job: '退休',
      note: pick(MEMBER_NOTES)
    })
  }

  return {
    id: `stu_${++counter}`,
    studentNo: `2024${String(counter).padStart(4, '0')}`,
    name,
    gender,
    class: cls,
    major,
    department,
    // 写法与 constants/dict.js 的 GRADES、设置页「管理年级」保持一致（`2024级`）。
    // 演示学生是 `store.students = students` 直接落进 store 的，不过
    // normalizeStudent，这里写什么就是什么 —— 原先写的 `2024` 会让全新装的
    // 示例数据一打开就被数据体检报成"年级写法不规范"。
    grade: '2024级',
    eduYears: '4',
    joinedAt: '2024-09-01',
    photo: makeAvatar(name, gender),
    birthday,
    nation: pick(NATIONS),
    idCard: randIdCard(birthday),
    politicalStatus: randPolitical(),
    status: randStatus(),
    phone: randPhone(),
    email: `${counter}${pick(['2004', '2005', '2006'])}@stu.edu.cn`,
    qq: randQQ(),
    hometown: `${province}·${city}`,
    homeAddr,
    hukouLocation: `${province}${city}${district}`,
    hukouType: pick(['农业户口', '农业户口', '非农业户口', '城镇户口', '居民户口']),
    dormBuilding: pick(dormBuildings),
    dormRoom: `${randInt(1, 5)}${String(randInt(1, 20)).padStart(2, '0')}`,
    emergencyContact: emergencyName,
    emergencyRelation: parentRelation,
    emergencyPhone: randPhone(),
    family: { count: members.length + 1, members },
    notes: pick(NOTE_POOL)
  }
}

function generateTask() {
  const titles = [
    '提交班级学期工作总结', '组织主题班会', '完成学生谈话记录',
    '更新学生信息台账', '提交奖学金评审材料', '组织安全教育活动',
    '完成心理摸排', '提交就业统计', '组织班级活动', '完成宿舍检查',
    '核对助学金名单', '开展学风建设主题班会', '组织新生入馆教育',
    '收集毕业生就业意向', '安排假期留校学生统计'
  ]
  return {
    id: `task_${++counter}`,
    title: pick(titles),
    duty: pick(['思想引领', '学风建设', '日常管理', '心理健康', '就业创业']),
    source: pick(['学校下发', '学院安排', '自主计划']),
    // 示例任务的截止日期一律相对"今天"：约 1/3 落在近 20 天内（已逾期/将逾期，
    // 供首页预警卡片演示），其余落在今天起 30 天内（未来待办）。不再用 randDate()
    // 随机到今年任意月份——那样生成的示例数据一过半就整屏"逾期 N 天"。
    dueDate: rand() < 0.3 ? relativeDate(-randInt(1, 20)) : relativeDate(randInt(0, 30)),
    priority: pick(['P0', 'P1', 'P1', 'P2']),
    status: pick(['todo', 'todo', 'doing', 'done']),
    notes: ''
  }
}

// 日程（学校活动 / 节假日等，支持跨时间段）
function generateSchedule() {
  return [
    { id: `node_${++counter}`, title: '国庆假期', category: '节假日', startDate: '2026-10-01', endDate: '2026-10-07', notes: '国庆节放假 7 天，10 月 8 日（周四）正常上课' },
    { id: `node_${++counter}`, title: '秋季运动会', category: '学校活动', startDate: '2026-10-15', endDate: '2026-10-16', notes: '田径项目为主，各班组织报名与后勤' },
    { id: `node_${++counter}`, title: '安全教育主题班会', category: '班会', startDate: '2026-10-14', endDate: '2026-10-14', notes: '各班晚自习时间开展' },
    { id: `node_${++counter}`, title: '奖助学金评定', category: '评优', startDate: '2026-10-20', endDate: '2026-10-30', notes: '国家励志奖学金、助学金材料收齐并审核' },
    { id: `node_${++counter}`, title: '学费缴纳截止', category: '缴费', startDate: '2026-10-08', endDate: '2026-10-08', notes: '未缴费学生逐一跟进' },
    { id: `node_${++counter}`, title: '期中考试周', category: '考试', startDate: '2026-11-09', endDate: '2026-11-13', notes: '第 10 周，各学院自主安排考场与监考' },
    { id: `node_${++counter}`, title: '英语四六级考试', category: '考试', startDate: '2026-12-12', endDate: '2026-12-12', notes: 'CET-4 / CET-6，提醒学生打印准考证' },
    { id: `node_${++counter}`, title: '元旦假期', category: '节假日', startDate: '2027-01-01', endDate: '2027-01-03', notes: '假期安全提醒，返校统计' },
    { id: `node_${++counter}`, title: '期末复习周', category: '放假', startDate: '2027-01-11', endDate: '2027-01-22', notes: '第 20-21 周，停课复习' },
    { id: `node_${++counter}`, title: '寒假开始', category: '放假', startDate: '2027-01-25', endDate: '2027-01-25', notes: '离校登记，宿舍安全检查' }
  ]
}

/** @param {any[]} students */
function generateTalk(students) {
  const student = pick(students)
  const [topic, content] = pick(TALK_TOPICS)
  return {
    id: `talk_${++counter}`,
    date: relativeDate(-randInt(5, 30)),
    studentId: student?.id || '',
    studentName: student?.name || '未指定',
    way: pick(['面谈', '电话', '线上']),
    topic,
    content,
    assessment: pick(['情况良好，无需特别干预', '需要持续关注', '已基本稳定，继续观察']),
    measures: pick(['定期回访', '联系家长沟通', '转介学院心理老师', '安排学业帮扶', '']),
    followUp: rand() > 0.7,
    followUpDate: '',
    followUpDone: false
  }
}

// 集合划分与 source=demo 状态判断已移到文件顶部导入的 demoState。

/**
 * 生成完整演示数据（增强版）
 * 生成逼真的数据，让仪表盘和预警引擎产生有趣的结果
 * @param {any} store - appStore 实例
 * @param {{studentCount?:number, seed?:number, classCount?:number, classNames?:string[]}} [options]
 *   studentCount：学生数量（默认 400，即 10 个班每班 40 人）；
 *   seed：随机种子，不传就用 DEMO_SEED（每次都生成同一份数据）；
 *   classCount：班级数量（默认 8，上限 8）。班委端单班演示传 1；
 *   classNames：覆盖班级名（按顺序取前 N 个），班委端传工作区班级名。
 *   默认参数下的输出与旧版逐字节一致 —— 随机序列的消费顺序没有改动。
 */
export function generateDemoData(store, options = {}) {
  const { studentCount = 400, seed = DEMO_SEED, classCount = 10, classNames: customClassNames = [] } = options
  rand = mulberry32(seed)
  counter = 0
  usedNames.clear()

  // 默认演示规模：400 人 · 10 个班级（前 5 学院 × 2 班，每班 40 人）
  // 先按旧口径构建全表再截取：默认 classCount=8 时随机序列与旧版完全一致。
  const comboTable = DEPT_MAJORS
    .flatMap(([dept, majors]) => (
      CLASSES.map(c => ({ dept, major: pick(majors), cls: `24${/** @type {any} */ (DEPT_SHORT)[dept]}${c}` }))
    ))
  const requestedCount = Math.max(1, Math.min(comboTable.length, Math.floor(Number(classCount) || 1)))
  const nameOverrides = (Array.isArray(customClassNames) ? customClassNames : [])
    .map(n => String(n || '').trim())
    .filter(Boolean)
  const classCombos = comboTable
    .slice(0, requestedCount)
    .map((combo, i) => (nameOverrides[i] ? { ...combo, cls: nameOverrides[i] } : combo))
  const students = Array.from({ length: studentCount }, (_, i) => generateStudent(classCombos[i % classCombos.length]))
  store.students = students
  const classNames = [...new Set(students.map(s => s.class))]
  /** @param {number} i @returns {Record<string, any>} */
  const demoStudentAt = (i) => students[((i % students.length) + students.length) % students.length] || {}
  const curTerm = currentTermRule()

  // 任务：包含一些逾期的
  const tasks = Array.from({ length: 15 }, () => generateTask())
  // 让前 3 个任务逾期
  tasks[0].dueDate = relativeDate(-15); tasks[0].status = 'todo'
  tasks[1].dueDate = relativeDate(-5); tasks[1].status = 'doing'
  tasks[2].dueDate = relativeDate(-2); tasks[2].status = 'todo'
  for (const status of Object.keys(STATUS_TXT)) {
    if (tasks.some(t => t.status === status)) continue
    const t = generateTask()
    t.status = status
    t.dueDate = status === 'done' ? relativeDate(-randInt(3, 20)) : relativeDate(randInt(1, 20))
    tasks.push(t)
  }
  store.tasks = tasks

  // 日程：学校活动 / 节假日（含跨时间段）
  store.node = generateSchedule()

  // 宿舍：男女分楼，按「性别 + 班级」每 4 人一间（同班优先，尽量不混宿），
  // 余数跨班凑间（少量混宿）；含性别标识、宿舍长、文明宿舍荣誉、床位、
  // 卫生检查时间线与安全记录（舍友矛盾带涉及同学）
  /** @type {Record<string, string[]>} */
  const DORM_BUILDINGS = {
    '男': ['1号楼', '2号楼', '3号楼'],
    '女': ['4号楼', '5号楼', '6号楼']
  }
  /** @type {any[]} */
  const dormRecords = []
  for (const gender of ['男', '女']) {
    const buildings = DORM_BUILDINGS[gender]
    /** @type {Record<string, any>} */
    const byClass = {}
    for (const s of students) {
      if ((s.gender === '女' ? '女' : '男') !== gender) continue
      ;(byClass[s.class] ||= []).push(s)
    }
    const mixedPool = []
    let bi = 0
    const roomCounters = buildings.map(() => 1)
    const nextRoom = () => {
      const building = buildings[bi]
      const room = `${bi + 1}${String(roomCounters[bi]).padStart(2, '0')}`
      roomCounters[bi]++
      bi = (bi + 1) % buildings.length
      return { building, room }
    }
    const makeRoom = (/** @type {any[]} */ mates) => {
      const { building, room } = nextRoom()
      mates.forEach((/** @type {any} */ m) => { m.dormBuilding = building; m.dormRoom = room })
      // 卫生检查历史：1-3 次，档位 优/良/差，按日期升序
      const cleans = []
      for (let k = 0; k < randInt(1, 3); k++) {
        // 档位池按 优3 : 良2 : 差1 加权，值取 DORM_CHECK_LEVELS（单字，不是"优秀/良好"）
        cleans.push({ date: relativeDate(-randInt(8, 45)), level: pick([0, 0, 0, 1, 1, 2].map(i => DORM_CHECK_LEVELS[i])) })
      }
      cleans.sort((a, b) => String(a.date).localeCompare(String(b.date)))
      // 安全记录：违禁电器 / 舍友矛盾（均细化到涉及同学，可填备注）
      const safety = []
      if (rand() < 0.3) {
        safety.push({
          type: '违禁电器',
          studentName: pick(mates).name,
          date: relativeDate(-randInt(5, 60)),
          desc: pick(['发现电煮锅', '违规使用电热毯', '宿舍存放大功率电器', '私拉电线']),
          note: '',
          status: pick(['已整改', '已整改', '处理中'])
        })
      }
      if (rand() < 0.2) {
        safety.push({
          type: '舍友矛盾',
          studentName: pick(mates).name,
          date: relativeDate(-randInt(5, 60)),
          desc: pick(['作息冲突引发争执', '生活习惯摩擦', '值日分工争议', '带外人留宿纠纷']),
          note: '',
          status: pick(['已调解', '已调解', '跟进中'])
        })
      }
      // 文明宿舍：约 20% 宿舍获得
      const honor = rand() < 0.2
        ? { title: '文明宿舍', date: relativeDate(-randInt(10, 120)) }
        : null
      dormRecords.push({
        id: `dorm_${++counter}`,
        building,
        room,
        gender,
        members: mates.map((/** @type {any} */ m) => m.name).join('、'),
        beds: mates.map((/** @type {any} */ m, /** @type {any} */ i) => `${i + 1}号床`),
        leader: mates[0].name,
        cleans,
        safety,
        honor,
        capacity: DORM_CAPACITY,
        date: cleans.length ? cleans[cleans.length - 1].date : relativeDate(-1),
        issues: '',
        status: '正常'
      })
    }
    // 同班 DORM_CAPACITY 人一间；余数进混宿池
    for (const cls of Object.keys(byClass)) {
      const group = byClass[cls]
      for (let i = 0; i < group.length; i += DORM_CAPACITY) {
        const mates = group.slice(i, i + DORM_CAPACITY)
        if (mates.length === DORM_CAPACITY) makeRoom(mates)
        else mixedPool.push(...mates)
      }
    }
    // 混宿池凑 DORM_CAPACITY 人（少量跨班宿舍）
    for (let i = 0; i < mixedPool.length; i += DORM_CAPACITY) {
      makeRoom(mixedPool.slice(i, i + DORM_CAPACITY))
    }
  }
  store.dorm = dormRecords

  // 假期动向：按假期分类，离校（去向/到家情况/交通工具/家庭地址）与留校（理由/时间）
  const holidays = ['国庆假期', '国庆假期', '国庆假期', '寒假', '暑假', '五一假期']
  store.leave = students.filter(() => rand() < 0.45).map(s => {
    const holiday = pick(holidays)
    const stay = rand() < 0.2
    if (stay) {
      return {
        id: `leave_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        holiday,
        status: '留校',
        leaveDate: '',
        returnDate: '',
        destination: '',
        transport: '',
        homeAddress: '',
        arriveHome: '',
        arriveTime: '',
        stayReason: pick(['备考研究生', '参加学科竞赛集训', '勤工俭学', '家远往返不便', '跟导师做项目', '准备补考']),
        stayPeriod: pick(['10.1-10.7', '10.1-10.3', '10.4-10.7', '假期全程']),
        parentKnown: rand() > 0.15,
        notes: ''
      }
    }
    return {
      id: `leave_${++counter}`,
      studentId: s.id,
      studentName: s.name,
      holiday,
      status: '离校',
      leaveDate: relativeDate(-randInt(0, 2)),
      returnDate: relativeDate(randInt(3, 7)),
      destination: pick(['云南昆明', '云南曲靖', '云南宣威', '四川成都', '贵州贵阳', '湖南长沙', '广西南宁', '广东广州', '陕西西安']),
      transport: pick(['高铁', '高铁', '火车', '飞机', '汽车', '自驾']),
      homeAddress: pick(['云南省昆明市五华区', '云南省曲靖市麒麟区', '云南省宣威市城区', '四川省成都市武侯区', '贵州省贵阳市南明区', '湖南省长沙市岳麓区']),
      arriveHome: pick(['是', '是', '是', '否', '待定']),
      arriveTime: pick(['当天 18:30', '当天 20:00', '次日 09:00', '当天 14:20']),
      stayReason: '',
      stayPeriod: '',
      parentKnown: rand() > 0.15,
      notes: ''
    }
  })
  // 演示数据不只追求“有记录”，还要让筛选和统计看到完整类型：
  // 假期、离校/留校、交通方式和到家状态各至少出现一次。
  LEAVE_HOLIDAYS.forEach((holiday, i) => {
    const s = demoStudentAt(i + 2)
    store.leave.push({
      id: `leave_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      holiday,
      status: LEAVE_STATUS[0],
      leaveDate: relativeDate(-randInt(0, 2)),
      returnDate: relativeDate(randInt(3, 7)),
      destination: pick(['云南昆明', '河北石家庄', '四川成都', '北京', '天津', '山东济南']),
      transport: LEAVE_TRANSPORTS[i % LEAVE_TRANSPORTS.length],
      homeAddress: pick(['云南省昆明市五华区', '河北省石家庄市长安区', '四川省成都市武侯区']),
      arriveHome: LEAVE_ARRIVE[i % LEAVE_ARRIVE.length],
      arriveTime: pick(['当天 18:30', '当天 20:00', '次日 09:00']),
      stayReason: '',
      stayPeriod: '',
      parentKnown: true,
      notes: ''
    })
  })
  {
    const s = demoStudentAt(1)
    store.leave.push({
      id: `leave_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      holiday: LEAVE_HOLIDAYS[1],
      status: LEAVE_STATUS[1],
      leaveDate: '',
      returnDate: '',
      destination: '',
      transport: '',
      homeAddress: '',
      arriveHome: '',
      arriveTime: '',
      stayReason: '备考研修',
      stayPeriod: '假期全程',
      parentKnown: true,
      notes: ''
    })
  }

  // 家长联系
  store.pcontact = students.filter(() => rand() < 0.3).map(s => ({
    id: `pct_${++counter}`,
    studentId: s.id,
    studentName: s.name,
    date: relativeDate(-randInt(1, 30)),
    way: pick(['电话', '微信', '电话', '家访', '家长会']),
    topic: pick(['在校表现反馈', '请假确认', '学业情况沟通', '生活费问题', '假期安排']),
    content: `就 ${pick(['近期学习成绩波动', '假期离校安排', '宿舍生活习惯', '手机使用情况', '健康情况'])} 与家长进行了沟通。`,
    feedback: pick(['家长表示会配合学校工作', '家长已了解情况', '家长希望多关注学生', '家长反映学生近期睡眠不足']),
    result: pick(['已联系', '已解决', '待跟进', '已联系']),
    notes: ''
  }))
  PCONTACT_WAYS.forEach((way, i) => {
    if (store.pcontact.some((/** @type {any} */ r) => r.way === way)) return
    const s = demoStudentAt(i + 4)
    store.pcontact.push({
      id: `pct_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      date: relativeDate(-randInt(1, 20)),
      way,
      topic: '在校表现反馈',
      content: '与家长沟通近期学习、生活与假期安排。',
      feedback: '家长已了解情况，愿意配合学校。',
      result: PCONTACT_RESULTS[i % PCONTACT_RESULTS.length],
      notes: ''
    })
  })
  PCONTACT_RESULTS.forEach((result, i) => {
    if (store.pcontact.some((/** @type {any} */ r) => r.result === result)) return
    const s = demoStudentAt(i + 9)
    store.pcontact.push({
      id: `pct_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      date: relativeDate(-randInt(1, 20)),
      way: PCONTACT_WAYS[i % PCONTACT_WAYS.length],
      topic: '假期安排',
      content: '确认学生假期去向和返校时间。',
      feedback: '已记录家长反馈。',
      result,
      notes: ''
    })
  })

  // 校外住宿（记录制）：一名学生可有多段「外出 → 返回 → 再外出」，
  // 每段一条记录；当前住宿中的段 endDate 留空（界面推导为「住宿中」）。
  store.stay = []
  const STAY_ADDRS = ['学校东门附近小区', '学府路 88 号院', '师大家属区', '阳光花园 3 栋', '翰林苑 6 栋', '大学城公寓 2 栋']
  const STAY_REASONS = ['父母陪读', '身体原因需单独居住', '考研备考', '实习方便', '勤工俭学', '家中老人需要照顾']
  const addDays = (/** @type {any} */ dateStr, /** @type {any} */ n) => {
    const d = new Date(dateStr)
    d.setDate(d.getDate() + n)
    return toDateStr(d)
  }
  students.filter(() => rand() < 0.2).forEach(s => {
    const segs = randInt(1, 3)
    for (let i = 0; i < segs; i++) {
      const isLast = i === segs - 1
      const ongoing = isLast && rand() < 0.55
      // 段从旧到新：第 i 段外出日距今约 (220 - i*90) 天（越新的段越接近今天）
      const start = relativeDate(-(220 - i * 90) - randInt(0, 60))
      const dur = randInt(30, 90)
      store.stay.push({
        id: `stay_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        address: pick(STAY_ADDRS),
        emergencyContact: s.emergencyContact || '家长',
        emergencyPhone: s.emergencyPhone || '',
        startDate: start,
        endDate: ongoing ? '' : addDays(start, dur),
        reason: pick(STAY_REASONS),
        notes: ''
      })
    }
  })

  // 记过处分：部分学生 1-2 条记录，含「改过报告」上交情况
  const discReasons = ['考试作弊', '打架斗殴', '旷课累计达 20 学时', '宿舍违规使用电器', '酗酒滋事', '学术不端']
  // 处分类型的抽样池：下标 0（警告）出现两次 = 加权，其余各一次。
  // 值一律取 DISCIPLINE_TYPES —— 演示数据里出现一个下拉选不出来的处分等级，
  // 用户打开这条记录再保存就会被静默改成别的。
  const DISC_POOL = [0, 0, 1, 2, 3, 4].map(i => DISCIPLINE_TYPES[i])
  store.discipline = []
  students.filter(() => rand() < 0.08).forEach(s => {
    const n = randInt(1, 2)
    for (let i = 0; i < n; i++) {
      const type = pick(DISC_POOL)
      const reason = pick(discReasons)
      store.discipline.push({
        id: `disc_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        type,
        date: relativeDate(-randInt(20, 200) - i * 100),
        reason,
        description: `${s.name} ${reason}，依据校规校纪给予${type}处理。`,
        measures: pick(['已谈话教育并责令改正', '通报批评并责令写出检查', '取消本学期评优资格', '通知家长到校沟通']),
        // 两份都从常量里抽（下标重复 = 加权）。处分状态的「已到期」正是
        // 档案抽屉原先漏掉的那一项：抽屉里选不出来，用户一保存就把它改没了。
        status: pick([0, 0, 1, 2].map(i => DISCIPLINE_STATUS[i])),
        reportStatus: pick([0, 1, 2, 3, 2].map(i => DISCIPLINE_REFLECTION[i])),
        notes: ''
      })
    }
  })
  DISCIPLINE_TYPES.forEach((type, i) => {
    if (store.discipline.some((/** @type {any} */ r) => r.type === type)) return
    const s = demoStudentAt(i + 3)
    const reason = discReasons[i % discReasons.length]
    store.discipline.push({
      id: `disc_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type,
      date: relativeDate(-randInt(20, 180)),
      reason,
      description: `${s.name || '学生'} ${reason}，依据校规校纪给予${type}处理。`,
      measures: '已谈话教育并责令改正',
      status: DISCIPLINE_STATUS[i % DISCIPLINE_STATUS.length],
      reportStatus: DISCIPLINE_REFLECTION[i % DISCIPLINE_REFLECTION.length],
      notes: ''
    })
  })
  DISCIPLINE_STATUS.forEach((status, i) => {
    if (store.discipline.some((/** @type {any} */ r) => r.status === status)) return
    const s = demoStudentAt(i + 10)
    store.discipline.push({
      id: `disc_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type: DISCIPLINE_TYPES[i % DISCIPLINE_TYPES.length],
      date: relativeDate(-randInt(20, 180)),
      reason: '演示处分状态记录',
      description: '用于演示不同处分状态的记录。',
      measures: '按处分决定执行并跟踪教育',
      status,
      reportStatus: DISCIPLINE_REFLECTION[i % DISCIPLINE_REFLECTION.length],
      notes: ''
    })
  })
  DISCIPLINE_REFLECTION.forEach((reportStatus, i) => {
    if (store.discipline.some((/** @type {any} */ r) => r.reportStatus === reportStatus)) return
    const s = demoStudentAt(i + 16)
    store.discipline.push({
      id: `disc_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type: DISCIPLINE_TYPES[i % DISCIPLINE_TYPES.length],
      date: relativeDate(-randInt(20, 180)),
      reason: '演示改过报告状态记录',
      description: '用于演示不同改过报告状态的记录。',
      measures: '按改过报告要求跟进',
      status: DISCIPLINE_STATUS[i % DISCIPLINE_STATUS.length],
      reportStatus,
      notes: ''
    })
  })

  // 谈话：数量随学生数增长（约一半学生被谈过），包含回访和心理/家庭关键词
  /** @type {any[]} */
  const talks = []
  const talkCount = Math.max(20, Math.round(studentCount * 0.5))
  for (let i = 0; i < talkCount; i++) {
    const t = generateTalk(students)
    // 让部分谈话有回访逾期
    if (i % 7 === 0) {
      t.followUp = true
      t.followUpDate = relativeDate(-3)
      t.followUpDone = false
    }
    // 心理关键词
    if (i % 11 === 0) {
      t.topic = '心理状态跟进'
      t.content = '学生反映近期焦虑情绪较重，有失眠情况，已建议规律作息并联系心理中心。'
      t.assessment = '需要持续关注'
      t.measures = '转介学院心理老师'
    }
    // 家庭关键词
    if (i % 13 === 0) {
      t.topic = '家庭情况了解'
      t.content = '了解到学生家庭经济困难，已协助申请国家助学金。'
    }
    talks.push(t)
  }
  TALK_WAYS.forEach((way, i) => {
    if (talks.some((/** @type {any} */ t) => t.way === way)) return
    const t = /** @type {any} */ (generateTalk(students))
    t.way = way
    t.topic = '日常沟通'
    t.content = '了解近期学习生活情况，记录当前状态与后续安排。'
    t.notes = `覆盖谈话方式 ${i + 1}`
    talks.push(t)
  })
  store.talks = talks

  // 考勤：精确到每一节课，需依赖下方课表数据，故生成逻辑后移到课表生成之后

  // 重点学生：约 10%，不超过 12 人，理由具体化
  const focusCount = Math.min(12, Math.max(4, Math.round(studentCount * 0.1)))
  store.focus = students.slice(0, focusCount).map((s, i) => {
    const category = pick(['心理', '学业', '经济', '行为'])
    /** @type {Record<string, string>} */
    const reasonMap = {
      心理: '近期情绪波动明显，多次心理咨询记录',
      学业: '多门课程不及格，学习动力不足',
      经济: '家庭经济困难，靠勤工俭学维持',
      行为: '多次迟到缺勤，需规范纪律'
    }
    return {
      id: `focus_${++counter}`,
      studentId: s.id, studentName: s.name,
      studentNumber: s.studentNo,
      category,
      level: i < 2 ? 'L1' : pick(['L2', 'L3']),
      reason: reasonMap[category],
      // 键是 `measures`（复数）：栏目页表单、档案抽屉、AI 写的都是它。
      // 这里原先写 `measure` —— 于是档案抽屉里"措施"一栏对演示数据永远是空的，
      // 在档案里重新保存一次还会多出一个 measures 键，同一件事留下两个字段。
      measures: i < 2 ? '每周谈话一次并记录反馈' : '每月跟进并联系家长',
      // 关注日期：档案抽屉按 date 排序/显示，原先演示数据没有这个字段，
      // 档案里的关注记录日期永远是空的（栏目页那时也没有这个输入框，两处一起补）
      date: relativeDate(-randInt(3, 45)),
      tags: [category],
      notes: ''
    }
  })
  FOCUS_CATEGORIES.forEach((category, i) => {
    if (store.focus.some((/** @type {any} */ r) => r.category === category)) return
    const s = demoStudentAt(i + focusCount)
    store.focus.push({
      id: `focus_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      studentNumber: s.studentNo || '',
      category,
      level: 'L3',
      reason: `演示数据：${category}类关注学生，需持续跟进。`,
      measures: '每月跟进一次并记录反馈',
      date: relativeDate(-randInt(3, 45)),
      tags: [category],
      notes: ''
    })
  })

  // 心理摸排：心情晴雨表，全员按周摸排（最近 8 周，每人每周一条）
  store.psych = []
  const PSYCH_WEEKS = 8
  const weekCursor = new Date()
  weekCursor.setDate(weekCursor.getDate() - ((weekCursor.getDay() + 6) % 7)) // 本周一
  for (let w = 0; w < PSYCH_WEEKS; w++) {
    const weekStart = new Date(weekCursor)
    weekStart.setDate(weekCursor.getDate() - 7 * w)
    students.forEach((s) => {
      const r = rand()
      const mood = PSYCH_MOODS[r < 0.5 ? 0 : (r < 0.75 ? 1 : (r < 0.92 ? 2 : 3))]
      let riskLevel = PSYCH_RISK_LEVELS[3]
      if (mood === '雨') riskLevel = rand() < 0.3 ? PSYCH_RISK_LEVELS[0] : PSYCH_RISK_LEVELS[1]
      else if (mood === '阴') riskLevel = rand() < 0.3 ? PSYCH_RISK_LEVELS[1] : PSYCH_RISK_LEVELS[2]
      else if (mood === '多云') riskLevel = rand() < 0.2 ? PSYCH_RISK_LEVELS[2] : PSYCH_RISK_LEVELS[3]
      const dayOffset = randInt(0, 6)
      const date = toDateStr(new Date(weekStart.getTime() + dayOffset * 86400000))
      store.psych.push({
        id: `psych_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        studentNumber: s.studentNo,
        mood,
        riskLevel,
        scale: riskLevel === '正常' ? '' : pick(['SCL-90', 'SDS', 'SAS']),
        score: riskLevel === '正常' ? 0 : randInt(40, 280),
        assessment: riskLevel === '正常' ? '' : (riskLevel === '高危' ? '需重点关注并转介咨询中心' : '需持续观察'),
        intervention: riskLevel === '正常' ? '' : '每周随访，必要时联系家长',
        relieved: false,
        date,
        notes: ''
      })
    })
  }

  // 学业预警：按学校制度（黄色=一学期必修课不及格 5~10 学分；红色=≥10 学分），
  // 按学期预警，一名学生可能多学期被预警（时间线素材）
  const warnCount = Math.min(12, Math.max(3, Math.round(studentCount * 0.1)))
  // 学期名一律取自 dates.js 的 TERM_OPTIONS（`第一/第二学期` 那套）。
  // 这里以前自己写了一份 `秋季/春季学期`，于是**同一所学校同一个学期**在
  // 学业预警里叫「2025-2026学年春季学期」、在成绩里叫「2025-2026学年第二学期」
  // —— 三套命名并存（第三套见 Timetable 的兜底 `2025-2026学年`）。统一到
  // dates.js 这一套，与成绩、与表单 placeholder 一致。
  const SEMESTERS = TERM_OPTIONS.slice(0, 4)
  store.warnhelp = []
  students.slice(5, 5 + warnCount).forEach((s, i) => {
    const n = randInt(1, 2)
    for (let j = 0; j < n; j++) {
      const failCredits = rand() < 0.45 ? randInt(5, 9) : randInt(10, 16)
      store.warnhelp.push({
        id: `warn_${++counter}`,
        studentId: s.id, studentName: s.name,
        studentNumber: s.studentNo,
        semester: SEMESTERS[SEMESTERS.length - 1 - j],
        failCredits,
        date: relativeDate(-randInt(5, 30) - j * 120),
        reason: `一学期必修课不及格 ${failCredits} 学分`,
        // 预警类型：预警面板的文案是「XX 学业预警中（成绩预警）」这种，家长联系/档案
        // 也按它分类。原先演示数据不填，于是面板上出现的是「学业预警中（）」——
        // 括号里空着。它的可选项在 constants/status.js 的 WARNHELP_TYPES。
        warnType: pick(WARNHELP_TYPES),
        measures: pick(['安排补考辅导', '约谈并制定学习计划', '联系家长共同督促', '安排学习帮扶小组']),
        status: i % 3 === 0 ? '预警中' : pick(['已帮扶', '已解除']),
        notes: ''
      })
    }
  })
  WARNHELP_TYPES.forEach((warnType, i) => {
    if (store.warnhelp.some((/** @type {any} */ r) => r.warnType === warnType)) return
    const s = demoStudentAt(i + 8)
    const failCredits = i % 2 ? 10 : 5
    store.warnhelp.push({
      id: `warn_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      studentNumber: s.studentNo || '',
      semester: SEMESTERS[SEMESTERS.length - 1],
      failCredits,
      date: relativeDate(-randInt(5, 30)),
      reason: `一学期必修课不及格 ${failCredits} 学分`,
      warnType,
      measures: '约谈并制定学习计划',
      status: WARNHELP_STATUS[i % WARNHELP_STATUS.length],
      notes: ''
    })
  })
  WARNHELP_STATUS.forEach((status, i) => {
    if (store.warnhelp.some((/** @type {any} */ r) => r.status === status)) return
    const s = demoStudentAt(i + 12)
    store.warnhelp.push({
      id: `warn_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      studentNumber: s.studentNo || '',
      semester: SEMESTERS[SEMESTERS.length - 1],
      failCredits: 5,
      date: relativeDate(-randInt(5, 30)),
      reason: '一学期必修课不及格 5 学分',
      warnType: WARNHELP_TYPES[i % WARNHELP_TYPES.length],
      measures: '持续跟进学习情况',
      status,
      notes: ''
    })
  })

  // 成绩：全部学生 × 4 个学期，每学期开设 5 门不同课程（每门课只在一个学期开、只考一次）
  // 规则（学校制度）：必修课正考30分以上可补考一次；限选课可补考一次；任选课与实验/实习/课设/毕设不补考；
  //   必修30分以下或补考后仍不及格→重修；重修后仍不及格→继续重修直到及格；及格后可申请刷分重修。
  // 示例分布：92% 一次通过；不及格者约 85% 补考一次通过；仅极少数需重修/刷分。
  /** @type {Record<string, any>} */
  const SEM_COURSES = {
    '2024-2025学年第一学期': [
      { name: '高等数学', type: '必修', credit: 5 },
      { name: '大学英语（上）', type: '必修', credit: 3 },
      { name: '思想政治理论', type: '必修', credit: 2.5 },
      { name: '大学计算机基础', type: '必修', credit: 3 },
      { name: '军事理论', type: '必修', credit: 2 }
    ],
    '2024-2025学年第二学期': [
      { name: '线性代数', type: '必修', credit: 2.5 },
      { name: '程序设计基础', type: '必修', credit: 3.5 },
      { name: '大学物理', type: '必修', credit: 4 },
      { name: '工程制图', type: '必修', credit: 3 },
      { name: '中国近现代史纲要', type: '必修', credit: 2.5 }
    ],
    '2025-2026学年第一学期': [
      { name: '概率论与数理统计', type: '必修', credit: 3 },
      { name: '数据结构', type: '必修', credit: 4 },
      { name: '电路分析', type: '必修', credit: 3.5 },
      { name: '大学英语（下）', type: '必修', credit: 3 },
      { name: '马克思主义基本原理', type: '必修', credit: 3 }
    ],
    '2025-2026学年第二学期': [
      { name: '自动控制原理', type: '必修', credit: 4 },
      { name: '机械设计基础', type: '必修', credit: 3.5 },
      { name: '数字电子技术', type: '必修', credit: 3.5 },
      { name: '体育', type: '必修', credit: 1 },
      { name: '毛泽东思想和中国特色社会主义理论体系概论', type: '必修', credit: 3 }
    ]
  }
  const SCORE_SEMS = Object.keys(SEM_COURSES)
  const courseByKey = new Map()
  store.courses = []
  /**
   * @param {any} name
   * @param {any} term
   * @param {any} credit
   */
  function ensureDemoCourse(name, term, credit) {
    const key = `${term}\u0001${normalizeCourseName(name)}`
    if (courseByKey.has(key)) return courseByKey.get(key)
    const course = {
      id: courseIdFor({ name, term }),
      name,
      code: '',
      term,
      classNames: [...classNames],
      credit,
      assessmentMethod: '闭卷考试',
      gradeMode: 'total',
      usualWeight: '',
      finalWeight: '',
      fullScore: 100,
      status: 'active',
      needsReview: false,
      notes: '',
      source: 'demo'
    }
    courseByKey.set(key, course)
    store.courses.push(course)
    return course
  }
  for (const [term, subjects] of Object.entries(SEM_COURSES)) {
    for (const sub of subjects) ensureDemoCourse(sub.name, term, sub.credit)
  }
  /** @type {Record<string, any>} */
  const SCORE_SEM_DATES = {
    '2024-2025学年第一学期': { exam: '2025-01-12', makeup: '2025-02-23', retake: '2025-03-28' },
    '2024-2025学年第二学期': { exam: '2025-06-29', makeup: '2025-07-20', retake: '2025-08-15' },
    '2025-2026学年第一学期': { exam: '2026-01-11', makeup: '2026-02-22', retake: '2026-03-27' },
    '2025-2026学年第二学期': { exam: '2026-06-28', makeup: '2026-07-19', retake: '2026-08-16' }
  }
  store.scores = []
  for (const s of students) {
    for (const sem of SCORE_SEMS) {
      const d = SCORE_SEM_DATES[sem]
      for (const sub of SEM_COURSES[sem]) {
        const course = ensureDemoCourse(sub.name, sem, sub.credit)
        const firstScore = rand() > 0.08 ? randInt(60, 98) : randInt(40, 58)
        const recs = [{
          id: `score_${++counter}`, studentId: s.id, studentName: s.name, subject: sub.name,
          type: sub.type, credit: sub.credit, courseId: course.id,
          score: String(firstScore), fullScore: '100', examName: `${sem}期末`, examType: '首考',
          status: firstScore >= 60 ? '已通过' : '不及格', date: d.exam
        }]
        if (firstScore < 60) {
          const canMakeup = (sub.type === '必修' && firstScore >= 30) || sub.type === '限选'
          let cur = firstScore
          if (canMakeup) {
            cur = rand() < 0.85 ? randInt(60, 92) : randInt(45, 58)
            recs.push({
              id: `score_${++counter}`, studentId: s.id, studentName: s.name, subject: sub.name,
              type: sub.type, credit: sub.credit, courseId: course.id,
              score: String(cur), fullScore: '100', examName: `${sem}补考`, examType: '补考',
              status: cur >= 60 ? '已通过' : '不及格', date: d.makeup
            })
          }
          if (cur < 60) {
            // 仅一次重修机会：通过则记录成绩；仍未通过则直接标记「重修中」
            // （下轮学期继续，时间线保持 首考→补考→重修 三轮，避免同一门课记录堆积）
            const pass = rand() < 0.8
            cur = pass ? randInt(60, 92) : randInt(45, 58)
            recs.push({
              id: `score_${++counter}`, studentId: s.id, studentName: s.name, subject: sub.name,
              type: sub.type, credit: sub.credit, courseId: course.id,
              score: pass ? String(cur) : '', fullScore: '100',
              examName: `${sem}重修`, examType: '重修',
              status: pass ? '已通过' : '重修中', date: d.retake
            })
          }
        } else if (rand() < 0.02) {
          // 已及格但对成绩不满意 → 刷分重修（极少数）
          const rs = randInt(85, 98)
          recs.push({
            id: `score_${++counter}`, studentId: s.id, studentName: s.name, subject: sub.name,
            type: sub.type, credit: sub.credit, courseId: course.id,
            score: String(rs), fullScore: '100', examName: `${sem}重修`, examType: '重修',
            status: '已通过', date: d.retake
          })
        }
        store.scores.push(...recs)
      }
    }
  }

  // 至少一门课用分项制，确保课程视图、AI 和档案能看到平时/期末/总评的完整形态。
  const componentCourse = store.courses.find((/** @type {any} */ c) => c.name === '数据结构' && c.term === '2025-2026学年第一学期')
  if (componentCourse) {
    componentCourse.gradeMode = 'components'
    componentCourse.usualWeight = 40
    componentCourse.finalWeight = 60
    for (const rec of store.scores) {
      if (rec.courseId !== componentCourse.id) continue
      const base = Number(rec.score)
      if (!Number.isFinite(base)) continue
      rec.usualScore = Math.max(0, Math.min(100, base + 2))
      rec.finalScore = Math.max(0, Math.min(100, base - 1))
      rec.autoScore = roundScore1(computeCourseTotal({
        gradeMode: 'components',
        usualWeight: 40,
        finalWeight: 60,
        usualScore: rec.usualScore,
        finalScore: rec.finalScore
      }))
      rec.score = rec.autoScore
      rec.scoreMode = 'auto'
    }
  }

  // 综测成绩：每名学生 1-4 个学期的综合素质测评（满分 100 = 六项分项之和，与学业 4 学期对齐）
  const TERMS = TERM_OPTIONS.slice(0, 4)
  store.zongce = []
  for (const s of students) {
    const termCount = rand() > 0.25 ? 3 : rand() > 0.5 ? 2 : 1
    for (let i = 0; i < termCount; i++) {
      const moral = randInt(13, 19)     // 思想品德 max 20
      const academic = randInt(24, 34)  // 学业水平 max 35
      const physical = randInt(9, 14)   // 体育健康 max 15
      const aesthetic = randInt(6, 9)   // 美育素养 max 10
      const labor = randInt(6, 9)       // 劳动实践 max 10
      const innovation = randInt(6, 9)  // 创新实践 max 10
      const total = moral + academic + physical + aesthetic + labor + innovation
      store.zongce.push({
        id: `zc_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        term: TERMS[i],
        total,
        grade: total >= 85 ? '优秀' : total >= 75 ? '良好' : total >= 60 ? '合格' : '不合格',
        rank: randInt(1, Math.max(1, Math.round(students.length * 0.8))),
        moral, academic, physical, aesthetic, labor, innovation,
        notes: ''
      })
    }
  }
  const zongceSamples = [
    { moral: 18, academic: 34, physical: 14, aesthetic: 9, labor: 8, innovation: 5, grade: ZONGCE_GRADES[0] },
    { moral: 16, academic: 30, physical: 12, aesthetic: 8, labor: 7, innovation: 5, grade: ZONGCE_GRADES[1] },
    { moral: 14, academic: 24, physical: 9, aesthetic: 6, labor: 6, innovation: 6, grade: ZONGCE_GRADES[2] },
    { moral: 10, academic: 19, physical: 8, aesthetic: 5, labor: 6, innovation: 7, grade: ZONGCE_GRADES[3] }
  ]
  zongceSamples.forEach((sample, i) => {
    const target = store.zongce.find((/** @type {any} */ r) => r.studentId === students[i]?.id) || store.zongce[i]
    if (!target) return
    target.moral = sample.moral
    target.academic = sample.academic
    target.physical = sample.physical
    target.aesthetic = sample.aesthetic
    target.labor = sample.labor
    target.innovation = sample.innovation
    target.total = sample.moral + sample.academic + sample.physical + sample.aesthetic + sample.labor + sample.innovation
    target.grade = sample.grade
    target.notes = ''
  })

  // 课表：为每个班级生成一张示例课表（档案基础信息与课表管理页共用）
  const TTEACHERS = ['张建国', '李慧敏', '王卫东', '刘春生', '陈志强', '杨文军', '赵淑芬', '孙国华']
  /** @type {Record<string, number>} */
  const TT_CREDITS = {
    高等数学: 4, 程序设计: 3, 大学英语: 3, 线性代数: 2.5, 数据结构: 4,
    大学体育: 1, 思想政治理论: 2, 计算机网络: 3, 数据库原理: 3,
    操作系统: 3, 创新创业实践: 1, 形势与政策: 1, 自习辅导: 0
  }
  // 写成**元组**：[星期, 节次, 课程, 地点] —— 星/节是数字，后两项是文字。
  // 不写时它被推成 `Array<Array<string|number>>`，下面 `day * 7 + period` 就会报
  // 「算术运算的操作数不能是 string|number」（运行期其实一直是数字，是类型太宽）。
  /** @type {Array<[number, number, string, string]>} */
  const TTEMPLATE = [
    [1, 1, '高等数学', '数学楼A101'], [1, 3, '程序设计', '实验楼C201'],
    [2, 1, '大学英语', '外语楼B302'], [2, 5, '线性代数', '数学楼A102'],
    [3, 3, '数据结构', '实验楼C203'], [3, 7, '大学体育', '体育馆'],
    [4, 1, '思想政治理论', '教学楼A201'], [4, 3, '计算机网络', '实验楼C205'],
    [5, 1, '数据库原理', '实验楼C207'], [5, 5, '操作系统', '实验楼C209'],
    [6, 1, '创新创业实践', '创新创业中心'], [6, 5, '形势与政策', '教学楼B101'],
    [7, 3, '自习辅导', '教学楼A202']
  ]
  store.timetable = []
  classNames.forEach((cls, ci) => {
    for (const [day, period, course, location] of TTEMPLATE) {
      const courseMeta = ensureDemoCourse(course, curTerm.term, TT_CREDITS[course] || '')
      store.timetable.push({
        id: `tt_${++counter}`,
        className: cls,
        dayOfWeek: day,
        period,
        course,
        teacher: TTEACHERS[(day * 7 + period + ci) % TTEACHERS.length],
        location,
        weeks: '每周',
        credit: TT_CREDITS[course] || '',
        courseId: courseMeta.id,
        notes: ''
      })
    }
  })

  // ===== 考勤（精确到每一节课）：默认全员正常上课，只生成异常记录（请假/缺勤/迟到） =====
  /** @type {any[]} */
  const attendance = []
  /** @type {Record<string, string[]>} */
  const ATT_REASONS = {
    请假: ['身体不适，医院就诊', '家中有事，请事假', '亲属病重，回家探望', '参加学科竞赛集训', '生病需卧床休息', '家中突发事务需回家处理'],
    缺勤: ['未到课，已联系家长核实', '未到课，原因待查', '旷课，辅导员已谈话'],
    迟到: ['路上堵车迟到', '睡过头迟到', '校外兼职回来晚了']
  }
  // 约 12% 学生有异常记录，每人 1-3 条，均关联本班真实课表课程
  students.filter(() => rand() < 0.12).forEach((s) => {
    const clsLessons = store.timetable.filter((/** @type {any} */ t) => t.className === s.class)
    if (!clsLessons.length) return
    const n = randInt(1, 3)
    for (let i = 0; i < n; i++) {
      const lesson = pick(clsLessons)
      const type = rand() < 0.65 ? '请假' : (rand() < 0.5 ? '缺勤' : '迟到')
      const d = relativeDate(-randInt(2, 20))
      attendance.push({
        id: `att_${++counter}`,
        studentId: s.id, studentName: s.name,
        type,
        reason: pick(ATT_REASONS[type]),
        startDate: d, endDate: d,
        startPeriod: lesson.period, endPeriod: lesson.period,
        course: lesson.course,
        dayOfWeek: lesson.dayOfWeek,
        className: s.class,
        createdAt: d
      })
    }
  })
  // 前 2 名学生连续缺勤（制造预警素材）：时间段缺勤 4 天
  students.slice(0, 2).forEach((s, idx) => {
    const clsLessons = store.timetable.filter((/** @type {any} */ t) => t.className === s.class)
    const lesson = clsLessons[0] || { period: 3, course: '高等数学' }
    const start = relativeDate(-6)
    attendance.push({
      id: `att_${++counter}`,
      studentId: s.id, studentName: s.name,
      type: '缺勤',
      reason: idx === 0 ? '连续多日未到课，已约谈' : '连续多日未到课，已联系家长',
      startDate: start, endDate: relativeDate(-3),
      startPeriod: lesson.period, endPeriod: lesson.period,
      course: lesson.course,
      className: s.class,
      createdAt: start
    })
  })
  // 本周示例数据：以浏览器当前周为基准，每班多名学生在真实课表格子上请假/缺勤/迟到，
  // 保证班级考勤课表（考勤管理）能看到异常人数、点击可查看名单
  {
    const now = new Date()
    const dow = (now.getDay() + 6) % 7 // 周一=0
    const mon = new Date(now)
    mon.setDate(now.getDate() - dow)
    const WK = [...Array(7)].map((_, i) => {
      const d = new Date(mon)
      d.setDate(mon.getDate() + i)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    })
    classNames.forEach((cls) => {
      const clsStudents = students.filter(s => s.class === cls && s.status === '在读')
      const clsLessons = store.timetable.filter((/** @type {any} */ t) => t.className === cls)
      if (!clsStudents.length || !clsLessons.length) return
      // 每班 2-4 名学生，各自随机 1 节课异常（主要请假）
      const n = randInt(2, 4)
      for (let i = 0; i < n; i++) {
        const s = pick(clsStudents)
        const lesson = pick(clsLessons)
        const type = rand() < 0.7 ? '请假' : (rand() < 0.5 ? '缺勤' : '迟到')
        const date = WK[lesson.dayOfWeek - 1]
        attendance.push({
          id: `att_${++counter}`,
          studentId: s.id, studentName: s.name,
          type,
          reason: pick(ATT_REASONS[type]),
          startDate: date, endDate: date,
          startPeriod: lesson.period, endPeriod: lesson.period,
          course: lesson.course,
          dayOfWeek: lesson.dayOfWeek,
          className: cls,
          createdAt: date
        })
      }
      // 每班再选 1 节课，2-3 名学生同时请假（演示一节课多人请假的名单）
      const lesson = pick(clsLessons)
      const date = WK[lesson.dayOfWeek - 1]
      const m = randInt(2, 3)
      const pool = [...clsStudents].sort(() => rand() - 0.5).slice(0, m)
      pool.forEach((s) => {
        attendance.push({
          id: `att_${++counter}`,
          studentId: s.id, studentName: s.name,
          type: '请假',
          reason: pick(ATT_REASONS['请假']),
          startDate: date, endDate: date,
          startPeriod: lesson.period, endPeriod: lesson.period,
          course: lesson.course,
          dayOfWeek: lesson.dayOfWeek,
          className: cls,
          createdAt: date
        })
      })
    })
  }
  ATTENDANCE_TYPES.forEach((type, i) => {
    if (attendance.some((/** @type {any} */ r) => r.type === type)) return
    const s = demoStudentAt(i + 1)
    const lesson = store.timetable.find((/** @type {any} */ t) => t.className === s.class) || {
      period: 1, course: '高等数学', dayOfWeek: 1
    }
    const d = relativeDate(-randInt(1, 7))
    attendance.push({
      id: `att_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type,
      reason: ATT_REASONS[type][0],
      startDate: d,
      endDate: d,
      startPeriod: lesson.period,
      endPeriod: lesson.period,
      course: lesson.course,
      dayOfWeek: lesson.dayOfWeek,
      className: s.class || '',
      createdAt: d
    })
  })
  store.attendance = attendance

  // ===== 党团发展：党员发展 + 团员发展（每人一条完整阶段链，日期递进） =====
  store.party = []
  const cnt = { n: counter }
  // 发展链：从最早的阶段往今天推进，**最后一步仍留在过去**。
  //
  // 以前的写法是「第一阶段的日期往前摇一段，然后每阶段 +20~60 天」，步数一多
  // 就走进未来 —— 实测生成出 2027-03-05（今天 2026-10-03）这种"入党申请都在
  // 未来"的记录，倒序排还排在最上面。现在先把各阶段间隔摇出来累加，再整体
  // 平移，让**末尾阶段**落在 endAgoRange 天之前，链条自然只会往回走。
  /**
   * @param {any} s
   * @param {any} kind
   * @param {any} stages
   * @param {any} endAgoRange
   */
  function genPartyChain(s, kind, stages, endAgoRange) {
    const currentIdx = randInt(0, stages.length - 1)
    const gaps = []
    for (let i = 1; i <= currentIdx; i++) gaps.push(randInt(20, 60))
    const span = gaps.reduce((a, b) => a + b, 0)
    const lastAgo = randInt(endAgoRange[0], endAgoRange[1])
    const out = []
    let day = -(lastAgo + span)   // 第一阶段：离今天 (末尾间隔 + 链条跨度) 天
    for (let i = 0; i <= currentIdx; i++) {
      const stage = stages[i]
      out.push({
        id: `party_${++cnt.n}`,
        studentId: s.id,
        studentName: s.name,
        kind,
        stage,
        date: relativeDate(day),
        note: i === 0
          ? (kind === '党员发展' ? '递交入党申请书' : '递交入团申请书')
          : (kind === '党员发展' ? `经培养教育，进入${stage}阶段` : `处于${stage}阶段`),
        notes: ''
      })
      if (i < currentIdx) day += gaps[i]   // 用预摇的间隔，保证末尾正好落在 -lastAgo
    }
    return out
  }
  students.filter(() => rand() < 0.12).forEach((s) => {
    genPartyChain(s, '党员发展', PARTY_STAGES, [30, 400]).forEach(r => store.party.push(r))
  })
  students.filter(() => rand() < 0.35).forEach((s) => {
    genPartyChain(s, '团员发展', LEAGUE_STAGES, [30, 200]).forEach(r => store.party.push(r))
  })
  /**
   * @param {string} kind
   * @param {string[]} stages
   * @param {number} studentIndex
   * @param {number} startAgo
   */
  const ensurePartyChain = (kind, stages, studentIndex, startAgo) => {
    const s = demoStudentAt(studentIndex)
    stages.forEach((stage, i) => {
      if (store.party.some((/** @type {any} */ r) => r.kind === kind && r.stage === stage)) return
      store.party.push({
        id: `party_${++cnt.n}`,
        studentId: s.id || '',
        studentName: s.name || '未指定',
        kind,
        stage,
        date: relativeDate(-(startAgo - i * 45)),
        note: kind === '党员发展' ? `进入${stage}阶段` : `处于${stage}阶段`,
        notes: ''
      })
    })
  }
  ensurePartyChain(PARTY_KINDS[0], PARTY_STAGES, 6, 520)
  ensurePartyChain(PARTY_KINDS[1], LEAGUE_STAGES, 7, 420)
  counter = cnt.n

  // ===== 班干部：每个班级一套班委（团支书/班长/学习委员/生活委员/副团支书/副班长/心理委员/组织委员/宣传委员） =====
  store.org = []
  classNames.forEach((cls) => {
    const members = students.filter(s => s.class === cls)
    if (!members.length) return
    // 9 个职位挑 9 个不同的人，避免同人兼任冲突职位
    const picked = new Set()
    const shuffled = [...members].sort(() => rand() - 0.5)
    ORG_POSITIONS.forEach((pos) => {
      let s = null
      for (const m of shuffled) {
        if (!picked.has(m.id)) { s = m; break }
      }
      if (!s) s = shuffled[0] // 学生不足时允许复用
      picked.add(s.id)
      store.org.push({
        id: `org_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        position: pos,
        org: `${cls}班委会`,
        startDate: '2025-09-01',
        endDate: '',
        notes: ''
      })
    })
    // 给班级再配一条已卸任记录（上学期任期届满）
    if (members.length > ORG_POSITIONS.length) {
      const ex = [...members].find(m => !picked.has(m.id)) || members[ORG_POSITIONS.length]
      store.org.push({
        id: `org_${++counter}`,
        studentId: ex.id,
        studentName: ex.name,
        position: '文体委员',
        org: `${cls}班委会`,
        startDate: '2024-09-01',
        endDate: '2025-08-31',
        notes: '上学期任期届满卸任'
      })
    }
  })

  // ===== 主题班会：辅导员主题班会 + 团日活动（按班级分布） =====
  store.meeting = []
  /** @type {Record<string, string[]>} */
  const MEET_TITLES = {
    '辅导员主题班会': ['安全教育主题班会', '学风建设主题班会', '心理健康主题班会', '诚信考试主题班会', '防诈骗主题班会', '职业生涯规划主题班会', '网络文明素养教育', '宿舍安全教育'],
    '团日活动': ['学雷锋志愿服务主题团日', '五四青年节主题团日', '爱国主义教育主题团日', '科技创新主题团日', '民族团结进步主题团日', '红色文化学习团日', '垃圾分类环保团日', '社会实践动员团日']
  }
  /** @type {Record<string, string>} */
  const MEET_CONTENT = {
    '安全教育主题班会': '围绕人身财产安全、防溺水、防欺凌等内容开展案例讲解与风险防范教育',
    '学风建设主题班会': '总结学期学风情况，表彰先进，布置帮扶计划与考勤要求',
    '心理健康主题班会': '讲解常见心理困扰与调节方法，介绍学校心理咨询渠道',
    '诚信考试主题班会': '强调考场纪律与诚信应考，签署诚信考试承诺书',
    '防诈骗主题班会': '以近期校园诈骗案例剖析刷单、冒充客服等骗局，安装反诈APP',
    '职业生涯规划主题班会': '结合专业就业方向开展生涯规划引导与考研就业形势分析',
    '网络文明素养教育': '倡导文明上网，辨析网络谣言与不良信息，提升网络素养',
    '宿舍安全教育': '排查宿舍安全隐患，强调用电安全与晚归管理',
    '学雷锋志愿服务主题团日': '学习雷锋精神，组织社区志愿服务与校园公益劳动',
    '五四青年节主题团日': '重温入团誓词，开展五四精神学习分享会',
    '爱国主义教育主题团日': '结合时事开展爱国主义教育，观看红色影片并交流感悟',
    '科技创新主题团日': '展示学生科创成果，开展创新创业经验分享',
    '民族团结进步主题团日': '学习民族团结政策，开展民族文化展示与交流活动',
    '红色文化学习团日': '参观红色教育基地，开展党史团史知识竞答',
    '垃圾分类环保团日': '宣传垃圾分类知识，组织校园垃圾分类实践活动',
    '社会实践动员团日': '解读假期社会实践要求，组织实践小队组建与选题'
  }
  const meetingCount = Math.max(40, Math.round(students.length * 0.6))
  for (let i = 0; i < meetingCount; i++) {
    const cls = pick(classNames)
    const type = rand() < 0.55 ? '辅导员主题班会' : '团日活动'
    const title = pick(MEET_TITLES[type])
    store.meeting.push({
      id: `meet_${++counter}`,
      title,
      type,
      class: cls,
      date: relativeDate(-randInt(5, 300)),
      host: pick(students.filter(s => s.class === cls)).name || '',
      content: MEET_CONTENT[title] || '',
      attend: `应到${randInt(40, 48)}人，实到${randInt(36, 47)}人`,
      notes: ''
    })
  }
  MEETING_TYPES.forEach((type, i) => {
    if (store.meeting.some((/** @type {any} */ r) => r.type === type)) return
    const cls = classNames[i % classNames.length]
    const title = MEET_TITLES[type][0]
    const host = /** @type {Record<string, any>} */ (students.find(s => s.class === cls) || students[0] || {})
    store.meeting.push({
      id: `meet_${++counter}`,
      title,
      type,
      class: cls,
      date: relativeDate(-randInt(5, 120)),
      host: host.name || '',
      content: MEET_CONTENT[title] || '',
      attend: '应到40人，实到38人',
      notes: ''
    })
  })

  // ===== 荣誉：优秀团员/优秀班干部/三好学生/最美大学生（院级/校级）+ 奖学金（国家=国家级，一二等=校级）+ 单项奖学金（五种子类） =====
  store.honor = []
  const honorCount = Math.max(30, Math.round(students.length * 0.35))
  for (let i = 0; i < honorCount; i++) {
    const s = pick(students)
    // 国家奖学金稀有，一二等奖学金与单项奖学金较少，其余为常规荣誉
    const r = rand()
    const type = r < 0.04 ? '国家奖学金' : (r < 0.14 ? pick(['一等奖学金', '二等奖学金']) : (r < 0.24 ? '单项奖学金' : pick(['优秀团员', '优秀班干部', '三好学生', '最美大学生'])))
    const subtype = type === '单项奖学金' ? pick(SINGLE_SCHOLARSHIP_TYPES) : ''
    const level = type === '国家奖学金' ? '国家级' : (type === '单项奖学金' ? '校级' : (type === '一等奖学金' || type === '二等奖学金') ? '校级' : (rand() < 0.45 ? '校级' : '院级'))
    store.honor.push({
      id: `honor_${++counter}`,
      studentId: s.id,
      studentName: s.name,
      title: type,
      type,
      subtype,
      level,
      date: relativeDate(-randInt(10, 240)),
      issuer: level === '国家级' ? '教育部' : (level === '校级' ? pick(['学生工作处', '校团委']) : (s.department || '信息科学与技术学院')),
      notes: ''
    })
  }
  /** @type {(type: string, subtype?: string) => void} */
  const addHonorCoverage = (type, subtype = '') => {
    if (store.honor.some((/** @type {any} */ r) => r.type === type && (r.subtype || '') === subtype)) return
    const s = demoStudentAt(store.honor.length + 1)
    const level = type === '国家奖学金'
      ? '国家级'
      : type.includes('奖学金') || type === '单项奖学金' ? '校级' : (store.honor.length % 2 ? '校级' : '院级')
    store.honor.push({
      id: `honor_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      title: subtype || type,
      type,
      subtype,
      level,
      date: relativeDate(-randInt(10, 200)),
      issuer: level === '国家级' ? '教育部' : (level === '校级' ? '学生工作处' : (s.department || '信息科学与技术学院')),
      notes: ''
    })
  }
  HONOR_TYPES.forEach(type => addHonorCoverage(type))
  SINGLE_SCHOLARSHIP_TYPES.forEach(subtype => addHonorCoverage('单项奖学金', subtype))

  // ===== 贫困帮扶：贫困认定（A等/B等/C等，按学校 2026 年认定政策）+ 助学金（国家励志 / A/B/C 类） =====
  store.finance = []
  /** @type {Record<string, number>} */
  const SCHOLAR_AMOUNT = { '国家励志助学金': 5000, 'A类助学金': 4000, 'B类助学金': 3000, 'C类助学金': 2000 }
  // 直接认定（特殊群体，政策规定可免评议直接认定特别困难）
  const DIRECT_BASIS = ['建档立卡家庭', '最低生活保障家庭', '特困供养学生', '孤残学生', '烈士子女', '残疾学生或残疾人子女']
  // 评议认定（其他致困情形，由班级评议小组评定等级）
  const REVIEW_BASIS = ['低收入家庭', '非贫困低收入户', '非持续稳定脱贫户', '突发变故致困']
  const povCount = Math.round(students.length * 0.25)
  const povPool = [...students].sort(() => rand() - 0.5).slice(0, povCount)
  povPool.forEach((s) => {
    // 约 30% 为特殊群体直接认定（A等），其余评议认定（B/C 等为主）
    const direct = rand() < 0.3
    const basis = direct ? pick(DIRECT_BASIS) : pick(REVIEW_BASIS)
    const level = direct ? 'A等' : pick(['C等', 'B等', 'C等', 'B等', 'A等'])
    store.finance.push({
      id: `fin_${++counter}`,
      studentId: s.id,
      studentName: s.name,
      type: '贫困认定',
      level,
      basis,
      amount: 0,
      date: relativeDate(-randInt(30, 150)),
      reason: direct ? `${basis}，政策规定直接认定家庭经济特别困难` : `家庭经济困难，经班级评议小组评定${level}`,
      status: '已认定',
      notes: ''
    })
    if (rand() < 0.75) {
      const sch = pick(SCHOLARSHIP_LEVELS)
      store.finance.push({
        id: `fin_${++counter}`,
        studentId: s.id,
        studentName: s.name,
        type: '助学金',
        level: sch,
        basis: '',
        amount: SCHOLAR_AMOUNT[sch],
        date: relativeDate(-randInt(5, 40)),
        reason: `依据${level}贫困认定发放${sch}`,
        status: '已认定',
        notes: ''
      })
    }
  })
  // 少量勤工俭学 / 困难补助
  for (let i = 0; i < 4; i++) {
    const s = pick(povPool.length ? povPool : students)
    store.finance.push({
      id: `fin_${++counter}`,
      studentId: s.id,
      studentName: s.name,
      type: pick(['勤工俭学', '困难补助']),
      level: '',
      basis: '',
      amount: randInt(600, 2000),
      date: relativeDate(-randInt(5, 60)),
      reason: '校内勤工助学岗位补贴',
      status: '已认定',
      notes: ''
    })
  }
  FINANCE_TYPES.forEach((type, i) => {
    if (store.finance.some((/** @type {any} */ r) => r.type === type)) return
    const s = demoStudentAt(i + 15)
    store.finance.push({
      id: `fin_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type,
      level: '',
      basis: '',
      amount: type === '贷款' ? 8000 : type === '学费减免' ? 4500 : 1000,
      date: relativeDate(-randInt(10, 90)),
      reason: `${type}演示记录`,
      status: i % 2 ? '待认定' : '已认定',
      notes: ''
    })
  })
  SCHOLARSHIP_LEVELS.forEach((level, i) => {
    if (store.finance.some((/** @type {any} */ r) => r.type === '助学金' && r.level === level)) return
    const s = demoStudentAt(i + 20)
    store.finance.push({
      id: `fin_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type: '助学金',
      level,
      basis: '',
      amount: SCHOLAR_AMOUNT[level] || 2000,
      date: relativeDate(-randInt(5, 60)),
      reason: `发放${level}`,
      status: FINANCE_STATUS[i % FINANCE_STATUS.length],
      notes: ''
    })
  })
  FINANCE_STATUS.forEach((status, i) => {
    if (store.finance.some((/** @type {any} */ r) => r.status === status)) return
    const s = demoStudentAt(i + 24)
    store.finance.push({
      id: `fin_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type: '困难补助',
      level: '',
      basis: '',
      amount: 800,
      date: relativeDate(-randInt(5, 60)),
      reason: '困难补助申请',
      status,
      notes: ''
    })
  })

  // ===== 科创竞赛：赛事 + 获奖（仅获奖学生记录，奖项=级别×等级） =====
  store.comp = []
  store.comp_awards = []
  const COMP_LIST = [
    { name: '全国大学生数学建模竞赛', level: '国家级', organizer: '中国工业与应用数学学会', compClass: 'A1' },
    { name: '中国国际大学生创新大赛', level: '国家级', organizer: '教育部', compClass: 'A1' },
    { name: '全国大学生电子设计竞赛', level: '国家级', organizer: '教育部', compClass: 'A2' },
    { name: '河北省大学生机械创新设计大赛', level: '省级', organizer: '河北省教育厅', compClass: 'B1' },
    { name: '挑战杯河北省大学生课外学术科技作品竞赛', level: '省级', organizer: '团省委', compClass: 'A3' },
    { name: '校大学生科技创新大赛', level: '校级', organizer: '学生工作处', compClass: 'C1' },
    { name: '校程序设计竞赛', level: '校级', organizer: '校团委', compClass: 'C2' }
  ]
  const COMP_DATES = ['2026-04-18', '2026-06-05', '2026-07-12', '2026-08-20', '2026-09-15', '2025-12-10', '2026-03-22', '2026-05-30']
  COMP_LIST.forEach((c, ci) => {
    store.comp.push({
      id: `comp_${++counter}`,
      name: c.name,
      level: c.level,
      compClass: c.compClass,
      organizer: c.organizer,
      date: COMP_DATES[ci % COMP_DATES.length],
      status: COMP_STATUS[ci % COMP_STATUS.length],
      notes: ''
    })
  })
  const awardCount = Math.max(20, Math.round(students.length * 0.22))
  for (let i = 0; i < awardCount; i++) {
    const s = pick(students)
    const comp = pick(COMP_LIST)
    // 国家级奖项稀有，校级较多
    const r = rand()
    const awardLevel = r < 0.18 ? '国家级' : (r < 0.5 ? '省级' : '校级')
    const awardGrade = pick(['一等奖', '二等奖', '三等奖'])
    store.comp_awards.push({
      id: `caw_${++counter}`,
      studentId: s.id,
      studentName: s.name,
      compName: comp.name,
      authorOrder: pick(['第一作者', '第二作者', '第三作者', '第四作者']),
      awardLevel,
      awardGrade,
      date: relativeDate(-randInt(10, 220)),
      term: '',
      notes: ''
    })
  }
  for (const awardLevel of COMP_LEVELS) {
    for (const awardGrade of COMP_GRADES) {
      if (store.comp_awards.some((/** @type {any} */ r) => r.awardLevel === awardLevel && r.awardGrade === awardGrade)) continue
      const s = demoStudentAt(store.comp_awards.length + 2)
      const comp = COMP_LIST[store.comp_awards.length % COMP_LIST.length]
      store.comp_awards.push({
        id: `caw_${++counter}`,
        studentId: s.id || '',
        studentName: s.name || '未指定',
        compName: comp.name,
        authorOrder: '第一作者',
        awardLevel,
        awardGrade,
        date: relativeDate(-randInt(10, 220)),
        term: '',
        notes: ''
      })
    }
  }

  // ===== 科创成果：论文（不分等级）/ 发明专利 / 实用新型专利 / 软著 =====
  store.comp_works = []
  const WORK_TYPES = ['论文', '发明专利', '实用新型专利', '软著']
  /** @type {Record<string, string[]>} */
  const WORK_TITLES = {
    '论文': ['基于改进YOLOv8的校园安全巡检系统研究', '融合注意力机制的疲劳驾驶检测方法', '面向智能制造的数据采集与可视化平台设计', '基于ROS2的移动机器人路径规划优化', '高校智慧宿舍管理系统的设计与实现', '基于深度学习的课堂专注度分析'],
    '发明专利': ['一种基于物联网的智能宿舍门禁装置', '一种多功能安全帽检测报警装置', '一种基于压电效应的能量采集装置', '一种自适应环境感知的照明控制装置'],
    '实用新型专利': ['一种可调节式实验室安全防护装置', '一种便携式实验器材收纳装置', '一种防倾倒的书架固定装置', '一种宿舍床铺安全护栏装置'],
    '软著': ['学生综合测评管理系统V1.0', '校园二手交易平台软件V1.0', '实验室设备预约管理系统V1.0', '智能考勤数据统计软件V1.0']
  }
  const WORK_LEVELS = ['国家级', '省级', '校级']
  const PAPER_ZONES = ['SCI一区', 'SCI二区', 'SCI三区', '中文核心', 'EI期刊', '普刊']
  const workCount = Math.max(20, Math.round(students.length * 0.22))
  for (let i = 0; i < workCount; i++) {
    const s = pick(students)
    const type = pick(WORK_TYPES)
    const isPaper = type === '论文'
    store.comp_works.push({
      id: `cwk_${++counter}`,
      studentId: s.id,
      studentName: s.name,
      type,
      title: pick(WORK_TITLES[type]),
      level: isPaper ? '' : pick(WORK_LEVELS),
      date: relativeDate(-randInt(20, 260)),
      term: '',
      notes: isPaper ? pick(PAPER_ZONES) : ''
    })
  }
  COMP_WORK_TYPES.forEach((type, i) => {
    if (store.comp_works.some((/** @type {any} */ r) => r.type === type)) return
    const s = demoStudentAt(i + 28)
    store.comp_works.push({
      id: `cwk_${++counter}`,
      studentId: s.id || '',
      studentName: s.name || '未指定',
      type,
      title: WORK_TITLES[type][0],
      level: type === '论文' ? '' : '校级',
      date: relativeDate(-randInt(20, 200)),
      term: '',
      notes: type === '论文' ? '普刊' : '',
      source: 'demo'
    })
  })

  // 安全事件：2 条，字段齐全
  //
  // 这两条原先把具体事件写进了 `type`（'宿舍矛盾' / '电信诈骗'），而页面上的
  // `type` 是**类别**（人身安全/财产安全/…），`title` 才是事件名称。结果是：
  // 列表标题栏（读 title）空着、类别栏显示成一个下拉里选不出来的值，
  // 编辑一次就把它改掉。归位：title 放事件名，type 取类别里的一个。
  // `handler`（处理人）也不是页面字段，页面用的是 `handling`（处理措施）。
  //
  // 挑人用 saStudent(i) 而不是 students[10]：studentCount 是公开选项，
  // 写死下标的话 studentCount < 15 就会以一个"读不到 id"的 TypeError 崩掉
  // （报错信息里看不出是数量太小）。
  /** @param {number} i @returns {Record<string, any>} */
  const saStudent = (i) => students[i % students.length] || {}
  /** @type {Record<string, [string, string, string]>} */
  const SAFETY_CASES = {
    人身安全: ['宿舍作息差异引发口角', '宿舍同学因作息差异发生口角冲突，已调解。', '现场调解并约定作息时间'],
    财产安全: ['冒充客服电信诈骗（未转账）', '学生接到冒充客服的诈骗电话，未转账。', '开展反诈教育并安装国家反诈中心 App'],
    消防安全: ['宿舍违规使用大功率电器', '检查发现宿舍使用电煮锅，现场已断电整改。', '没收违规电器，开展宿舍安全教育'],
    网络安全: ['社交账号异常登录提醒', '学生账号出现异地登录提醒，暂未发现财产损失。', '修改密码并开启二次验证'],
    心理危机: ['情绪波动触发危机关注', '学生近期情绪波动明显，已由心理老师介入评估。', '安排持续咨询并建立陪伴名单'],
    自然灾害: ['强降雨期间留校安全排查', '遇强降雨天气，对留校学生宿舍和出行安全进行排查。', '发布安全提醒并完成宿舍巡查'],
    其他: ['公共区域遗失物品归还', '学生在教学楼遗失物品，经登记核实后已归还。', '完成物品登记与领取确认']
  }
  store.safety = SAFETY_TYPES.map((type, i) => {
    const s = saStudent(10 + i)
    const [title, description, handling] = SAFETY_CASES[type] || ['安全事件演示', '安全事件演示记录。', '已完成处理']
    return {
      id: `safety_${++counter}`,
      title,
      type,
      level: SAFETY_LEVELS[i % SAFETY_LEVELS.length],
      date: relativeDate(-randInt(5, 45)),
      studentId: s.id,
      studentName: s.name,
      description,
      handling,
      status: SAFETY_STATUS[i % SAFETY_STATUS.length],
      reported: i % 2 === 0,
      notes: ''
    }
  })

  // 设置
  // 学期口径取"今天所在的学期"（见 currentTermRule）：名称与开学日同源于
  // dates.js 的 TERM_RULES，所以 Timetable 的周次与 app 别处算的一定一致。
  store.settings = {
    ...store.settings,
    department: (students[0] || {}).department || '信息科学与技术学院',
    grade: '2024级',
    counselor: '示例老师',
    semesterLabel: curTerm.term,
    semesterStart: curTerm.start,
    classes: students.map(s => s.class).filter((v, i, a) => a.indexOf(v) === i).join(','),
    // 学期事项模板是演示工作区的一部分：拷贝内置 13 项，避免页面改模板时反向污染 ROUTINE_SEED。
    taskRoutines: ROUTINE_SEED.map(r => ({ ...r })),
    // 供顶栏角标和后续清理流程识别这是一套演示工作区。
    demoWorkspace: true
  }

  // DM-4：辅导员端空壳模块补齐——毕业就业/校友/政策/信息源/采集/工作总结/评议/党团会议/座位表/演示附件。
  const inStudyNames = new Set(students.map(s => s.name))
  const freshName = () => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const candidate = pick(SURNAMES) + pick(MALE_NAMES.concat(FEMALE_NAMES)) + (attempt < 60 ? '' : String(attempt - 59))
      if (!inStudyNames.has(candidate)) {
        inStudyNames.add(candidate)
        return candidate
      }
    }
    return `往届生${randInt(100, 999)}`
  }
  const GRAD_COMPANIES = ['石家庄铁道大学（升学）', '中国铁建集团', '中车唐山机车', '石家庄地铁', '本地建筑设计院', '灵活就业']
  const GRAD_CITIES = ['石家庄', '北京', '天津', '唐山', '保定', '上海']
  store.graduate = Array.from({ length: 20 }, (_, i) => {
    const name = freshName()
    const status = GRADUATE_STATUS[i % GRADUATE_STATUS.length]
    const employed = !['待就业', '未就业'].includes(status)
    return {
      id: `demo-grad-${i + 1}`,
      studentName: name,
      name,
      studentNo: `2020${String(randInt(10000, 99999))}`,
      class: `2020级${pick(CLASSES)}`,
      major: pick(DEPT_MAJORS)[1],
      graduateYear: '2024',
      status,
      employmentType: status,
      company: employed ? pick(GRAD_COMPANIES) : '',
      position: employed ? pick(['技术员', '助理工程师', '管理培训生', '项目助理', '升学研究生', '创业负责人']) : '',
      salary: employed ? randInt(4500, 12000) : 0,
      city: pick(GRAD_CITIES),
      signDate: employed ? relativeDate(-randInt(20, 240)) : '',
      notes: employed ? '演示就业去向记录' : '演示待落实记录',
      updatedAt: relativeDate(-randInt(10, 120))
    }
  })
  store.alumni = Array.from({ length: 12 }, (_, i) => ({
    id: `demo-alumni-${i + 1}`,
    name: freshName(),
    class: `2019级${pick(CLASSES)}`,
    graduateYear: String(2023 - randInt(0, 4)),
    contact: randPhone(),
    location: pick(GRAD_CITIES),
    note: '演示校友档案'
  }))
  const POLICY_TITLES = ['家庭经济困难学生认定办法', '国家奖学金评审实施细则', '学生违纪处分规定', '心理健康教育实施办法', '毕业生就业工作流程', '班团组织建设指导意见']
  store.policy = POLICY_TITLES.map((title, i) => ({
    id: `demo-policy-${i + 1}`,
    title,
    category: pick(['资助', '评优', '日常管理', '心理', '就业', '组织']),
    content: `${title}的演示条款正文：第一条……第二条……`,
    addedAt: relativeDate(-randInt(30, 200))
  }))
  store.feedSources = [
    { id: 'demo-feed-1', name: '学校官网', url: 'https://www.example.edu.cn', enabled: true },
    { id: 'demo-feed-2', name: '就业信息网', url: 'https://job.example.edu.cn', enabled: true },
    { id: 'demo-feed-3', name: '资助管理中心', url: 'https://aid.example.edu.cn', enabled: true }
  ]
  const FEED_TITLES = ['2026 届毕业生秋季双选会通知', '国家助学金名单公示', '宿舍安全大检查安排', '心理健康讲座报名', '学风建设月活动通知', '团组织关系转接说明', '四六级报名通知', '寒假留校申请通知']
  store.feedItems = FEED_TITLES.map((title, i) => ({
    id: `demo-feeditem-${i + 1}`,
    sourceId: `demo-feed-${(i % 3) + 1}`,
    title,
    url: 'https://www.example.edu.cn/notice',
    publishedAt: relativeDate(-randInt(1, 60))
  }))
  store.workSummaries = Array.from({ length: 3 }, (_, i) => ({
    id: `demo-summary-${i + 1}`,
    term: `202${5 - i}-202${6 - i}`,
    summary: `第 ${i + 1} 学期工作总结：班级建设、学风引导与重点关注学生帮扶情况。`,
    updatedAt: relativeDate(-randInt(1, 200))
  }))
  store.reviewRounds = Array.from({ length: 3 }, (_, i) => ({
    id: `demo-review-${i + 1}`,
    title: pick(['2025-2026 学年国家奖学金评议', '2025-2026 学年助学金评议', '2025 年度评优评先']),
    module: pick(['honor', 'finance']),
    className: pick(classNames),
    term: '2025-2026',
    reviewDate: relativeDate(-randInt(10, 120)),
    status: 'reviewed'
  }))
  store.partyMeetings = Array.from({ length: 4 }, (_, i) => ({
    id: `demo-pm-${i + 1}`,
    title: pick(['入党积极分子推优会', '主题团日活动', '支部大会', '团员教育评议']),
    date: relativeDate(-randInt(3, 90)),
    attendees: Array.from({ length: randInt(3, 5) }, () => pick(students).name).join('、'),
    summary: '演示会议记录'
  }))
  store.seatPlan = {
    mode: 'fixed',
    rows: Array.from({ length: 6 }, (_, i) => ({ label: `第 ${i + 1} 排`, capacity: 8 })),
    updatedAt: relativeDate(-5)
  }
  store.attachments = [
    { id: 'demo-att-1', name: '荣誉证书（示例）.png', category: 'cert', ownerType: 'honor', ownerId: (store.honor[0] && store.honor[0].id) || 'demo-honor', storedName: 'demo-att-cert.png', ext: 'png', bytes: 2400, sha256: '', sensitive: false, addedAt: relativeDate(-3), addedBy: 'demo', deletedAt: null },
    { id: 'demo-att-2', name: '活动照片（示例）.jpg', category: 'photo', ownerType: 'meeting', ownerId: (store.meeting[0] && store.meeting[0].id) || 'demo-meeting', storedName: 'demo-att-photo.jpg', ext: 'jpg', bytes: 3200, sha256: '', sensitive: false, addedAt: relativeDate(-3), addedBy: 'demo', deletedAt: null },
    { id: 'demo-att-3', name: '资助说明（示例）.pdf', category: 'doc', ownerType: 'finance', ownerId: (store.finance[0] && store.finance[0].id) || 'demo-finance', storedName: 'demo-att-doc.pdf', ext: 'pdf', bytes: 1800, sha256: '', sensitive: false, addedAt: relativeDate(-3), addedBy: 'demo', deletedAt: null }
  ]

  // 示例数据是**整体替换**（D9），不是合并：上面没生成到的集合一律清空。
  // 为什么必须清、清单怎么来的，见 generateDemoData 上方那张划分表。
  for (const key of DEMO_CLEARED_COLLECTIONS) store[key] = []
  for (const key of DEMO_CLEARED_OBJECTS) store[key] = {}

  // 给这一轮生成的每条记录打上 `source:'demo'`。
  // 这是「清除示例数据」唯一能靠得住的东西 —— 在此之前那个按钮走的是
  // `destroyStorage({ clearAll: true })`，把**用户自己录入的记录一起抹掉**，
  // 而按钮和确认框都只说"清除示例数据"。用户先点一次生成、再用几天录一批真数据，
  // 回头想清理示例数据时，损失的是全部工作。
  // 打标放在最末：上面各处是直接赋值生成的，逐条改工厂函数既啰嗦又容易漏一个域。
  for (const key of DEMO_GENERATED_COLLECTIONS) {
    for (const r of store[key] || []) {
      if (r && typeof r === 'object' && !Array.isArray(r)) r.source = 'demo'
    }
  }

  // 标记脏数据（生成过的 + 清空过的，一个都不能漏，否则那份数据不会落盘）
  ;[...DEMO_GENERATED_COLLECTIONS, ...DEMO_CLEARED_COLLECTIONS].forEach(p => store.markDirty(p))
  ;[...DEMO_GENERATED_OBJECTS, ...DEMO_CLEARED_OBJECTS].forEach(p => store.markDirty(p))

  // 生成后立即自检：成绩时间线、宿舍满员/混宿、关联记录孤儿，防数据逻辑回归
  const validation = validateDemoData(store)
  if (validation.problems.length) {
    console.warn('[示例数据自检] ' + validation.problems.length + ' 处异常：', validation.problems)
  }

  return {
    validation,
    students: students.length,
    tasks: store.tasks.length,
    talks: store.talks.length,
    attendance: store.attendance.length,
    focus: store.focus.length,
    psych: store.psych.length,
    warnhelp: store.warnhelp.length,
    courses: store.courses.length,
    scores: store.scores.length,
    zongce: store.zongce.length,
    timetable: store.timetable.length,
    honor: store.honor.length,
    finance: store.finance.length,
    comp: store.comp.length,
    comp_awards: store.comp_awards.length,
    comp_works: store.comp_works.length,
    org: store.org.length,
    party: store.party.length,
    safety: store.safety.length
  }
}


/**
 * 只清除示例数据：删掉带 `source:'demo'` 的记录，其余原样保留。
 *
 * 与 generateDemoData 是**同一张清单**（DEMO_GENERATED_COLLECTIONS /
 * DEMO_CLEARED_COLLECTIONS）—— 生成的域和清理的域必须一致，否则清完还会
 * 剩下某几个域的数据，而首页会说"已清除"。清单错了由 tests/demo.test.js
 * 那张划分断言兜住。
 *
 * @returns {{total:number, removed:Object, resetSettings:boolean}} 各集合删掉的条数（0 的不列出）与模板是否重置
 */
/** @param {any} store */
export function clearDemoData(store) {
  /** @type {Record<string, any>} */
  const removed = {}
  let total = 0
  for (const key of [...DEMO_GENERATED_COLLECTIONS, ...DEMO_CLEARED_COLLECTIONS]) {
    const arr = store[key]
    if (!Array.isArray(arr)) continue
    const keep = arr.filter((/** @type {any} */ r) => !isDemoRecord(r))
    const n = arr.length - keep.length
    if (!n) continue
    store[key] = keep
    store.markDirty(key)
    removed[key] = n
    total += n
  }

  // 只有确实清掉了演示记录，才恢复模板状态。空库/正式库上误点一次清除，
  // 绝不能把用户已经改过的学期事项模板悄悄删掉。
  let resetSettings = false
  if (total > 0 && store.settings && typeof store.settings === 'object') {
    const settingsKeys = ['taskRoutines', 'demoWorkspace']
    if (settingsKeys.some(key => key in store.settings)) {
      const nextSettings = { ...store.settings }
      delete nextSettings.taskRoutines
      delete nextSettings.demoWorkspace
      store.settings = nextSettings
      store.markDirty('settings')
      resetSettings = true
    }
  }
  return { total, removed, resetSettings }
}

/**
 * 示例数据自检：generateDemoData 生成后立即运行，防止数据逻辑回归。
 * 检查项：
 *  1. 成绩时间线：同一学生同一科目考试轮次 ≤3（首考→补考→重修）；
 *     已通过后不应再有后续记录（允许「刷分重修」一条后续）。
 *  2. 宿舍：满员率、混宿宿舍数（一个宿舍内出现多个班级）。
 *  3. 关联完整性：谈话/成绩等记录不能指向不存在的学生（孤儿）。
 * @returns {{ problems: string[], stats: Object }}
 */
/** @param {any} store */
export function validateDemoData(store) {
  const problems = []
  const nameSet = new Set((store.students || []).map((/** @type {any} */ s) => s.name))

  // 1) 成绩时间线
  const byKey = new Map()
  ;(store.scores || []).forEach((/** @type {any} */ r) => {
    const k = `${r.studentId}|${r.subject}`
    if (!byKey.has(k)) byKey.set(k, [])
    byKey.get(k).push(r)
  })
  let multiExamSubjects = 0
  byKey.forEach((list, k) => {
    if (list.length > 3) {
      problems.push(`成绩异常：${k} 共 ${list.length} 次考试（超过 首考/补考/重修 三轮）`)
      return
    }
    if (list.length >= 2) multiExamSubjects++
    for (let i = 0; i < list.length - 1; i++) {
      const cur = list[i]
      const next = list[i + 1]
      if (cur.status === '已通过' && next) {
        // 刷分重修：前一条必须是首考通过，后一条必须是重修 —— 合法，跳过误报
        const isRetakeNext = next.examType === '重修'
        if (!(isRetakeNext && cur.examType !== '补考')) {
          problems.push(`成绩异常：${k} 已通过后仍有后续考试（${cur.examType}→${next.examType}）`)
        }
      }
    }
  })

  // 2) 宿舍：满员率与混宿数
  const dorms = store.dorm || []
  const capOf = (/** @type {any} */ d) => d.capacity || DORM_CAPACITY
  const sizeOf = (/** @type {any} */ d) => (d.members || '').split('、').filter(Boolean).length
  const fullCount = dorms.filter((/** @type {any} */ d) => sizeOf(d) >= capOf(d)).length
  const mixedCount = dorms.filter((/** @type {any} */ d) => {
    const names = (d.members || '').split('、').filter(Boolean)
    const classes = names.map((/** @type {any} */ n) => store.students.find((/** @type {any} */ s) => s.name === n)?.class).filter(Boolean)
    return new Set(classes).size > 1
  }).length

  // 满员率**不能写死阈值**：有些空床是分组方式决定的、算法上逃不掉的。
  // 生成器的口径是"同班 DORM_CAPACITY 人一间，余数进混宿池，且宿舍不跨性别"
  // （见上面的 makeRoom 循环）—— 于是某个性别的人数不是床位数整数倍时，
  // 最后一间必然不满，而**这一间当分母**：人数越少，它占比越大。
  // 60 人按性别大致对半 → 男 30 女 30 → 各 7 满间 / 8 间 = 满员率 87.5%，
  // 写死 90% 就恒报"宿舍异常：满员率仅 88%"，而数据其实一点问题都没有。
  // 所以判据改成：实际满员数 = 该分组下能做到的上限（同性别、同床位数内 4 人成间）。
  // 它同时还能抓住真的退化（比如把同班的余数整组丢进混宿池不再凑间）。
  const groups = new Map() // `${性别}|${床位}` → { n, cap }
  for (const d of dorms) {
    const cap = capOf(d)
    const k = `${d.gender}|${cap}`
    const g = groups.get(k) || { n: 0, cap }
    g.n += sizeOf(d)
    groups.set(k, g)
  }
  let bestFull = 0
  let bestRooms = 0
  for (const { n, cap } of groups.values()) {
    bestFull += Math.floor(n / cap)
    bestRooms += Math.ceil(n / cap)
  }
  if (dorms.length && (fullCount !== bestFull || dorms.length !== bestRooms)) {
    problems.push(
      `宿舍异常：${fullCount} 满间 / 共 ${dorms.length} 间，` +
      `同性别、按核定床位成间最多能有 ${bestFull} 满间 / ${bestRooms} 间`
    )
  }

  // 3) 关联记录孤儿检查
  const orphanOf = (/** @type {any} */ coll, /** @type {any} */ label) => {
    const list = store[coll] || []
    const orphans = list.filter((/** @type {any} */ r) => r.studentName && !nameSet.has(r.studentName))
    if (orphans.length) problems.push(`${label}：${orphans.length} 条记录指向不存在的学生`)
    return list.length
  }

  // 4) 未来日期：只查**不该有未来日期**的集合。
  //    党团发展链是"已经走过的阶段"，每一步都该是过去时 —— 以前
  //    genPartyChain 会一路加到未来（实测 2027-03-05），这里钉住它别再回头。
  //    不查 tasks/leave/stay：待办截止日、请假返校日本来就允许在未来。
  const t = today()
  const futureParty = (store.party || []).filter((/** @type {any} */ r) => r.date && r.date > t)
  if (futureParty.length) {
    problems.push(`党团发展：${futureParty.length} 条记录日期在未来（如 ${futureParty[0].date}，今天 ${t}）`)
  }

  // 5) DM-8：新增集合自检——校友/毕业生不跟在读重名、信息源引用存在、
  //    演示附件归属可解析、评议/会议必备字段齐全。
  const alumniNames = (store.alumni || []).map((/** @type {any} */ a) => a.name).filter(Boolean)
  const gradNames = (store.graduate || []).map((/** @type {any} */ g) => g.name).filter(Boolean)
  const clash = new Set(alumniNames.concat(gradNames).filter((/** @type {any} */ n) => nameSet.has(n)))
  if (clash.size) problems.push(`校友/毕业生与在读学生重名：${[...clash].join('、')}`)

  const sourceIds = new Set((store.feedSources || []).map((/** @type {any} */ s) => s.id))
  const orphanFeed = (store.feedItems || []).filter((/** @type {any} */ r) => r.sourceId && !sourceIds.has(r.sourceId))
  if (orphanFeed.length) problems.push(`信息采集：${orphanFeed.length} 条条目引用了不存在的来源`)

  const attachmentOwners = new Map(
    (store.attachments || []).map((/** @type {any} */ a) => [a.ownerType, a.ownerId])
  )
  for (const [ownerType, ownerId] of attachmentOwners.entries()) {
    const list = Array.isArray(store[ownerType]) ? store[ownerType] : null
    if (!list) {
      problems.push(`演示附件：归属类型 ${ownerType} 不是业务集合`)
      continue
    }
    if (!list.some((/** @type {any} */ r) => String(r.id) === String(ownerId))) {
      problems.push(`演示附件：归属记录不存在（${ownerType}/${ownerId}）`)
    }
  }

  const badReview = (store.reviewRounds || []).filter((/** @type {any} */ r) => !r.title || !r.reviewDate)
  if (badReview.length) problems.push(`评议批次：${badReview.length} 条缺标题或评议日期`)
  const badMeeting = (store.partyMeetings || []).filter((/** @type {any} */ r) => !r.title || !r.date)
  if (badMeeting.length) problems.push(`党团会议：${badMeeting.length} 条缺标题或日期`)

  return {
    problems,
    stats: {
      multiExamSubjects,
      dormCount: dorms.length,
      dormFullRate: dorms.length ? Math.round(fullCount / dorms.length * 100) : 0,
      mixedDorms: mixedCount,
      talks: orphanOf('talks', '谈话'),
      scores: orphanOf('scores', '成绩')
    }
  }
}
