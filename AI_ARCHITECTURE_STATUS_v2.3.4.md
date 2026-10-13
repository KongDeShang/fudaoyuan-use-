# AI 对话架构现状表（v2.3.4）

> 生成：2026-10-12 · 依据：ModelRegistry / agentRunner / agentLoop / modelQuery / schema.js / recordEditorFields
> 用途：为"AI 读库 / 提升智能感"改造提供决策依据
>
> ⚠️ **2026-10 补注（v2.4）**：下面第一节的三档行为表已按 v2.4 的实况更新
> （模型换成 Qwen3-4B / Qwen3-8B，**4B 与 8B 现在都会自动走 Agent**）。
> 文件名保留 v2.3.4 只因为它当初是那一版的快照；**任何数字以
> `src/main/llm/ModelRegistry.js` 的 `TIERS` 与 `agentRunner.js` 的
> `TIER_STEPS` 为准**（`tests/tierNamingDrift.test.js` 会拿这份表与它们对账）。

---

## 一、三档模型实际行为

| 档位 | 模型（GGUF） | 体积 | 内存门槛 | 上下文 | **Agent 轮数** | 自动走 Agent？ | 能力 |
|---|---|---|---|---|---|---|---|
| **light** | Qwen2.5-0.5B-Instruct | ≈469MB | 任意 | 2048 | **0（不跑）** | 否 | 只有 narrate（润色规则结论）；无 plan、无 agent |
| **plus** | Qwen3-4B-Instruct | ≈2.33GB | ≥8GB | 4096 | **5**（TIER_STEPS.plus） | **是**（默认激活） | narrate + plan + agent 5 轮；观察预算 2000 字 |
| **strong** | Qwen3-8B-Instruct | ≈4.68GB | ≥16GB | 8192 | **8**（TIER_STEPS.strong） | **是**（默认激活） | narrate + plan + agent 8 轮，观察预算 6000 字 |

### Agent 循环（ReAct）行为
- **生成模式**：agent 用 `structured`（严格按指令输出）；普通回答用 `narrate`（只润色、禁止新增）；plan 只声明在 4B/8B
- **三道刹车**：① 轮数上限（maxSteps）；② 观察字符预算（累计观察超过预算即停）；③ step-failed 立刻收口（不重试）
- **超时保护**：`withDeadline` 墙钟期限，超时/失败返回 null → 调用方原样回退**规则层答案**（用户永远有答案，只是不是 agent 的）
- **失败原因具名**：tier-unsupported / browser（网页预览无本地模型）/ idle|failed|loading（引擎状态）

### 关键结论（v2.4 更新）
1. **light（0.5B）= 纯"规则计算 + 润色"**——用户体感"AI 只是润色语言"在装了这一档时**属实**
2. **plus（4B）与 strong（8B）都会自动走 Agent**（`agentAutoTier` 两档都放行）。
   这一条在 v2.3.4 时是"只有 strong 自动走"，换档之后**不再成立**
3. 真正"模型自主规划 → 读数据 → 回答"的是 **plus 与 strong**，
   且需要用户主动把这两档之一装好（安装包不带模型）

---

## 二、模型查询开放清单（modelQuery.js 的 OPS——真正拦模型的 DSL）

> 只有这 6 种操作对模型开放；其余原语（compare/joinStudent/rate/queryByStudent）**不开放**。

| 操作 | 必填参数 | 可选参数 | 说明 |
|---|---|---|---|
| `count` | collection | — | 计数 |
| `groupCount` | collection, groupBy | — | 按字段分组计数 |
| `topN` | collection, valueField | limit, dir | 排行榜 |
| `sum` | collection, valueField | — | 求和 |
| `avg` | collection, valueField | — | 平均 |
| `trend` | collection, dateField | buckets, unit | 时间趋势 |

### 参数角色限制（FIELD_ROLE）
- `valueField`：字段类型必须为 **number**（防"对姓名求平均"）
- `dateField`：字段类型必须为 **date**
- `groupBy`：任意可分组字段

### 校验链（三道防线）
1. **意图层优先**：能确定性回答的绝不交给模型（answerQuestion 先走规则）
2. **schema 校验**：集合/操作/字段逐个对 schema.js 核，未登记一律拒绝
3. **结果自检**：分组各桶之和 = 记录总数、计数不超记录数、聚合值量级合理；空结果如实说，不编 0

---

## 三、可查集合清单（schema.js COLLECTIONS）

### ✅ 有字段登记（模型可查）
| 集合 | 说明 | 字段来源 |
|---|---|---|
| `students` | 学生档案 | schema 自带 13 字段（见下） |
| `tasks` | 工作任务 | schema 自带 5 字段 |
| 18 个记录域 | talks/attendance/focus/psych/warnhelp/pcontact/discipline/honor/finance/compAwards/compWorks/party/org/graduate/safety/leave/stay/scores/zongce | recordEditorFields（引用，不重抄） |
| 挂学生名下的域 | 上述记录域 + `studentName`（学生关联键） | 追加 |

### ❌ 字段未登记（模型查询一律拒绝，不猜）
- `timetable`（课表）、`meeting`（会议）、`comp`、`node`、`alumni`（校友）、`policy`（政策库）

### ⛔ 派生集合（不可直查）
- `alerts`（规则告警）：每次现算，拿不到 store 数据

### 学生档案可查字段（13 个，schema 自带）
姓名 / 学号 / 性别 / 班级 / 专业 / 年级 / 联系电话 / 身份证号(sensitive) / 学籍状态 / 学制年限 / 宿舍 / 籍贯 / 政治面貌
> ⚠️ **无"毕业学校"等导入侧新字段**——schema 与导入白名单是两套表，加字段需同步两边

---

## 四、指标口径登记（METRICS，模型拿不到数字的保障）

| 域 | 已登记指标 |
|---|---|
| 成绩 | 平均得分率 / 及格率 / 优秀率 / 不及格记录数 / 平均学分绩点 |
| 心理 | 高危或危机记录数 / 需持续观察记录数 |
| 考勤 | 平均出勤率 / 出勤率<80% 人数 / 连续缺勤≥3 人数 |
| 谈话 | 总数 / 覆盖学生数 / 本月人次 / 待回访条数 |
| 任务 | 状态分布 / 逾期数 |
| 重点关注/预警 | 分级人数 / 预警状态分布 / 规则告警条数 |
| 就业 | 就业落实率 |

口径分叉：DIVERGENCES 为空（无已知分叉）；CONVERGED 5 条（成绩三率/落实率/任务逾期，均统一到单一函数）。

---

## 五、现状 → 改造差距（直接读库要补什么）

| 差距 | 现状 | 目标 |
|---|---|---|
| 操作开放窄 | 6 种 DSL，无 compare/joinStudent/rate/queryByStudent | 开放跨域 join、双侧对比（"谁成绩好又旷课多"） |
| 集合覆盖缺 | timetable/meeting/comp/alumni/policy 不可查 | 登记字段后开放（课表/会议最有价值） |
| 档位默认弱 | light=0 轮、plus 不自动 | plus 显式触发或按实测放开 agentAutoTier |
| 学生字段脱节 | schema 13 字段 vs 导入 SYNONYMS 40+ 字段 | 统一字段真源，补"毕业学校"等 |
| 多轮上下文 | chatSession/agentBridge 已有 | 打通"上一轮问了什么/查了什么" |

---

*参考文件：src/main/llm/ModelRegistry.js、ModelSession.js；src/renderer/src/utils/ai/{agentRunner,agentLoop,modelQuery,schema}.js、recordEditorFields.js*
