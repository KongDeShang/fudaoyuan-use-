/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 确定性层的装配口与公共小工具
 *
 * 契约的**装配**（lines → text/plain/numbers）与几个公共小工具。
  输出契约本身写在 answer.js 文件头，这里只放"谁来装配"这一件事。
 *
 * 本文件是第 5 批从 ai/answer.js（原 1575 行）拆出来的：**没有改一行逻辑**，
 * 只是把一组内聚的函数搬到一个能单独读、单独测的地方。对外接口不变 ——
 * 原先从 './ai/answer' 能拿到的东西，answer.js 仍然原样 re-export。
 */

import { extractNumbers } from './narrateValidators'
// 「接下来可以问什么」的追问生成（答案级的兜底，见下面 suggest 那一行）
import { followUpsFor } from './answerFollowups'

export const ANSWER_CONTRACT_VERSION = 1

/* ────────────────────────────── 公共小工具 ────────────────────────────── */

/** 姓名脱敏：保留姓氏，其余打码。单字姓名不处理（打码后无法辨认）。 */
export function maskName(/** @type {any} */ name) {
  const s = String(name || '')
  if (s.length <= 1) return s
  return s[0] + '*'.repeat(s.length - 1)
}

/** 拼一段人话：把非空项用「、」连起来 */
/** @param {any} list */
function joinNames(list) {
  return list.filter(Boolean).join('、')
}

/** 取前 n 个人名，多出来的用「等 N 人」收尾（隐私开关已删除，一律显示全名） */
export function nameList(/** @type {any} */ records, /** @type {any} */ getName, /** @type {any} */ opts, max = 5) {
  const names = records.map((/** @type {any} */ r) => String(getName(r) || '')).filter(Boolean)
  if (names.length <= max) return joinNames(names)
  return `${joinNames(names.slice(0, max))} 等 ${names.length} 人`
}

/* ────────────────────────────── 契约装配 ────────────────────────────── */

/**
 * 由 lines 装配最终答案。text / plain / numbers 三者由同一组 lines 派生，
 * 数字集合天然一致（见文件头说明）。
 *
 * 导出是给**同契约的其它产出方**用的（当前是 3.4 的本地模型查询）：它必须走
 * 同一个装配口，才能让 text/plain/numbers 的派生、以及
 * `narratable = 显式值 !== false && !containsNames` 这条闸门与规则层一字不差。
 * 另起一份装配，就等于在"带姓名的结论不许进叙述层"这条铁律上开一个洞。
 */
