/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 双轨核对器（第 1 期 · 幻觉防御的核心）。
 *
 * 两条轨道：**规则层算出的权威数字**（authority）与**模型叙述里的数字断言**（assertions）。
 * 这个文件只负责「核对出哪些对不上」——**不决定怎么办**。判定与处置策略在 answerGuard.js，
 * 那里按 kind 分配严重度与动作。分开的理由：同一次核对，叙述路径要严（错一个字就回退），
 * 将来 Agent 路径可能要宽（新数字标注待核实即可）。核对的事实只有一份，策略可以有两套。
 *
 * 能核对出的五类（前四类由 tests/narrationVerifier.test.js 的对抗用例逐类钉住）：
 *   ① unknown-number     模型新造了权威里没有的数字；
 *   ② unit-mismatch      数字对、单位错（15% 写成 15 人）——「数字对但事实错」的典型；
 *   ③ direction-conflict 数字对、方向反（下降写成上升）——只比数字集合永远拦不住的那类；
 *   ④ entity-violation   提到了权威事实之外的学生/班级（数据里存在、但不在这次的事实里）；
 *   ⑤ invariant          值本身不成立（百分比超出 0~100、数量为负）。
 *
 * 已知不覆盖：并列句里的语义对调（「有 2 条待跟进，已结案 1 条」改成「已结案的 1 条待跟进」）
 * —— 数字全在、单位对、方向词也没有，这层判 PASS。这条在 narrate.js 的文件头里也记着，
 * 处置办法是「润色文本一个字都不进复制/待办/报告页」，不是假装拦住了。
 */
import { extractAssertions, directionIn } from './numberAssertions'
import { checkInvariants } from './invariants'

/**
 * 从权威结论文本建一份核对底稿。
 *
 * @param {string} conclusionText 规则层结论的纯文本
 * @param {object} [opts]
 * @param {string[]} [opts.entities] 这次事实里允许出现的学生/班级名
 * @returns {{text:string, numbers:Array<any>, entities:string[]}}
 */
export function buildAuthority(conclusionText, { entities = [] } = {}) {
  const text = String(conclusionText || '')
  return {
    text,
    numbers: extractAssertions(text).map(a => ({
      value: a.value,
      unit: a.unit,
      raw: a.raw,
      // 权威那一句自己的方向：核对生成文本的方向时要拿它当基准
      trend: directionIn(a.sentence)
    })),
    entities: [...new Set(entities.map(e => String(e || '')).filter(Boolean))]
  }
}

/** 值相同即算同一个数（15 与 15.0 是同一个），单位另算 */
/** @param {any} a @param {any} b */
function sameValue(a, b) {
  return Number.isFinite(a) && Number.isFinite(b) && a === b
}

/** 计数类同义量词组：等价只在这几组内成立（「条成绩」=「科次成绩」）。 */
const COUNT_UNIT_GROUPS = [
  ['条', '科次', '门次', '个', '项'],
  ['人', '名']
]

/** @param {string} a @param {string} b */
function sameCountUnit(a, b) {
  return COUNT_UNIT_GROUPS.some(g => g.includes(a) && g.includes(b))
}

/**
 * 核对。
 *
 * 参数写成「可缺省」是与实现对上的：签名里是 `= {}`，空调用会得到一份空结果，
 * 不会抛。类型上照实说，就能让 TS 去管**属性名写错**这类真问题（下面 authority.numbers 就是它抓的）。
 *
 * @param {{text?:string, authority?:{text?:string, numbers?:Array<any>, entities?:string[]}, knownEntities?:string[]}} [o]
 *   text 模型生成的文本；authority 是 buildAuthority() 的产出；
 *   knownEntities 是数据里**全部**名字（用来发现「提到了不在本次事实里的人」）
 * @returns {{issues:Array<any>, assertions:Array<any>}}
 */
export function verifyNarration({ text, authority, knownEntities = [] } = {}) {
  const t = String(text || '')
  const auth = authority || { text: '', numbers: [], entities: [] }
  const pool = Array.isArray(auth.numbers) ? auth.numbers : []
  const issues = []
  const assertions = extractAssertions(t)

  for (const a of assertions) {
    const hit = pool.find(n => sameValue(n.value, a.value))
    if (!hit) {
      issues.push({ kind: 'unknown-number', raw: a.raw, value: a.value, sentence: a.sentence })
      continue
    }
    // 单位：只在两边都写了单位时比 —— 权威没写单位（如「共 3」）不比，免得凭空判错。
    // **同义量词等价**（2026-11-03 深度测试实测）：规则说「2 条成绩」、模型说
    // 「2 科次」——数字对、事实对，只是换了中文量词，判 unit-mismatch 属于误杀。
    // 等价只给"计数类量词"：真正的度量单位（% / 分 / 人次 / 元…）仍严格比对，
    // 「15%」写成「15 人」照样拦（那条对抗用例继续钉着）。
    if (hit.unit && a.unit && hit.unit !== a.unit && !sameCountUnit(hit.unit, a.unit)) {
      issues.push({ kind: 'unit-mismatch', raw: a.raw + a.unit, expected: hit.raw + hit.unit, sentence: a.sentence })
      continue
    }
    // 方向：权威那一句有方向、生成这一句也有方向，且互不相同时才算冲突
    const said = directionIn(a.sentence)
    if (said && hit.trend && said !== hit.trend) {
      issues.push({ kind: 'direction-conflict', raw: a.raw, said, expected: hit.trend, sentence: a.sentence })
    }
  }

  // 编造实体：数据里存在的名字，出现在文本里、却不在这次事实的允许集里
  const allowed = new Set(auth.entities)
  const names = [...new Set(knownEntities.map(n => String(n || '')))]
    .filter(n => n.length >= 2)
    .sort((a, b) => b.length - a.length)
  for (const n of names) {
    if (allowed.has(n)) continue
    if (t.includes(n)) issues.push({ kind: 'entity-violation', name: n })
  }

  for (const v of checkInvariants(assertions).violations) {
    issues.push({ kind: 'invariant', invariant: v.kind, raw: v.raw, detail: v.detail })
  }

  return { issues, assertions }
}

/**
 * 占位符回填（第 1 期）：模型写 `{{n1}}` 表示「结论里第 1 个数字」。
 *
 * 为什么要有这条路：让模型**别写数字**、只写槽位，再由我们填权威原值，是把
 * 「数字可能写错」直接变成「数字不可能写错」—— 比事后核对更强的一层。
 *
 * 但**不强制**：小模型未必每次都听劝，而强制（写错就回退）会让润色层大面积失效。
 * 所以两条路都留着：写了占位符就回填，照抄数字的老路继续走事后核对。
 * 越界的占位符（`{{n9}}`）原样留着 —— 它里面的数字会被 unknown-number 判回退，
 * 这正是我们想看到的结局（宁可不润色）。
 *
 * @returns {{text:string, used:number}} used = 成功回填了几个
 */
export function applyPlaceholders(/** @type {any} */ text, /** @type {any} */ authority) {
  const pool = (authority && authority.numbers) || []
  let used = 0
  const out = String(text || '').replace(/\{\{n(\d+)\}\}/gi, (m, d) => {
    const hit = pool[Number(d) - 1]
    if (!hit) return m
    used += 1
    return String(hit.raw) + String(hit.unit || '')
  })
  return { text: out, used }
}
