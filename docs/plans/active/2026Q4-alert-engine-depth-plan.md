# 预警引擎深度增强计划（v1）

> 状态：**已定稿（未开工）**
> 日期：2026-10-24
> 基线：v3.1.1
> 范围：`ai-core/alertRules.js` 的归因、时序、组合、优先级与动作；预警面板与档案抽屉的展示
> 非目标：模型参与判定、改考勤口径、AI 会话记忆、一页纸导出、新增运行时依赖

---

## 1. Context：为什么要做

现行规则引擎是「单规则独立判定」：

- 15 条规则各判各的，同一名学生可能同时命中 5 条，界面只平铺 5 行，**看不出它们是不是同一件事**；
- 每条命中只有一句 `message`，回答的是「发生了什么」，不回答「**凭什么这么判**」；
- 判定只看「当前快照」，**不看走势**（绩点连续下滑、缺勤逐步升级、谈话频率归零都不会单独报）；
- 排序只有 `critical → warning → info`，同级内**没有优先级**；
- 命中之后没有「下一步」，用户还得自己想去找哪一页、填什么。

目标是在**不改既有规则语义**的前提下补四层：**归因（why）→ 时序（trend）→ 组合（combo）→ 优先级与动作（score / actions）**，让首页、预警面板、档案抽屉都能回答「为什么、有多急、先做什么」。

---

## 2. 已核对的现状（事实基线）