export function assembleAnswer(/** @type {any} */ id, /** @type {any} */ title, /** @type {any} */ draft) {
  const lines = (draft.lines || []).map((/** @type {any} */ s) => String(s || '').trim().replace(/[。；;]+$/, '')).filter(Boolean)
  const plain = lines.join('；')
  const containsNames = !!draft.containsNames
  const cards = Array.isArray(draft.cards) ? draft.cards : []
  // 真实执行足迹（第 1 期 · 去假）：构建器自己 push 的步骤原样带出去，
  // 与 agentLoop 的 transcript **同构** —— 面板零改动就能渲染。
  // 没有足迹的构建器给 null（不是空数组）：chatSession 据此退到"按答案还原"那条老路。
  let steps = Array.isArray(draft.steps) && draft.steps.length ? draft.steps.slice() : null
  if (steps && cards.length) {
    // 收尾那句统一在这里补：每张卡都是这次真算出来的，数量也照实说
    steps.push({ role: 'notice', text: `已整理成 ${cards.length} 张数据卡片` })
  }
  return {
    id,
    // 「接下来可以问什么」的可点选项（当前只有兜底回答带）。放在答案上而不是让界面
    // 自己猜：兜底那一句"我答不了"和"那你能答什么"必须来自同一处，否则界面给的按钮
    // 与正文说的能力是两份各自演化的清单。
    // 只在 lines 之外单独成一列 —— 它不进 text/plain，**不参与数字白名单**：
    // 这些是问法不是结论，用户点下去之后才由 answerQuestion 现算。
    // 兜底补一次追问：数据类意图的 draft 自己不带 suggest（只有多意图合并、
    // 学生类、兜底那三条路在调用点传），于是"考勤怎么样"这类最常见的问题
    // 反而没有"接下来可以问什么"。放在**这个漏斗**里补，一处覆盖全部路径。
    // 显式传了的照旧优先（pickSuggest 会过滤掉空的）。
    //
    // ⚠️ 这里**不能**写 `pickSuggest(draft.suggest) || followUpsFor([id])`（审计 M8）：
    // `pickSuggest` 恒返回**数组**，而空数组在 JS 里是真值 —— `[] || x` 永远是 `[]`，
    // 右边那句一次都不会执行。表现是"数据类意图的回答永远没有'接下来可以问什么'"，
    // 而上面那句注释却写着"一处覆盖全部路径"。按**长度**回退才是本意。
    suggest: (() => {
      const explicit = pickSuggest(draft.suggest)
      if (draft.suppressSuggest) return explicit
      return explicit.length ? explicit : followUpsFor([id])
    })(),
    // 这句问法是"没头没尾"（"我该怎么办"）还是"跑题"（"今天天气"）。
    // 界面据此换兜底块的引导语；两句话该说的话不一样，答案层比界面更清楚是哪一种。
    clarify: !!draft.clarify,
    // 命中的全部意图。合并作答时 `id` 只是第一个，光看它分不清"这一句答了几件事"——
    // 评测集和"答了哪几个域"的展示都要这个。缺省时退回 [id]，保持单意图的老样子。
    ids: Array.isArray(draft.ids) && draft.ids.length ? draft.ids : [id],
    title,
    text: lines.join('\n'),
    plain,
    numbers: extractNumbers(plain),
    refs: draft.refs || [],
    // 结构化卡片（3c-2）：与 lines 是**同一批数字的两种摆法**，不是第二份数据。
    // 单意图最多一张；合并作答时按栏目顺序排开。放在这里而不是让界面从 text 里
    // 反解数字 —— 反解会引入第二套解析规则，和图上的数就此分成两份。
    cards,
    // 真实足迹（见上）：null = 这一条没有手写足迹，由 chatSession 兜底还原
    steps,
    // 这一份是按哪种视角答的（'rank'|'group'|'trend'|'compare'），概览是 null。
    // 界面据此把"换个视角"的按钮里**当前这个**去掉（3c-3）—— 不写在这里的话
    // 界面只能从权威结论那段文字里猜，而猜错的表现是"按钮点了没反应"。
    shapeMode: draft.shapeMode || null,
    // 显式 false 优先；containsNames 只标记"结论里有真实姓名"（2026-11-03 批 2 起
    // 这不再等于"永不送叙述层"：narrateMessage 有名单时会先做 {{s1}} 占位符化，
    // 真名不进 prompt——见 narrate.js 的 anonymizeNames 与 narrateMessage 的闸门）。
    // 这里仍然把 narratable 压成 false：叙述的**放行决策**收在 narrateMessage 一处
    // （它才知道名单可不可得），装配口不猜。
    narratable: draft.narratable !== false && !containsNames,
    // 单独暴露"结论里有没有真实姓名"：narrateMessage 据此决定走占位符化路径还是
    // 旧的不送路径，界面据此选回退文案。narratable 为假有两种原因，
    // 只给一个布尔值它们就分不清了。
    containsNames,
    // 这一句是**"我答不了"的兜底**，界面据此决定要不要把原因指向档位
    // （气泡下面挂「看档位对比」，见 answerBuilders 的 tierGapLines）。
    // 由产出方显式置上，装配口只负责透传：**不能**用 `id === 'help'` 代替 ——
    // 那个 id 同时被三种东西用着（兜底 / "你说的是哪位学生"的反问 /
    // 写操作参数不全），后两种该说的是别的话。
    tierGap: !!draft.tierGap,
    isEmpty: !!draft.isEmpty,
    // 结构化失败引导（v2.7.1 · B2）：界面与埋点可读这一段，
    // 但正文仍以 lines 为唯一来源，避免出现两套互相不一致的失败文案。
    failureGuide: draft.failureGuide || null
  }
}

/**
 * 兜底建议按钮的净化：只收 `{label, text}` 两个字符串字段。
 *
 * 这排按钮会出现在**用户眼前**，而它的来源可能是一张按页面拼出来的清单 ——
 * 形状不对的条目宁可不显示，也不要渲染出一个点不动的空按钮。
 */
/**
 * 兜底建议按钮的净化：只收 `{label, text}` 两个字符串字段。
 *
 * 这排按钮会出现在**用户眼前**，而它的来源可能是一张按页面拼出来的清单 ——
 * 形状不对的条目宁可不显示，也不要渲染出一个点不动的空按钮。
 *
 * ⚠️ **空串也是字符串**，所以光判 `typeof === 'string'` 不够（审计 M8 顺带发现）：
 * `{label:'', text:''}` 会一路通过、在界面上画成一个**点不动的空按钮**，
 * 而"渲染出点不动的空按钮"正是这条净化本该拦下的故障。判定改成"非空"，
 * 顺手去掉首尾空白（否则按钮文字会莫名其妙地偏一点）。
 */
export function pickSuggest(/** @type {any} */ list) {
  const arr = Array.isArray(list) ? list : []
  return arr
    .filter(q => q && typeof q.label === 'string' && typeof q.text === 'string')
    .map(q => ({ label: q.label.trim(), text: q.text.trim() }))
    .filter(q => q.label && q.text)
}
