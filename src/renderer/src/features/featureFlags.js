/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 产品档位开关表（批次 0 · P-01）
 *
 * 一件事只在一处定义：**哪个功能属于哪一档**。界面（隐藏/降级/禁用+升级提示）、
 * 路由守卫、后续每个功能的开发，全部读这一张表 —— 分散成"某页面自己 if 一下"
 * 是这类系统最常见的烂法：加一个功能要改五处，漏一处就是"这个页面在基础版里
 * 能用、那个页面不能用"，而两边都不报错。
 *
 * ── 三个已确认的产品原则（改代码前先读）────────────────────────
 *   · **高版本包含低版本**：专业版 = 标准版 + 协作，旗舰版 = 专业版 + 校内模型。
 *     所以每个功能的 `tiers` 必是**后缀**（见 from()），这条有不变量用例钉着 ——
 *     哪天有人把某功能的旗舰版关掉、专业版开着，那是定价体系塌了，不是配置。
 *   · **基础版完整可用**：它是完整的运维工具（档案 CRUD、手动记录、导出、
 *     备份恢复），不是 Demo。所以基础版缺的只有 AI / 高级功能，没有"数据少一半"。
 *   · **数据不分档**：差异在功能、不在数据量。升降级零数据迁移 ——
 *     这也是为什么这张表里**没有**任何跟条数/容量有关的开关。
 *
 * ── 降级策略（`fallback`）────────────────────────────────────
 * 不含这个功能时**怎么办**，不是一个"没有"就完事 —— 每种降级都是产品决定：
 *   hide      整块藏起来（用户看不见，也就不困惑"为什么这里是灰的"）
 *   disabled  画出来但禁用（它是这个页面的核心，藏着反而像坏了）
 *   text      降级成纯文字（HTML 报告 → 只有正文）
 *   keyword   降级成关键词检索（RAG → 关键词模式）
 *   manual    降级成手动（自动采集 → 手动填；自动更新 → 手动下载）
 *   limit     限量（模型档位 → 只让下最小的那个）
 *   basic     降级成基础版那份（操作日志 → 只有"谁改了哪条"，没有字段级 diff）
 * 界面按它决定画什么，**不许**在这里之外另写一套"哪些功能能用"的判断。
 */

/** 档位 id（顺序即档次高低，见 tierService 的 TIER_RANK） */
export const TIER_IDS = ['basic', 'standard', 'pro', 'flagship']

/**
 * 档位中文名（用户拍板：免费版→基础版、校级版→旗舰版）。
 * 「免费」两个字不写进产品名 —— 对外报价时"基础版"比"免费版"好讲。
 */
export const TIER_NAMES = {
  basic: '基础版',
  standard: '标准版',
  pro: '专业版',
  flagship: '旗舰版'
}

/**
 * 从某一档起都有（含该档）。高版本包含低版本，所以只要写"从哪档开始"。
 * @param {string} fromTier 最低包含它的档位
 * @param {string} level 该功能的级别（默认 full）
 */
function from(fromTier, level = 'full') {
  const i = TIER_IDS.indexOf(fromTier)
  const out = {}
  TIER_IDS.forEach((t, j) => { out[t] = j >= i ? level : null })
  return out
}

/**
 * 降级策略白名单（界面按它分支，写错一个字符串就是一块空白 ——
 * 而"分支落空"这种错在界面上表现为"这一块没画出来"，不报错、不提示）。
 * 写这条白名单时漏了 `basic` 一次，是测试当场逮住的。
 */
export const FALLBACKS = ['hide', 'disabled', 'text', 'keyword', 'manual', 'limit', 'basic']

