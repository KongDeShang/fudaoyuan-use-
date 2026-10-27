/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 长期记忆（第 4 期 4c）。
 *
 * ## 它解决的是什么
 *
 * 会话上下文只有最近三轮（见 chatSession 的 buildTurnHistory），而辅导员的工作是**重复的**：
 * 「我们班」永远是那几个班，「小王那个事」会连着问好几天。每次都让用户重新说一遍班名，
 * 是这个助手最容易被嫌弃的地方。
 *
 * ## 三条纪律（照旧：可审计优先）
 *
 * 1. **只记「用户说过的」**，不推断、不补全。记忆里的班级名必须**在名册里真实存在**
 *    （见 memoryExtract），否则「我们班」会被记成一个编出来的名字，之后每轮都带着它。
 * 2. **有界**：每类有名额上限，总额也有上限 —— 记忆会进每一轮的 prompt，
 *    无界的记忆等于每轮都在烧上下文（最小的档位只有 2048 token）。
 * 3. **可清空**：normalizeMemory 对任何垃圾输入都返回一份空记忆，绝不抛；
 *    用户说「忘记」时整块清掉（clearMemory）。
 *
 * ## 存储
 *
 * 复用 settings（`settings.aiMemory`）—— 与方案一致，不新开存储通道。
 * 读写都是**返回新对象**，不改原 settings（store 的写入必须走 markDirty 那一个口子）。
 */

/** 八类记忆。labels 是给人看的（设置页/界面回显），caps 是每类的名额上限。 */
export const MEMORY_KINDS = [
  { kind: 'class', label: '常问班级', cap: 5 },
  { kind: 'student', label: '关注学生', cap: 8 },
  { kind: 'topic', label: '常问主题', cap: 6 },
  { kind: 'shape', label: '偏好视角', cap: 4 },
  { kind: 'range', label: '常用时间范围', cap: 4 },
  { kind: 'habit', label: '常用入口', cap: 4 },
  { kind: 'note', label: '记下的事', cap: 8 },
  { kind: 'pending', label: '待办', cap: 6 }
]

const KIND_MAP = new Map(MEMORY_KINDS.map(k => [k.kind, k]))
/**
 * 记忆的形状（给 TS 用 —— `// @ts-check` 的文件里它们就是类型）。
 * 写在这里而不是各函数上重复一遍：`remember` 早先标的是 `@returns {object}`，
 * 于是调用方拿到的是一团 `object`，取 `.items` 都算猜（类型检查当场指出来的）。
 * @typedef {{kind:string, value:string, count:number, at:number}} MemoryItem
 * @typedef {{version:number, items:MemoryItem[], updatedAt:number}} Memory
 */

/** 一条记忆值最多这么多字：再长的「值」是别的东西，不是记忆 */
export const MAX_VALUE_CHARS = 40
/** 记忆块进 prompt 时的总字符上限（约等于给它的 token 预算） */
export const MAX_MEMORY_CHARS = 300

function normValue(/** @type {any} */ v) {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim()
  return s.length > MAX_VALUE_CHARS ? s.slice(0, MAX_VALUE_CHARS) : s
}

/** 空记忆。version 用来给以后改结构留余地（读到别的版本也能退化成空记忆，不炸）。 */
export function createMemory() {
  return { version: 1, items: [], updatedAt: 0 }
}

/**
 * 记一件事。已经有过就**累加次数并更新时间**（次数决定淘汰谁）。
 * @returns {Memory} 新的记忆对象（不改传入的那份）
 */
export function remember(/** @type {any} */ memory, /** @type {any} */ kind, /** @type {any} */ value, at = 0) {
  const meta = KIND_MAP.get(String(kind || ''))
  const v = normValue(value)
  if (!meta || !v) return normalizeMemory(memory)
  const base = normalizeMemory(memory)
  const items = base.items.map(it => ({ ...it }))
  const hit = items.find(it => it.kind === meta.kind && it.value === v)
  if (hit) {
    hit.count += 1
    hit.at = Number(at) || hit.at
  } else {
    items.push({ kind: meta.kind, value: v, count: 1, at: Number(at) || 0 })
  }
  // 超名额：先淘汰「用得最少」的，其次「最久没碰的」。同数同时间时保留先来的（稳定）。
  const same = items.filter(it => it.kind === meta.kind)
  if (same.length > meta.cap) {
    const worst = same.slice().sort((a, b) => (a.count - b.count) || (a.at - b.at))[0]
    const idx = items.indexOf(worst)
    if (idx >= 0) items.splice(idx, 1)
  }
  return { version: 1, items, updatedAt: Number(at) || base.updatedAt }
}

