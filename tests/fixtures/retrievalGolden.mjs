/**
 * 检索评测黄金集（P3-2-6 扩充版 · 第二梯队）。
 *
 * 结构：store 语料（政策库）+ GOLDEN 查询集。
 * 「真实咨询语料注入」方式：把老师/同学真实问句按 { query, expect } 追加进
 * GOLDEN、把对应政策追加进 store.policy 即可——评测与门禁口径不变。
 *
 * 期望命中用 `policy:<id>` 或 `chunk:<corpusId>`（chunkId 是 buildPolicyCorpus
 * 产出的 id，打印一次 corpus 就能看到；先统一用 policy 级命中）。
 */

export const POLICY_STORE = {
  policy: [
    { id: 'p1', title: '家庭经济困难学生认定办法', category: '资助', summary: 'A 等为特别困难', content: '家庭经济困难可申请助学金，按 A/B/C 三等认定，建档立卡学生优先。' },
    { id: 'p2', title: '评优评奖实施细则', category: '评优', summary: '综合测评前 30% 可参评', content: '学年综合测评成绩前 30% 的学生可申请评优，不得有处分记录。' },
    { id: 'p3', title: '学业预警与帮扶办法', category: '学业', summary: '挂科 2 门进入预警', content: '一学期不及格课程达 2 门进入学业预警，安排学业帮扶与谈话。' },
    { id: 'p4', title: '考勤管理规定', category: '考勤', summary: '连续缺勤 3 次约谈', content: '连续缺勤 3 次由辅导员约谈，5 次报学院处理。' },
    { id: 'p5', title: '心理危机干预预案', category: '心理', summary: '高危立即报告', content: '发现自残、自杀等危机信号，立即报告并启动心理危机干预。' },
    { id: 'p6', title: '学生请假管理办法', category: '考勤', summary: '3 天以上报学院', content: '请假 1-3 天由辅导员审批，3 天以上报学院审批，返校后及时销假。' },
    { id: 'p7', title: '学生违纪处分规定', category: '处分', summary: '处分等级与期限', content: '处分分为警告、严重警告、记过、留校察看、开除学籍五级，处分期内不得评优。' },
    { id: 'p8', title: '宿舍安全管理制度', category: '宿舍', summary: '违禁电器与晚归', content: '宿舍禁止使用大功率电器，晚归需登记，连续晚归由辅导员约谈。' },
    { id: 'p9', title: '国家助学金评定细则', category: '资助', summary: '按困难等级发放', content: '国家助学金按家庭经济困难认定等级发放，每学年评定一次。' },
    { id: 'p10', title: '党团发展工作规范', category: '党团', summary: '入党积极分子的确定', content: '入党积极分子需经过推优、谈话、公示等程序，考察期不少于一年。' },
    { id: 'p11', title: '毕业生就业工作办法', category: '就业', summary: '签约与派遣', content: '毕业生就业协议签约后交学院审核，派遣报到证按毕业去向办理。' },
    { id: 'p12', title: '心理健康教育与咨询办法', category: '心理', summary: '咨询预约与保密', content: '学生可预约心理咨询，除危机情况外咨询内容保密。' }
  ]
}

const GOLDEN_BASE = [
  { query: '家庭困难能申请什么资助', expect: 'policy:p1' },
  { query: '挂科几门会学业预警', expect: 'policy:p3' },
  { query: '连续缺勤怎么处理', expect: 'policy:p4' },
  { query: '学生有自残倾向怎么办', expect: 'policy:p5' },
  { query: '评优有什么条件', expect: 'policy:p2' },
  // 扩充：口语化/改写/边界
  { query: '请三天假要找谁批', expect: 'policy:p6' },
  { query: '记过处分多久能评优', expect: 'policy:p7' },
  { query: '宿舍能不能用电饭锅', expect: 'policy:p8' },
  { query: '助学金每年评几次', expect: 'policy:p9' },
  { query: '入党积极分子要考察多久', expect: 'policy:p10' },
  { query: '就业协议找谁审核', expect: 'policy:p11' },
  { query: '心理咨询会告诉辅导员吗', expect: 'policy:p12' }
]

/**
 * 分层扩样：每个政策至少覆盖两种业务称呼 × 八种常见问法。
 * 这些是模板化合成问句，用于扩大召回稳定性样本；真实用户语料仍应继续追加。
 */
const EXPANSION_SUBJECTS = {
  'policy:p1': ['家庭经济困难认定', '困难生资助申请'],
  'policy:p2': ['评优评奖', '奖学金评优'],
  'policy:p3': ['学业预警', '挂科预警帮扶'],
  'policy:p4': ['考勤缺勤处理', '连续缺勤处理'],
  'policy:p5': ['心理危机干预', '学生自伤危机'],
  'policy:p6': ['学生请假审批', '三天以上请假'],
  'policy:p7': ['违纪处分', '记过处分'],
  'policy:p8': ['宿舍安全管理', '宿舍违禁电器'],
  'policy:p9': ['国家助学金评定', '助学金发放'],
  'policy:p10': ['入党积极分子确定', '党团发展程序'],
  'policy:p11': ['毕业生就业协议', '就业派遣手续'],
  'policy:p12': ['心理咨询预约', '心理咨询保密']
}

const EXPANSION_PATTERNS = [
  subject => `${subject}的申请条件是什么`,
  subject => `${subject}怎么办理`,
  subject => `${subject}找谁审批`,
  subject => `${subject}需要哪些材料`,
  subject => `${subject}什么时候能办`,
  subject => `请说明${subject}的流程`,
  subject => `我想了解${subject}`,
  subject => `${subject}有什么规定`
]

const GOLDEN_GENERATED = Object.entries(EXPANSION_SUBJECTS).flatMap(([expect, subjects]) =>
  subjects.flatMap(subject => EXPANSION_PATTERNS.map(make => ({ query: make(subject), expect })))
)

export const GOLDEN = [...GOLDEN_BASE, ...GOLDEN_GENERATED]