/**
 * 开关表。一行对应《下一阶段总计划》「核心开关一览」里的一行，逐行核对过。
 *
 * 字段：
 *   key        开关名，`域.功能`。**一旦上线不许改**（界面偏好、诊断包要认它）
 *   name       界面上说的名字（升级提示里要用，必须是人话）
 *   desc       一句话说清这个功能干什么 —— 升级引导要靠它把好处讲出来
 *   category   分组，只影响"升级引导"里的归类展示
 *   tiers      档位 → 级别。null/不写 = 这一档没有；'full' = 完整；
 *              其它字符串 = 该档的功能深浅（'basic'/'keyword'/'manual'/'4b'…），
 *              **由功能自己解释**，界面原样显示。这一栏就是那张表的行。
 *   fallback   不含它时的降级策略（见文件头）
 *   upgradeHint 升级引导里那句话。规矩是「不说没权限、说升级」——
 *              写"你无权使用"是把用户堵在门外，写"升级到标准版就能…"才是路
 */
export const FEATURE_FLAGS = [
  {
    key: 'ai.chat',
    name: 'AI 对话',
    desc: '用自然语言查学生、班级和各类记录，并继续追问',
    category: 'AI',
    tiers: from('standard'),
    fallback: 'hide',
    upgradeHint: '升级到标准版，可以使用 AI 对话'
  },
  {
    key: 'ai.advancedQuery',
    name: '聚合查询',
    desc: '按学生/班级聚合着问：谁挂科最多、哪个班缺勤率最高',
    category: 'AI',
    tiers: from('standard'),
    fallback: 'disabled',
    upgradeHint: '升级到标准版，就能让学生和班级之间直接比、直接排'
  },
  {
    key: 'ai.htmlReport',
    name: 'HTML 报告',
    desc: '把长回答排成一份带卡片的报告页，图表看得全、能打印存档',
    category: 'AI',
    tiers: from('standard'),
    fallback: 'text',
    upgradeHint: '升级到标准版，长回答可以排成带图表的报告页'
  },
  {
    key: 'ai.smartRecommend',
    name: '智能推荐问法',
    desc: '按当前页面的数据和时间点，推荐现在最该问的那几个问题',
    category: 'AI',
    tiers: from('standard'),
    fallback: 'hide',
    upgradeHint: '升级到标准版，助手会按你眼前的数据推荐该问什么'
  },
  {
    key: 'ai.precisionJump',
    name: '精准跳转',
    desc: '回答里的学生和班级可以直接点，跳到档案抽屉的对应页签',
    category: 'AI',
    tiers: from('standard'),
    fallback: 'hide',
    upgradeHint: '升级到标准版，回答里的人名可以点开直接看档案'
  },
  {
    key: 'ai.selectionAsk',
    name: '选中问 AI',
    desc: '在页面上选一段文字，就地提问',
    category: 'AI',
    tiers: from('standard'),
    fallback: 'hide',
    upgradeHint: '升级到标准版，选中一段文字就能就地提问'
  },
  {
    key: 'ai.nlWrite',
    name: '自然语言写改',
    desc: '用一句话录入或修改记录，AI 先给你看清楚改什么再落库',
    category: 'AI',
    tiers: from('standard'),
    fallback: 'disabled',
    upgradeHint: '升级到标准版，可以用一句话录入和修改记录'
  },
  {
    key: 'ai.rag',
    name: '知识库检索',
    desc: '政策文件、制度条目按语义检索，回答带出处',
    category: 'AI',
    // 基础版不提供 AI；标准版起给完整语义检索
    tiers: from('standard'),
    fallback: 'hide',
    upgradeHint: '升级到标准版，政策检索从"对关键词"升级成"懂意思"'
  },
  {
    key: 'ai.modelTier',
    name: '模型档位上限',
    desc: '能下载并运行多大的本地模型',
    category: 'AI',
    // 这一条不是"有没有"，是"能到多大" —— 深浅逐档写全。
    // ⚠️ 级别的字面量（'0.5b' / '4b' / 'unlimited'）是**数据键**，不是随手写的文案：
    //    `tierService.MODEL_TIER_BY_LEVEL` 与 `tierDoc.LEVEL_LABELS` 都按它取值，
    //    改一处就得改那两处（tests/tierNamingDrift.test.js 钉着）。
    //    这里曾经是 '3b' —— v2.4 把档位从 Qwen2.5-3B/7B 换成 Qwen3-4B/8B 之后漏改的那批之一。
    tiers: { basic: '0.5b', standard: '4b', pro: 'unlimited', flagship: 'unlimited' },
    fallback: 'limit',
    upgradeHint: '升级到专业版，可以下载更大的本地模型（4B/8B）'
  },
  {
    key: 'student.profile',
    name: '学生画像页',
    desc: '档案抽屉里多一个「画像」页签：核心标签 + 六宫格指标 + 风险雷达',
    category: '学生',
    tiers: from('standard'),
    fallback: 'hide',
    upgradeHint: '升级到标准版，每个学生多一页画像和风险雷达'
  },
  {
    key: 'policy.library',
    name: '政策文件库',
    desc: '把政策文件存进本机、按条目检索，回答可以链到出处',
    category: '政策',
    tiers: from('standard'),
    fallback: 'hide',
    upgradeHint: '升级到标准版，可以建自己的政策文件库'
  },
  {
    key: 'policy.autoFetch',
    name: '政策自动采集',
    desc: '定时从学校公开页抓取政策更新',
    category: '政策',
    tiers: { ...from('standard'), basic: 'manual' },
    fallback: 'manual',
    upgradeHint: '升级到标准版，政策更新可以自动采集，不用手动贴'
  },
  {
    key: 'logs.audit',
    name: '操作日志',
    desc: '谁在什么时候改了哪条记录、改了哪个字段',
    category: '日志',
    // 基础版给"谁改了哪条"的基础列表，标准版起给字段级 diff 与筛选
    tiers: { ...from('standard'), basic: 'basic' },
    fallback: 'basic',
    upgradeHint: '升级到标准版，操作日志能细到"改了哪个字段、从什么改成什么"'
  },
  {
    key: 'update.auto',
    name: '自动更新',
    desc: '有新版本时应用内提示并一键更新',
    category: '系统',
    tiers: from('standard'),
    fallback: 'manual',
    upgradeHint: '升级到标准版，新版本可以在应用里一键更新'
  },
  {
    key: 'sync.lan',
    name: '局域网同步',
    desc: '几台电脑在同一个局域网里直连同步数据',
    category: '协作',
    tiers: from('pro'),
    fallback: 'hide',
    upgradeHint: '升级到专业版，几台电脑可以局域网直连同步'
  },
  {
    key: 'role.cadre',
    name: '班干部角色',
    desc: '给班干部开受限账号，只能填自己负责的那部分',
    category: '协作',
    tiers: from('pro'),
    fallback: 'hide',
    upgradeHint: '升级到专业版，可以给班干部开受限账号'
  },
  {
    key: 'sync.mobile',
    name: '手机移动端',
    desc: '在手机上查看学生、考勤和待办，与桌面端同步',
    category: '协作',
    tiers: from('pro'),
    fallback: 'hide',
    upgradeHint: '升级到专业版，可以在手机上继续处理学生工作'
  },
  {
    key: 'server.model',
    name: '校内自部署模型',
    desc: '由学校自己的服务器提供模型推理与统一管理',
    category: '部署',
    tiers: from('flagship'),
    fallback: 'hide',
    upgradeHint: '升级到旗舰版，可以在校内服务器部署模型'
  }
]

/**
 * 计划里那张表还有一行 `logs.sensitive`（敏感访问日志），**这里故意没有**：
 * 批次四已决定砍掉（默认关闭 + 单独记一份敏感访问，收益不值得多一套存储）。
 * 留着它只会让"开关表里有一个永远为假的项"，下一个人还得去查为什么。
 */

const BY_KEY = new Map(FEATURE_FLAGS.map(f => [f.key, f]))

/** 按 key 取开关定义；不认识的 key 返回 null（调用方必须处理，不许静默当"有"） */
export function featureOf(key) {
  return BY_KEY.get(key) || null
}

/** 全部开关 key（诊断包、测试用） */
export function featureKeys() {
  return FEATURE_FLAGS.map(f => f.key)
}