/** 忘掉一条（用户点名要忘的时候用） */
export function forget(/** @type {any} */ memory, /** @type {any} */ kind, /** @type {any} */ value) {
  const v = normValue(value)
  const base = normalizeMemory(memory)
  return {
    version: 1,
    items: base.items.filter(it => !(it.kind === kind && it.value === v)),
    updatedAt: base.updatedAt
  }
}

/** 整块清空（「忘记我说过的」） */
export function clearMemory() {
  return createMemory()
}

/**
 * 把任何输入收成一份**合法**的记忆。垃圾输入 → 空记忆，**不抛**。
 * 记忆是从 settings 里读出来的，而 settings 可能被手改、被旧版本写过、被导入的备份覆盖 ——
 * 这里必须能容忍所有这些，否则一个坏字段会让整个 AI 面板起不来。
 */
export function normalizeMemory(/** @type {any} */ raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return createMemory()
  const list = Array.isArray(raw.items) ? raw.items : []
  const items = []
  const seen = new Set()
  for (const it of list) {
    if (!it || typeof it !== 'object') continue
    const meta = KIND_MAP.get(String(it.kind || ''))
    const v = normValue(it.value)
    if (!meta || !v) continue
    const key = meta.kind + '\u0000' + v
    if (seen.has(key)) continue
    seen.add(key)
    const count = Number(it.count)
    const at = Number(it.at)
    items.push({
      kind: meta.kind,
      value: v,
      count: Number.isFinite(count) && count > 0 ? Math.floor(count) : 1,
      at: Number.isFinite(at) && at > 0 ? at : 0
    })
  }
  const at = Number(raw.updatedAt)
  return { version: 1, items, updatedAt: Number.isFinite(at) && at > 0 ? at : 0 }
}

/** 从 settings 里读记忆（没有就是空记忆） */
export function readMemory(/** @type {any} */ settings) {
  return normalizeMemory(settings && settings.aiMemory)
}

/** 把记忆写回 settings：**返回新对象**，不改传入的那份（写入必须走 store 的那一个口子） */
export function writeMemory(/** @type {any} */ settings, /** @type {any} */ memory) {
  return { ...(settings || {}), aiMemory: normalizeMemory(memory) }
}

/**
 * 把记忆按类别归好组（设置页的「记忆管理」直接用）。
 *
 * 放在这里而不是组件里：**顺序与过滤是有口径的** —— 按 `MEMORY_KINDS` 的声明顺序
 * （与界面上的分组一致），空类别不出现，类别内按「用得多的在前」。
 * 写在组件里就成了又一份口径，改了一处忘了另一处。
 *
 * @returns {Array<{kind:string,label:string,items:Array<any>}>}
 */
export function groupMemory (/** @type {any} */ memory) {
  const base = normalizeMemory(memory)
  return MEMORY_KINDS
    .map(meta => ({
      kind: meta.kind,
      label: meta.label,
      items: base.items
        .filter(it => it.kind === meta.kind)
        .sort((a, b) => (b.count - a.count) || (b.at - a.at))
    }))
    .filter(g => g.items.length)
}
/**
 * 把记忆渲染成给模型看的几行。
 *
 * 三件事必须做到：
 *   · 按次数排序（常用的在前）；
 *   · 每类最多列 maxPerKind 条，并**说明还有几条没列**（不能悄悄少）；
 *   · 总字数超过 maxChars 就停止追加（小档位的上下文很紧）。
 */
export function memoryLines(/** @type {any} */ memory, { maxPerKind = 3, maxChars = MAX_MEMORY_CHARS } = {}) {
  const base = normalizeMemory(memory)
  const out = []
  let used = 0
  for (const meta of MEMORY_KINDS) {
    const items = base.items
      .filter(it => it.kind === meta.kind)
      .sort((a, b) => (b.count - a.count) || (b.at - a.at))
    if (!items.length) continue
    const shown = items.slice(0, maxPerKind).map(it => it.value).join('、')
    const rest = items.length - Math.min(items.length, maxPerKind)
    const line = meta.label + '：' + shown + (rest > 0 ? '（另有 ' + rest + ' 条）' : '')
    if (used + line.length <= maxChars) {
      used += line.length
      out.push(line)
      continue
    }
    // 装不下就**截断**，而不是整条丢掉 —— 一行都不给等于记忆失效，
    // 而「最常用的那一类」恰恰是最该出现的那条。截断后仍不超上限。
    if (!out.length && maxChars > 1) {
      out.push(line.slice(0, maxChars - 1) + '…')
    }
    break
  }
  return out
}
