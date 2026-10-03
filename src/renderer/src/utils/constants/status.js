/**
 * 状态字典
 * 参考辅导员平台 constants.js
 */

// 优先级
export const PRIOS = [
  { k: 'P0', n: '紧急', c: 'tag-red' },
  { k: 'P1', n: '常规', c: 'tag-amber' },
  { k: 'P2', n: '长期', c: 'tag' }
]
export const PRIO_MAP = Object.fromEntries(PRIOS.map(p => [p.k, p]))

// 任务来源
export const SOURCES = ['学校下发', '学院安排', '平台下发', '自主计划', '学生诉求']

// 谈话方式
export const TALK_WAYS = ['面谈', '电话', '线上', '家访', '集体']

// 家长联系方式 / 结果
//
// 这两组原来在 Pcontact.vue 和 utils/recordEditorFields.js 里**各写一份**，
// 值域还不一样：页面写「电话/微信/家访/家长会/其他」与「已联系/已解决/待跟进/
// 无法联系」，档案抽屉写「面谈/电话/线上」与「已联系/未接通/已反馈」。
// 于是同一个字段，在栏目页能选的选项和翻开学生档案能选的选项完全不同 ——
// 抽屉里的「未接通/已反馈」全项目没有任何地方写过，而页面按「已解决/待跟进」
// 判颜色，抽屉存进去的值一个都匹配不上。
export const PCONTACT_WAYS = ['电话', '微信', '家访', '家长会', '其他']
export const PCONTACT_RESULTS = ['已联系', '已解决', '待跟进', '无法联系']

// 学业预警状态
//
// 同理：Warnhelp.vue 统计「已帮扶」（演示数据也写它、AI 也数它），而档案抽屉的
// 下拉里没有这一项 —— 打开一条「已帮扶」记录再保存，状态就被静默改成了
// 「预警中」或「已解除」，统计里的已帮扶数跟着少一个。
export const WARNHELP_STATUS = ['预警中', '已帮扶', '已解除']

// 任务状态
export const STATUS_TXT = { todo: '待办', doing: '进行中', done: '已完成' }

// 在籍状态
export const ENROLL_STATUS = ['在读', '在籍在校', '在籍', '在校', '休学', '复学', '退学', '毕业', '结业']

// 节点重复规则
export const NODE_REPEAT = { none: '不重复', week: '每周', month: '每月', term: '每学期', year: '每年' }

// 心理危机预警
export const CRISIS_LEVELS = ['校级', '院级', '']
export const CRISIS_WAYS = ['学生自我报告', '心理普查发现', '其他人发现', '其他']

// 校外住宿
export const STU_TYPES = ['本科生', '研究生']
export const APPROVALS = ['审批通过', '审批中', '待审批', '未通过']

// 评优榜样
export const HONOR_TYPES = [
  { v: '先锋', n: '低空先锋' },
  { v: '德育', n: '德育之星' },
  { v: '智育', n: '智育之星' },
  { v: '体育', n: '体育之星' },
  { v: '美育', n: '美育之星' },
  { v: '劳育', n: '劳育之星' },
  { v: '奖学金', n: '奖学金' }
]
export const MORAL_LEVELS = ['优', '良', '及格', '']
export const POLITICS = ['中共党员', '中共预备党员', '入党积极分子', '共青团员', '群众', '其他']

// 家庭困难
export const FINANCE_TYPES = ['认定', '助学金', '勤工俭学', '困难补助']
export const FINANCE_LEVELS = ['特别困难', '困难', '一般困难']
export const FINANCE_STATUS = ['已发放', '待发放']

// 记过处分
export const DISCIPLINE_TYPES = ['警告', '严重警告', '记过', '留校察看', '开除学籍', '通报批评', '其他']
export const DISCIPLINE_REFLECTION = ['已按时上交', '未按时上交', '未要求']

// 科创竞赛
export const COMP_AWARD_LEVELS = ['国家级', '省级', '校级', '院级', '其他']
export const SCHOLARSHIP_LEVELS = ['国家级', '省级', '校级', '院级', '其他']