| # | 事实 | 位置 |
|---|---|---|
| 1 | `buildContext` 每次建 8 类关联索引，返回 **29 个字段** | [alertRules.js](../../../src/renderer/src/ai-core/alertRules.js#L331-L554) |
| 2 | `daysSinceLastTalk` / `daysSinceLastRecord` 无数据时用 **999 哨兵**，测试显式锁定，文案必须改看 `hasTalk` / `hasRecord` | L360-366、L510-514 |
| 3 | `consecutiveAbsent` 数的是**记录条数**，不是天数；跨天请假是一条记录带区间（已知待裁决问题） | L430-441 |
| 4 | `monthAttendanceRate` 的分母是「异常记录条数」，**不是出勤率**，规则已 `enabled:false` | L450-462、L183-200 |
| 5 | `scanAlerts` 输出 `id / ruleId / ruleName / severity / category / bucket / studentId / studentName / message / suggestion`，仅按 severity 排序 | L563-598 |
| 6 | 真实实现已迁到 `ai-core`，`utils/alertRules.js` 只是 `export *` 兼容层；测试从兼容层导入 | [compat](../../../src/renderer/src/utils/alertRules.js) |
| 7 | 关键词只扫「最近 5 条谈话」，**不看日期** → 两年前的记录也会永久命中 | L369-394 |
| 8 | 28 个文件引用 `scanAlerts / buildContext / getRuleCount`，关键消费方：`useDashboard`（risk/gap 分桶）、`alertPanel`（按 ruleId 汇总）、`proactiveSuggest`（top3、每生 1 条）、`alertTrend`（localStorage 按 ruleId 存 90 天）、`riskRadar`（只用 ctx）、档案抽屉（只用 ctx） | 全仓 |
| 9 | 规则开关/阈值 UI 已在批次六**整卡撤掉**（写入的 `disabled` 无人读取）；`settings.alertRules` 只有阈值键仍被读 | [SettingsProfilePane.vue](../../../src/renderer/src/components/settings/SettingsProfilePane.vue#L179-L190) |
| 10 | 档案抽屉「画像」页已有 **事实 / 风险 / 行动** 三段；风险段是五维雷达 + 综合等级（1–5 级），行动段是 `nextActionsForStudent` | [StudentProfileDrawer.vue](../../../src/renderer/src/components/student/StudentProfileDrawer.vue#L124-L297)、[studentProfileInsights.js](../../../src/renderer/src/utils/studentProfileInsights.js#L251) |
| 11 | 写入唯一链路：`proposeWrite` → `pendingWrites` → `confirmWrite` → `validateWrite` → `applyWrite`；处分/资助/改档案/改课程为高风险工具 | [writeConfirm.js](../../../src/renderer/src/utils/ai/writeConfirm.js#L44-L80) |
| 12 | 成绩统一走 `computeScoreStats`；学期工具在 `utils/term.js`（`termOf / termRank / termsInUse`）；考勤工具在 `attendanceFields.js`（`attStartDate / attEndDate / isAbsent`） | 各文件 |

**由此得出两条硬约束**：`scanAlerts` 的签名与返回项必填字段不能变；`buildContext` 既有 29 个字段名与语义不能改，只能加。

---

## 3. 设计原则

1. **纯函数、确定性、不调模型**。规则引擎保持可在 Node 下直接断言。
2. **只加不改**：新字段追加，旧字段名/哨兵/口径原样保留。
3. **单一口径**：成绩只走 `computeScoreStats`，学期只走 `utils/term.js`，考勤只走 `attendanceFields`。
4. **风险分只做排序**，不替代画像的 1–5 级综合等级；**动作只进确认卡**，绝不自动落库。
5. **数据不足就不报**：所有趋势规则在历史窗口不足时返回 `false`，不产生「冷启动噪声」。
6. **不新增依赖**，不新增运行时包。

---

## 4. 任务分解

### 批次 1 · 归因与时序（T1）

#### T1.1 `buildContext` 增加派生字段（纯增量）

全部在现有「逐学生、复用已建索引」的那一趟里算完，**不新增集合扫描**：

| 新字段 | 定义 | 数据来源 | 备注 |
|---|---|---|---|
| `talkCount30` | 近 30 天谈话条数 | 已排序的 `talks` + `daysSince` | 截断到 30 天即停 |
| `talkCountPrev30` | 前 30–60 天谈话条数 | 同上 | 用于频率对比 |
| `keywordHits90` | 近 90 天命中心理关键词的**谈话条数** | 现有关键词循环扩展 | 关键词命中日期一并保留 |
| `keywordLastDate` | 最近一条关键词命中日期 | 同上 | 无则 `''` |
| `keywordDensity90` | `keywordHits90 / max(1, 近90天谈话数)`，保留 2 位 | 同上 | 0–1 |
| `termGpa` | 最近有成绩学期的 GPA | `studentScores` 按 `termOf('scores', r)` 分组后逐组 `computeScoreStats` | 无则 `null` |
| `prevTermGpa` | 上一学期 GPA | 同上，按 `termRank` 排序取相邻两组 | 不足两学期 `null` |
| `gpaDrop` | `prevTermGpa - termGpa`（正数=下滑） | 同上 | 任一为 `null` 则 `null` |
| `lastAbsentSpan` | 最近一次连续缺勤的**日历天数** | `attStartDate / attEndDate / isAbsent` | 与条数口径**并存**，不改 `consecutiveAbsent` |
| `priorAbsentSpan` | 上一次连续缺勤的天数 | 同上 | 无则 `0` |
| `lastAbsentEnd` | 最近一次缺勤的结束日期 | 同上 | 无则 `''` |

实现要求：

- 学期 GPA 的信用解析器复用同一次 `buildCreditResolvers` 的结果，不在规则里另算一套；
- 排序/日期比较沿用 `parseLocalDate`（本地时区），不用 `new Date('YYYY-MM-DD')`；
- 新字段全部可缺省，`riskRadar` 等只读既有字段的消费方不受影响。

#### T1.2 关键词加时间窗（已定：90 天）

现行 `psych-keyword` 扫「最近 5 条」，不看日期。计划：

- 新增 `keywordWindowDays`（默认 **90**），规则条件改为 `keywordHits90 > 0`；
- `hasPsychKeywords` / `matchedKeywords` **保留原语义**（画像五维等仍在用），仅规则条件换字段；
- 命中时 `message` 带上「近 90 天 N 次」；
- 影响：长期旧记录不再持续告警，属于**告警减少**的行为变化，写入发布说明。

#### T1.3 每条规则增加 `why(ctx)`

```js
// 规则对象新增可选字段
why: (ctx) => [
  `关注等级 ${ctx.focusLevel}，类别「${ctx.focusCategory}」`,
  ctx.hasTalk ? `最近一次谈话在 ${ctx.daysSinceLastTalk} 天前` : '至今没有谈话记录'
]
```

- `scanAlerts` 里用 `try/catch` 调用，异常 → `[]`，结果写入 `alert.why`；
- **why 文本不得直接印 999**：涉及天数的规则一律先判 `hasTalk` / `hasRecord`；
- 首批只为 **critical / warning** 规则写 `why`，`info` 可留空（不输出该字段）。

#### T1.4 新增 4 条时序规则

| id | 严重度 | 条件（全部要求历史窗口足够） | 噪声护栏 |
|---|---|---|---|
| `talk-frequency-decline` | warning | `focusLevel ∈ {L1,L2}` 且 `talkCountPrev30 ≥ 2` 且 `talkCount30 === 0` 且 `daysSinceLastTalk ≤ 30` | 超过 30 天交给 `no-talk-l1/l2`，避免同一学生两条重复 |
| `gpa-drop` | warning | `prevTermGpa ≥ 2.0` 且 `gpaDrop ≥ 0.5` | 基线已低于 2.0 的交给 `gpa-low`，不叠加 |
| `attendance-escalation` | warning | `lastAbsentSpan ≥ 2` 且最近缺勤结束在 60 天内 且（`priorAbsentSpan === 0 ? lastAbsentSpan ≥ 3 : lastAbsentSpan > priorAbsentSpan`） | 文案用「连续缺勤天数」，不与「连续缺勤 N 天」条数口径混写 |
| `psych-keyword-escalation` | critical | `keywordHits90 ≥ 2` 且 `keywordLastDate` 在 21 天内 | 单次命中仍由 `psych-keyword` 报，避免升级规则替代原规则 |

新增后 `DEFAULT_RULES` 从 15 → 19 条，`getRuleCount()` 与测试中所有「规则总数」断言需同步更新。

---

### 批次 2 · 组合与优先级（T2）

#### T2.1 组合规则 `RULE_COMBOS`（已定：替换成员）

```js
export const RULE_COMBOS = [
  {
    id: 'combo-psych-absence',
    name: '心理关注 + 连续缺勤',
    severity: 'critical',
    category: 'psychology',
    when: ['psych-l1', 'attendance-absent'],          // 全部命中才算组合
    extraWhen: (ctx, hits) => ctx.keywordHits90 > 0,   // 可选加强条件
    message: (ctx) => `${ctx.name} 心理关注叠加连续缺勤 ${ctx.consecutiveAbsent} 次，风险等级上调`,
    suggestion: '今天内完成谈话，并同步心理咨询中心',
    replaces: true                                     // 合并成员，不再逐条平铺
  }
]
```

首批 4 组：

| id | 成员 | 输出 |
|---|---|---|
| `combo-psych-absence` | `psych-l1` + `attendance-absent` | critical，合并为 1 行，`members` 保留明细 |
| `combo-family-psych` | `family-keyword` + `psych-keyword` | critical，「家庭变故 + 心理信号」 |
| `combo-academic-multi` | `study-warning` + (`gpa-low` 或 `score-failing` 或 `gpa-drop`) | warning，「学业多重预警」 |
| `combo-safety-discipline` | `safety-unresolved` + `discipline-active` | critical，「安全事件未结 + 在处处分」 |

`scanAlerts` 的落地方式：

1. 先按现有逻辑收集单规则命中；
2. 按 `studentId` 分组，`combo.when` 全部存在 → 生成 `combo::sid` 告警（`members` 存成员 ruleId），并把成员从输出中移除；
3. 组合告警 `ruleId = combo.id`、`category` 用组合的、`why` 汇总成员 why；
4. `alertPanel` 的 `hitsByRule` 继续可用，但需为 combo 增加说明行。

**影响**：首页告警条数会**下降**（合并），`alertTrend` 的 `byRule` 会新增 combo 键，历史曲线出现台阶 → 见 §5。

#### T2.2 风险分与排序（已定：0–100 仅作「预警强度」）

**不把 `riskScore` 塞进 `scanAlerts` 返回值**（避免改数组形状与 28 处调用），新增独立导出：

```js
export const RISK_WEIGHTS = {
  'psych-l1': 35, 'psych-keyword': 30, 'attendance-absent': 25,
  'safety-unresolved': 30, 'score-failing': 15, 'gpa-low': 15,
  'no-talk-l1': 20, 'talk-follow-overdue': 10
  // info 级 3–5；bucket:'gap' 的规则不计分
}

export function rankAlerts(store, options = {}) {
  // 返回 { alerts, byStudent: Map<studentId, {score, percentileClass, percentileGrade, hits}> }
}
```

- `score = min(100, Σ 命中规则权重 + 组合加成分 10 × (成员数-1))`；
- `bucket === 'gap'` 不参与计分（数据缺口不是风险，与 `useDashboard` 现有分桶一致）；
- `percentile` 只在本班 / 本年级**有命中**的学生里排名，样本 < 5 时不显示百分位；
- 排序：`score` 降序 → severity → 学生名。

**与画像综合等级的关系（已定口径）**：档案抽屉已有 `riskRadar.overall`（1–5 级，五维加权）。`riskScore` 是「**预警强度**」，只用于排序与「先看谁」。UI 文案固定为：

- 雷达：`画像综合等级 · 3 级`
- 规则：`预警强度 82 / 100 · 全班第 2`

不得把 0–100 显示成「风险等级」，也不做两者互相折算；首页暂不展示该分。

---

### 批次 3 · 动作与画像融合（T3）

#### T3.1 规则携带 `autoActions`

```js
autoActions: [
  {
    key: 'talk-today',
    label: '建一条今天的谈话记录',
    tool: 'createTalk',
    params: (ctx) => ({ studentName: ctx.name, content: '（待填写）' })
  },
  {
    key: 'follow-task',
    label: '建回访待办',
    tool: 'createTask',
    params: (ctx) => ({ title: `回访 ${ctx.name}（${ctx.focusLevel || '关注'}）` })
  }
]
```

约束：

- 只允许 `createTalk` / `createTask` 两个工具；`createDiscipline` / `createFinance` / `updateStudentField` / `updateCourseSetting` **一律禁止**（与 `SENSITIVE_TOOLS` 对齐）；
- `scanAlerts` 只做**参数实例化**，输出 `alert.actions = [{ key, label, tool, params }]`，不调 store、不调 `proposeWrite`；
- 点击动作的 UI 调 `proposeWrite(plan)`，走现有确认卡 → `confirmWrite` → `applyWrite`，等于「用户确认后才落库」；
- `content` 用可编辑占位文案，**不自动编造谈话内容**（避免把生成内容写进正式档案）。

#### T3.2 档案抽屉融合

改 `StudentProfileDrawer.vue` 的「画像」页，**不新增顶部卡片**（在 L99 与 tabs 之间插卡会与现有画像页重复）：

- 风险段（[L189-269](../../../src/renderer/src/components/student/StudentProfileDrawer.vue#L189-L269)）：
  - 雷达下方加一行 `预警强度 82 / 100 · 全班第 2`（无命中则不显示）；
  - 加「规则命中」列表（最多 3 条）：规则名 + `message` + `why` 折叠；
  - 若有组合命中，置顶一条组合横幅（含 `members` 标签）。
- 行动段（[L271-297](../../../src/renderer/src/components/student/StudentProfileDrawer.vue#L271-L297)）：
  - `nextActionsForStudent` 的输出**保留**，规则动作作为「来自预警」的一组追加；
  - 顺序：规则动作（critical 在前）→ 现有资料/记录动作；
  - 点击规则动作 → `proposeWrite` → 聚焦确认卡；不直接跳页签。

数据获取：新增一个 `alertsByStudent` computed（同一份 `scanAlerts` 结果按 `studentId` 建 Map），避免在模板里重复扫描；与现有 `riskCtxIndex` 一样按 id 查表。

#### T3.3 主动建议升级

`proactiveSuggest.buildProactiveSuggestions`：

- 用 `rankAlerts` 的分数排序替代纯 severity（保持「每生 1 条」与 top3 上限不变）；
- `detail` 取 `message`，新增 `why: alert.why`（面板折叠展示）；
- 不新增红点、不改存储键。

---

## 5. 兼容与回归清单

| 消费方 | 影响 | 需要的动作 |
|---|---|---|
| `useDashboard` | 只读 `severity / bucket` | 无改动；combo 会让告警总数下降 |
| `alertPanel` | 按 `ruleId` 汇总；`RULE_DESCRIPTIONS` 缺新规则会显示「见规则定义」 | 补 4 条说明；把「可在设置 → 预警规则调整」改为「阈值内置」（批次六已撤 UI） |
| `alertTrend` | `byRule` 新增 4 个键 + combo 键，历史曲线台阶 | 快照加 `version: 2` 字段；**不换存储键**（保留 90 天历史）；发布说明注明 |
| `riskRadar` | 只用 ctx，新字段无副作用 | 无改动 |
| 档案抽屉 | 新增展示 | 见 T3.2 |
| `schema.alertCounts` | 文案/公式仍是「按 severity 计数」 | 无改动 |
| `tests/alertRules.test.js` | 锁定 999 哨兵；规则总数断言 | 规则数改 19；新增派生字段用例 |
| `tests/alertPanel.test.js` | 行数/规则数断言 | 同步更新 |
| `tests/demo.test.js`、`tests/useDashboard.test.js` | 演示数据的告警条数可能变化 | 重新基线断言 |
| 视觉基线 | 首页预警区条数、抽屉风险段结构变化 | 决定是否 `npm run visual:update` |

---

## 6. 实施顺序（每步单独提交 + 过门禁）

| 提交 | 内容 | 文件 | 门禁 |
|---|---|---|---|
| C1 | T1.1 + T1.3（派生字段 + why） | `ai-core/alertRules.js`、`tests/alertRules.test.js` | `verify` 全绿（行为不变） |
| C2 | T1.2 + T1.4（关键词窗口 + 4 条规则） | `alertRules.js`、`alertPanel.js`、相关测试 | `verify` + 视觉基线更新 |
| C3 | T2.1 + T2.2（combos + rankAlerts） | `alertRules.js`、`alertPanel.js`、测试 | `verify` |
| C4 | T3.1–T3.3（actions + 抽屉 + 主动建议） | `alertRules.js`、`StudentProfileDrawer.vue`、`proactiveSuggest.js`、组件测试 | `verify` + 浅/深色人工走查 + 视觉基线更新 |

依赖：C1 → C2（规则需要派生字段）；C3 依赖 C1（why 汇总）与 C2（新规则可参与组合）；C4 依赖 C2/C3。

---

## 7. 验证方案

**单测（新增，优先纯函数）**

- 每个派生字段至少 2 例：有数据 / 无数据（`null` 或 0，不得抛错）；
- 4 条新规则各 3 例：命中 / 不命中 / **窗口不足不报**；
- `why` 至少 1 例断言不出现 `999`；
- combo：成员齐全 → 合并 1 条且 `members` 正确；缺一个 → 不合并；
- `rankAlerts`：分数 ≤ 100、`gap` 不计分、样本 <5 时百分位为 `null`；
- `actions`：用 `tests/fixtures/aiStore.js` 跑 `validateWrite`，断言全部 `ok: true`。

**回归**

```bash
npx vitest run tests/alertRules.test.js tests/alertPanel.test.js tests/riskRadar.test.js tests/useDashboard.test.js tests/writeOps.test.js tests/writeConfirm.test.js tests/demo.test.js
```

**全量门禁**

```bash
npm run verify   # lint + typecheck + strict + test + build + check:bundle
```

**性能**

- 300 名学生 / 5000 条记录，`buildContext` 耗时增幅 **≤ 30%**（改动前后各测一次，数值写进执行记录）；
- 若超预算，T1.1 的学期分组改为「按 term 预分组一次」而非每人重复排序。

**人工走查**

- 首页预警区（risk/gap 分桶仍正确）、预警面板（新规则说明可读）、档案抽屉（浅色 + 深色）；
- 规则动作 → 确认卡 → 取消：数据不变；确认：日志有记录、可撤销。

---

## 8. 风险与应对

| 风险 | 应对 |
|---|---|
| 趋势规则冷启动噪声 | 历史窗口不足一律不报；每版观察命中量 |
| 双口径（雷达等级 vs 预警强度） | 文案强制区分；禁止把 0–100 叫「等级」；首页不展示分数 |
| combo 合并导致告警数下降、用户误解 | 面板文案「N 条预警已合并为组合告警」，`members` 可展开 |
| `alertTrend` 历史断层 | 快照加 `version`，不换 key；发布说明写明台阶原因 |
| 性能回归 | 只在既有单趟循环内加计算；超 30% 就改预分组 |
| 测试断言 15 的连锁 | C2 一次性改齐规则总数断言，不分散在多个提交 |

---

## 9. 已定方案（不再讨论）

| 项 | 结论 |
|---|---|
| 组合合并方式 | **替换成员、保留 `members`**（一个学生只占 1 行） |
| `psych-keyword` 时间窗 | **90 天**，旧记录不再告警；写入发布说明 |
| `riskScore` 展示 | **只在档案抽屉显示**，文案「预警强度 N / 100」；首页不展示，不得称为「等级」 |
| 4 条新规则启用 | **全部默认启用**；`talk-frequency-decline` 上线后观察一版命中量 |
| 视觉基线 | C2、C4 后各更新一次 |
| 规则开关 UI | **不恢复**；阈值保持内置，面板文案改为「阈值内置」 |

---

## 10. 明确不在本计划内

- AI 会话记忆接通（`memory.js` / `memoryExtract.js`）；
- 一键导出学生档案「一页纸」；
- 模型参与规则判定或生成 `why` 文案（保持确定性）；
- 把 `consecutiveAbsent` 从「记录条数」改成「日历天数」（口径变更需单独裁决）；
- 恢复预警规则开关 UI。

---

## 11. 本轮状态

计划已定稿并归档到 `docs/plans/active/`，**未修改任何产品代码**。批准后按 §6 的 C1 → C4 顺序开工。
