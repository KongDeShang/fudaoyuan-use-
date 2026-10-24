# 班级评议与学生数据互通计划（v3.3.0 / schema v8）

> 状态：**计划稿 v0.2，待确认；未开工**  
> 基线：`v3.2.0`（tag `v3.2.0`，提交 `6b535bd`）  
> 目标版本：`3.3.0`  
> 目标 schema：`v8`  
> 建议分支：`feat/class-review-v1`  
> 关联设计：`design-plans/2026Q4-record-materials-v1~v4-execution-plan.md`

---

## 0. 本版修订（v0.2）

本版在初稿上补了实际落地时最容易出问题的交叉点：

1. 统一“班级/学期”的页面上下文，避免顶栏工作范围、评议页筛选、深链三者互相打架；
2. 明确“按评议 / 按班级”为主视图，“按奖项/等级”降级为筛选；
3. 补参与学生移除、记录移动、跨批次冲突、归档后修改的规则；
4. 补关联/生成命令的幂等、失败处理、操作日志和撤销边界；
5. 补旧数据迁移、身份待确认、删除/合并学生、性能与隐私约束；
6. 明确切片依赖、进入/退出条件和发布门禁；
7. 明确班级荣誉不纳入 v3.3.0 的班级评议参与学生范围，避免和现有 `honor.subjectType='class'` 冲突。

---

## 1. 背景与结论

当前已经有：

- 荣誉、资助、竞赛、班会、党团阶段、党团会议的记录级材料；
- `reviewRounds` 评议批次；
- 荣誉/资助记录上的 `roundId`；
- `attachments` 材料体系、完整 ZIP 备份、材料包导出。

当前问题：

1. 班级评议只是评优/资助班级钻取页里的一个抽屉，不是独立工作台。
2. 评优榜样、家庭困难仍然按班级/奖项/等级分，评议记录没有成为主视图。
3. 评议批次没有参与学生快照，学生个人记录与评议之间只有 `roundId` 一条线。
4. 评议现场照片、评议表、公示等材料只在材料抽屉里，不够可见。
5. 还没有“评议结果 → 正式荣誉/资助记录”的确认流程。

结论：

- **班级评议独立成一个主界面**，侧栏增加入口；
- 评优榜样、家庭困难保留入口，并改成 `按评议 / 按班级` 双视图；
- 学生通过 `studentId` 关联，评议保存学生快照；
- 评议与正式记录通过 `roundId` 单向关联，不保存重复的 recordIds 数组；
- 照片/文件在评议详情直接可见，支持缩略图、预览和分类完整度；
- 评议结果不自动生成正式记录，由用户逐人确认生成。

---

## 2. 范围

### 本次做

1. 独立班级评议页面（侧栏 + 荣誉/贫困认定入口）。
2. 评议批次按班级、学期节点、类型组织。
3. 评议参与学生：全班带出、状态、结果、备注、快照。
4. 评议材料：申请表汇总、评议表、现场照片、结果公示、其他。
5. 荣誉/资助记录与评议的关联、移动、取消、生成。
6. 评优榜样、家庭困难 `按评议 / 按班级` 双视图和“未归入评议”。
7. 学生详情中的“所属评议”深链。
8. schema v8 迁移和完整备份兼容。
9. 评议包导出、材料可见性、E2E/视觉回归。

### 本次不做

- 不做评议在线审批流；
- 不做多人协同/权限；
- 不做 OCR 自动识别评议表；
- 不做评议结果自动批量生成正式记录（第一阶段只做逐人确认）；
- 不把评议现场照片复制到每个学生；
- 不改变现有荣誉/资助字段的业务含义；
- **班级荣誉不进入 v3.3.0 的评议参与学生范围**：`honor.subjectType='class'` 保持独立登记，避免出现“班级荣誉没有学生但要求参与评议”的数据矛盾；如后续要评班级荣誉，另开 `reviewType='班级荣誉'` 的无学生批次设计；
- 竞赛/班会材料策略调整属于并行小改，不阻塞核心评议链路，放在切片 E，允许单独回滚。

---

## 3. 信息架构与入口

### 3.1 侧栏

「学业与资助」下新增：

```text
学业与资助
├ 评优榜样
├ 班级评议
├ 贫困认定
├ 资助管理
└ 科创竞赛
```

路由：`/reviews`。

### 3.2 荣誉/贫困认定页

两页只保留入口，不嵌入批次管理：

```text
[进入班级评议]
```

从页面进入时携带当前上下文：

```text
/reviews?class=24安全1班&term=2026-2027-1
```

荣誉/资助记录详情里的“所属评议”：

```text
所属评议：2026-10-12 国家励志奖学金评议
[查看评议]
```

跳到 `/reviews?batch=批次id`。

### 3.3 班级评议页

建议桌面三栏：

```text
┌ 班级 ─────┬ 评议批次 ──────┬ 详情 ─────────────────┐
│ 24安全1班  │ 2026秋  ●      │ [概览][学生与结果][材料] │
│ 24安全2班  │ 2026春         │                         │
└───────────┴────────────────┴─────────────────────────┘
```

响应式：

- ≥ 1280px：三栏；
- 1024–1279px：班级栏收起为顶部下拉，批次 + 详情两栏；
- < 1024px：批次列表 → 详情两级页面；
- 材料灯箱和选择学生弹窗始终可用键盘操作。

顶部概览：

```text
本学期评议 2 次 · 参与 24 人 · 材料完整 1/2
```

### 3.4 班级/学期上下文

班级和学期有三个来源，必须定优先级，否则同一个页面会显示两套口径：

1. **深链参数**：`/reviews?class=...&term=...&batch=...`；
2. **顶栏工作范围**：当前班级/当前学期；
3. **评议页本地筛选**。

规则：

- 有 `batch`：以批次的 `className/term` 为准，班级栏和学期自动定位；
- 无 `batch`：优先深链 `class/term`，否则取顶栏当前工作范围；
- 评议页左侧班级栏切换只影响**评议页本地查看范围**，不反向修改顶栏工作范围；
- 从荣誉/贫困认定进入时，传入当前顶栏班级/学期；
- 生成正式记录时，使用**批次的 `className/term`**，不使用顶栏当前范围，避免跨班生成错误；
- 深链的批次不存在或已删除：显示“评议不存在”，回到当前学期列表，不白屏。

学期口径：

- 以 `reviewRounds.term` 为节点；
- 旧批次 `term` 为空时，按 `reviewDate` 推导学期；
- 仍然无法推导的归入 `未分学期` 节点；
- 页面筛选使用 `term` 原值，不自动改写旧数据；
- 班级列表 = `store.classList` ∪ 现有评议批次中出现的班级 ∪ `未分班`。

---

## 4. 数据模型（schema v8）

### 4.1 `reviewRounds` 扩展

```js
{
  id,
  reviewType,        // 综合评优 / 奖助评议 / 班级荣誉 / 其他
  title,
  className,
  term,              // 学期节点，沿用现有字段
  reviewDate,
  status,            // draft / reviewed / archived
  committeeMembers: [{ name, role }],
  participants: [
    {
      studentId,
      studentNo,
      name,          // 评议时快照
      className,     // 评议时快照
      status,        // 参加 / 请假 / 未参加
      result,        // 本次评议结论/意见
      remark,        // 备注
      identityPending // 旧数据无法确认 studentId 时为 true
    }
  ],
  resultSummary,
  publicityDate,
  reviewedAt,
  archivedAt,
  notes,
  createdAt,
  updatedAt,

  // 兼容字段：旧批次仍有 module=honor/finance
  module
}
```

### 4.2 正式记录

`honor` / `finance` 继续使用现有结构，增加/确认：

```js
{
  ...现有字段,
  studentId,
  roundId
}
```

- `studentId` 是关联学生的主键；
- `roundId` 是最多一个评议批次；
- 不保存 `recordIds` 数组；
- 评议页按 `roundId` 反查正式记录。

### 4.2.1 评议结果与正式记录的分工

`participants.result` 是**本次评议意见/结论的自由文本**，用于会议记录。

`honor` / `finance` 是正式业务记录，用于统计、导出、材料完整度和评优/资助列表。

规则：

- 评议结果不自动写入正式记录；
- 正式记录不反向覆盖评议意见；
- 关联现有记录时，只在 `participants.result` 为空时用记录标题/等级补默认值；
- 一个学生可关联多条正式记录（例如同一次评议获得两项荣誉），participants 仍只有一行；
- 需要结构化统计时，以正式记录为准，不解析 `result` 文本。

### 4.2.2 关联记录的字段规则

- `honor.studentId` / `finance.studentId` 如果已有则直接使用；
- 旧记录只有姓名时，不静默猜测，标 `identityPending`，由用户在“待确认学生”中绑定；
- 一条记录只能绑定一个 `roundId`；
- 记录换评议时不修改 `participants.result`，只在 UI 标“记录已移出/已移入”。

### 4.3 材料

继续使用 `attachments`：

```text
ownerType = reviewRound   → 评议批次材料
ownerType = honor         → 学生荣誉材料
ownerType = finance       → 学生资助材料
ownerType = comp.award    → 竞赛材料
ownerType = meeting       → 班会材料
```

评议批次分类：

```text
applicationSummary  学生申请表汇总（可选）
reviewSheet         班级评议表（必需）
scenePhoto          评议现场照片（必需）
publicity           结果公示截图（必需）
other               其他
```

学生个人分类：

```text
honor:   certificate（证书，必需） / application / approval / other
finance: application（申请表） / proof / approval / other
comp:    certificate（证书，必需） / proof / other
meeting: scenePhoto（现场照片，必需） / signIn / record / other
```

### 4.4 派生关系

```text
participant 1 ── N honor/finance   （按 studentId + roundId 反查）
reviewRound 1 ── N honor/finance   （按 roundId 反查）
record      1 ── N attachments
reviewRound 1 ── N attachments
```

**唯一真相：**

| 数据 | 权威来源 |
|---|---|
| 学生身份 | `studentId` |
| 参与情况 | `participants.status` |
| 评议意见 | `participants.result` |
| 正式奖项/等级 | `honor` / `finance` 记录 |
| 个人材料 | record 的 attachments |
| 评议现场材料 | reviewRound 的 attachments |

---

## 5. 状态机与一致性

### 5.1 评议状态

```text
draft（草稿）
  → reviewed（已评议）
  → archived（已归档）
```

| 状态 | 学生/结果 | 材料 | 操作 |
|---|---|---|---|
| 草稿 | 可编辑 | 可增删 | 可删除 |
| 已评议 | 默认锁定，可重新打开 | 可补材料 | 可归档 |
| 已归档 | 只读 | 只读 | 可确认解锁 |

- “已评议”锁学生和结果，不锁材料；
- “已归档”全锁；解锁需二次确认并写操作日志；
- 删除批次仅用于误建；删除前展示影响；
- 归档后拒绝：新增/移除学生、改结果、关联/移动/生成记录；只允许查看和导出；
- 旧 `module=honor/finance` 仅作兼容展示，新 UI 使用 `reviewType`；迁移时按 module 生成默认 `reviewType`。

### 5.2 必须成立的不变量

1. 同一评议批次内 `studentId` 不重复；
2. 一条 `honor` / `finance` 最多属于一个评议；
3. `roundId` 指向不存在的批次时，按未归入评议展示，不能报错；
4. 已关联记录的学生必须存在于 participants，缺失时自动补；
5. participants 的姓名/班级是快照，不因学生改名/转班回写；
6. 学生删除后 participants 保留，显示“学生已删除”；
7. 记录删除后 participant 保留，显示“记录已删除”；
8. 删除评议时清空关联记录 `roundId`，材料软删除；
9. 评议材料和个人材料不互相复制；
10. 有正式记录的学生不能直接移除 participant，必须先“解除关联”或确认“连同记录移出评议”；
11. “未参加”学生如果有关联正式记录，UI 必须提示冲突，不自动删除记录。

### 5.2.1 移除参与学生

- 无正式记录、无个人材料：可直接移除；
- 有正式记录：弹出影响说明：
  - `取消关联并移出`：清空这些记录的 `roundId`，再移除 participant；
  - `只移出学生，保留记录`：不建议，默认不提供；
- 有个人材料：材料仍挂正式记录，不随 participant 删除；
- 已归档批次不能移除，需先解锁；
- 批量移除时一次确认，日志记录影响数量。

### 5.3 启动完整性扫描

只读扫描，不自动修复：

- 指向不存在评议的 `roundId`；
- 评议中重复 studentId；
- 已关联记录但 participant 缺失；
- studentId 缺失的旧记录；
- participant 对应学生已删除。

在评议页顶部提示“发现 N 项待确认”，用户点击后逐项处理。

---

## 6. 核心逻辑通路

### 6.1 新建评议并带出学生

```text
选择班级 + 学期 + 评议类型
→ 读取班级学生
→ 按 studentId 去重生成 participants 快照
→ 保存评议
→ 进入“学生与结果”
```

- 默认带出全班；
- 可取消个别学生；
- 可批量标记参加/请假/未参加；
- 新建后立即可以上传评议表/现场照片。

### 6.2 已有记录关联评议

```text
选择荣誉/资助记录
→ 校验学生属于评议范围
→ 缺 participant 则补
→ 记录.roundId = 评议 id
→ participant.result 为空时用记录标题/等级填充
→ markDirty(record 集合 + reviewRounds)
→ 写一条操作日志
```

- 记录已属于其他评议：提示并让用户选择“取消 / 移动”；
- 移动只改当前记录 `roundId`，不删除原评议 participant；
- 原评议显示“记录已移出”。

### 6.3 从评议结果生成正式记录

```text
学生行点“生成荣誉/资助记录”
→ 打开现有编辑弹窗
→ 预填学生、班级、学期、roundId、result
→ 用户确认保存
→ 正式记录写入
→ 评议页实时反查
```

- 不自动批量生成；
- “未通过/只参会”不生成正式记录；
- 生成后记录进入荣誉/资助页，也出现在评议详情。

### 6.4 编辑/删除正式记录

- 改学生：检查新学生是否在 participants，不在则补；
- 改 `roundId`：走移动确认；
- 改奖项名称/等级：只改正式记录，不回写 `participants.result`；
- 删除记录：participant 保留，显示“记录已删除”，可重新生成。

### 6.5 删除/归档评议

删除前：

```text
本次评议关联 8 条记录、4 类材料。
删除后记录回到“未归入评议”，材料进回收站。
```

归档：

- 锁定学生/结果/材料；
- 保留全部关联；
- 学生、荣誉、资助、备份照常可读；
- 可解锁。

### 6.6 学生生命周期

| 事件 | 处理 |
|---|---|
| 改名 | 通过 studentId 仍能关联；快照保留旧名，可显示“当时姓名” |
| 转班 | 历史评议按快照班级，不跟着转 |
| 合并 | 按 studentId 合并同批次 participants，去重 |
| 删除 | participants 保留快照，显示“学生已删除” |
| 旧记录无 studentId | 标 `identityPending`，要求人工确认，不按姓名静默合并 |

---

## 7. 命令层与数据同步

新增纯函数层 `src/renderer/src/utils/review/commands.js`：

```js
createRound(store, payload)
updateRound(store, roundId, patch)
addParticipants(store, roundId, students)
removeParticipant(store, roundId, studentId)
setParticipantStatus(store, roundId, studentId, status)
setParticipantResult(store, roundId, studentId, result)
linkRecordToRound(store, collection, recordId, roundId)
moveRecordToRound(store, collection, recordId, toRoundId)
unlinkRecord(store, collection, recordId)
createRecordFromParticipant(store, roundId, studentId, collection, payload)
deleteRound(store, roundId)
archiveRound(store, roundId)
reopenRound(store, roundId)
syncParticipantsFromRecords(store, roundId)
buildReviewIntegrity(store)
```

每个命令：

1. 校验；
2. 修改相关集合；
3. `markDirty` 对应集合；
4. `logChangeTo` 一条日志；
5. 返回受影响数量。

页面不直接改其他集合；**不使用 watcher 做双向同步**，避免循环和不可追踪的状态变化。

### 7.1 命令返回值与幂等

所有命令返回：

```js
{
  ok: boolean,
  code: 'OK' | 'NOT_FOUND' | 'CONFLICT' | 'LOCKED' | 'INVALID' | 'DUPLICATE',
  changed: number,
  data?: any,
  message?: string
}
```

幂等规则：

- 同一学生重复加入同一批次：`DUPLICATE` 或 `OK/changed=0`，不重复插入；
- 记录已关联同一批次：`OK/changed=0`；
- 重复归档：`OK/changed=0`；
- 删除不存在的批次/记录：`NOT_FOUND`，不抛未处理异常；
- 移动记录到相同批次：`OK/changed=0`。

### 7.2 持久化与失败处理

命令层只负责内存一致性；页面负责保存提示。

关键命令（关联、移动、生成、删除、归档）执行后：

1. 同时 `markDirty` 记录集合和 `reviewRounds`；
2. 调用一次保存（`saveNow` / 现有持久化入口）；
3. 保存失败时：内存不回滚，界面明确显示“已修改但保存失败”，保留重试；
4. 不允许只显示“成功”而不等待保存结果；
5. 未保存成功前禁用重复点击，防止重复关联/生成。

明确不在一个命令里做跨 IndexedDB 事务；以“所有相关集合一起标脏、一次 flush”为一致性边界，失败时由现有 `saveError` 机制提示。

### 7.3 操作日志与撤销

- 关联/移动/取消关联：日志保存 record 的 `roundId` 和 participant 快照；
- 批量关联：一条日志，撤销整体恢复；
- 生成记录：日志包含新记录和 participant 的 before/after；
- 删除评议：提示为高影响操作；保留材料回收站，不承诺一键撤销整批；
- 归档/解锁：日志记录状态变化；
- 如果现有日志结构无法容纳多集合快照，扩展现有 `undo` 数据，不新建一套日志系统。

---

## 8. 页面与 UI 设计

### 8.1 评优榜样 / 家庭困难

统一视图：

```text
[按评议] [按班级]
```

默认按评议；`按奖项/按等级` 降级为筛选或“更多视图”，不占主位置。

按评议：

```text
● 2026-10-12 国家励志奖学金评议
  24安全1班 · 已归档
  评议材料 4/4 · 关联荣誉 8 条
  [查看评议]

  张伟  国家励志奖学金  证书✓ 申请表✓
  李娜  校级优秀学生干部 证书✓ 申请表✓

○ 未归入评议（3 条）
```

按班级保留现有 ClassCard 结构，班级卡片增加：

```text
评议 2 次 · 材料待补 2 条
```

### 8.1.1 荣誉/资助编辑表单里的“所属评议”

保留现有 `roundId` 字段，但行为改为：

- 只列当前学生班级 + 当前学期的评议；
- 选项显示 `日期 · 评议标题 · 状态`；
- 允许清空为“未归入评议”；
- 没有可选评议时显示“暂无评议，可去班级评议新建”；
- 保存时如果选择了评议：
  - 记录写入 `roundId`；
  - 自动确保该学生是评议 participant；
  - 如果记录已在其他评议，先弹移动确认；
- 不在荣誉/资助表单里编辑评议学生名单、材料或结果。

### 8.2 评议详情

页签：

```text
[概览] [学生与结果] [评议材料]
```

**概览**：班级/学期/类型/日期/状态、评议小组、结果摘要、材料完整度、关联学生数、导出评议包。

**学生与结果**：固定表头表格：

```text
☐ 学生 | 参与状态 | 本次结果 | 个人材料 | 关联记录 | 操作
```

- 行展开显示个人证书/申请表缩略图；
- 操作：关联记录 / 生成记录 / 查看记录；
- 批量选择：标记状态、批量关联、批量生成（第二阶段再开放）。

**评议材料**：画廊：

- 分类筛选：全部 / 申请表 / 评议表 / 现场照片 / 公示 / 其他；
- 图片缩略图；点击灯箱；
- PDF 文件卡；点击预览或系统打开；
- 缺项用黄色提示；
- 显示“3/4 类已齐”。

### 8.3 学生详情

时间线卡片：

```text
优秀班干部
2026-10-13 · 校级
所属评议：2026-10-12 国家励志奖学金评议 [查看评议]
材料：证书✓ 申请表✓
```

点击评议直接进入 `/reviews?batch=...`。

### 8.4 视觉规范

沿用现有主题 token，不新增品牌色：

- `--accent`：入口、选中、主操作；
- `--success`：材料已齐、已评议；
- `--warn`：材料待补；
- `--danger`：删除、异常；
- `--text-1/2/3`：标题/正文/辅助；
- 评议时间轴用竖线和节点，不用大面积渐变；
- 图片网格 4 列，缩略图约 120×90；
- 状态标签最多两层：状态 + 材料完整度；
- 表格行高 44–48px，长名单滚动；
- 宽度 ≤1024px 时三栏折叠为两级；
- 键盘可打开/关闭灯箱，焦点回到触发卡片；
- `prefers-reduced-motion` 下关闭过渡。

### 8.5 空态、异常态和待确认

- 无评议：空态 + “新建本学期评议”；
- 评议无学生：提示“先带出班级学生”，不显示空白表；
- 评议无关联记录：学生表显示 0，操作区突出“关联/生成记录”；
- 评议无材料：材料页显示分类占位和“上传评议表/现场照片/公示”；
- 身份待确认：黄色行标记，操作“确认学生”；
- 记录已删除：学生行标“记录已删除”，保留生成入口；
- 记录已移出：提示“已移至其他评议”，提供跳转；
- 保存失败：顶部保留错误条，操作按钮可重试，不显示成功 toast；
- 批次已归档：锁定提示 + “解锁编辑”；
- 深链失效：显示“评议不存在或已删除”，回当前学期列表。

### 8.6 性能与隐私

- 学生表 300 人以上使用虚拟滚动或分页，不能一次渲染全部；
- 材料缩略图懒加载，离开页面释放 object URL；
- 灯箱只加载当前图片，避免一次读 100 张；
- 评议材料默认敏感，照片/公示不进入普通导出；评议包需要明确操作；
- 日志不保存完整 base64/文件内容，只保存元数据和 id；
- 页面首屏不触发全部材料读取，只取元数据。

### 8.7 组件拆分

```text
ReviewPage.vue
├ ReviewScopeBar           班级/学期/状态/搜索
├ ReviewClassRail          班级列表与计数（窄屏变下拉）
├ ReviewBatchTimeline      学期节点 + 批次卡
├ ReviewBatchDetail
│  ├ ReviewOverview
│  ├ ReviewParticipantsTable
│  │  ├ ReviewParticipantRow
│  │  ├ ReviewParticipantDrawer
│  │  └ ReviewLinkRecordDialog
│  └ ReviewMaterialsGallery
├ ReviewStudentPicker
├ ReviewCreateDialog
└ ReviewArchiveDialog
```

评优/贫困认定共用：

```text
ReviewGroupCard            评议分组卡
ReviewRecordRow            组内记录行
UnreviewedGroup            未归入评议
```

数据选择器建议集中在 `utils/review/selectors.js`：

```js
groupsByRound(records, rounds)
recordsForRound(records, roundId)
recordsForParticipant(records, roundId, studentId)
unlinkedRecords(records)
participantsWithRecords(store, roundId)
roundMaterialStats(store, roundId)
```

---

## 9. 迁移与备份

### v7 → v8

1. `reviewRounds.participants = []`（已有数据）；
2. 新增 `reviewType='综合评优'`、`resultSummary=''`、`publicityDate=''`、`reviewedAt/archivedAt`；
3. 从已有 `roundId` 记录反推 participants：
   - 有 studentId：按学生去重；
   - 没有 studentId：尽量唯一匹配姓名，匹配不到则 `identityPending=true`；
4. 不自动生成记录；
5. 不自动删除/合并任何记录；
6. 迁移前照现有流程写迁移备份。

迁移还必须满足：

- **幂等**：同一份 v7 数据迁移两次结果一致；
- 旧 `module=honor/finance` 映射到 `reviewType`，但不删除旧字段；
- 旧 `term` 为空不强行写值，只让页面归入“未分学期”；
- 已关联记录但无法确定学生的，保留姓名快照，不阻断批次打开；
- 迁移后运行完整性扫描，把问题写入结果摘要，不抛异常；
- 迁移前写 v7 备份；迁移失败保留原库；
- 用真实旧 fixture 覆盖：有 roundId、无 studentId、重复学生、空 term、已删除记录。

### 备份

- 完整 ZIP 自动包含 `reviewRounds.participants` 和新字段；
- 评议材料仍在 `attachments/`；
- 评议包导出复用 v4 的 `attachments:exportPackage`；
- `SCHEMA_VERSION` 升到 8，旧备份导入时自动迁移；
- 不新增第二套材料目录。

### 9.1 预计影响模块

实施时优先改动这些位置：

```text
src/renderer/src/router/index.js                新增 /reviews
src/renderer/src/components/layout/AppSidebar.vue
                                                侧栏入口
src/renderer/src/views/Honor.vue                按评议/按班级双视图 + 入口
src/renderer/src/views/Finance.vue              同上
src/renderer/src/views/ReviewPage.vue           新独立页面
src/renderer/src/components/review/*            批次详情/学生表/材料画廊
src/renderer/src/components/review/ReviewRoundsDrawer.vue
                                                升级或拆出可复用组件
src/renderer/src/components/student/StudentProfileDrawer.vue
                                                所属评议深链
src/renderer/src/utils/reviewRounds.js          现有查询/统计
src/renderer/src/utils/review/commands.js       新命令层
src/renderer/src/utils/backup.js                schema v8 + 迁移
src/renderer/src/utils/attachments/policy.js    评议/个人/竞赛/班会材料策略
tests/*                                          commands/迁移/组件/E2E/视觉
```

不应把评议逻辑再写回 `Honor.vue` / `Finance.vue` 的模板里；两个页面只做分组展示和入口。

---

## 10. 实施切片

### 切片 A：数据与命令层

- schema v8 + migration；
- `review/commands.js` + 纯函数单测；
- 完整性扫描；
- 旧数据回填 participants。

验收：单元测试、旧库迁移、备份导入。

### 切片 B：独立评议页

- 侧栏入口；
- 班级栏 / 学期节点 / 批次列表；
- 新建/编辑/归档；
- 学生列表、快照、状态、结果；
- 材料上传和画廊。

验收：空态、新建、编辑、归档、窄屏。

### 切片 C：数据互通

- 从荣誉/资助关联评议；
- 从评议生成荣誉/资助；
- 移动、取消、删除、恢复；
- 完整校验和操作日志。

验收：双向关联、移动、删除、学生改名/删除。

### 切片 D：评优/贫困认定双视图

- 按评议 / 按班级；
- 未归入评议；
- 荣誉/资助详情深链；
- 评议入口横幅。

验收：分组、计数、深链、空态、旧数据。

### 切片 E：收尾

- 材料策略调整：竞赛只强调证书；班会照片前置；
- 评议包导出；
- E2E、视觉、备份、性能。

### 切片依赖与门禁

```text
A（数据/命令/迁移）
  ↓
B（独立评议页）
  ↓
C（关联/生成/移动）
  ↓
D（评优/贫困认定双视图）
  ↓
E（收尾、材料策略、导出、回归）
```

- A 未通过迁移/命令单测，不进入 B；
- B 未通过空态/新建/归档/窄屏，不进入 C；
- C 未通过移动/删除/学生生命周期，不进入 D；
- D 未通过分组/深链/旧数据，不进入 E；
- E 的竞赛/班会策略可以单独回滚，不阻塞评议核心；
- 每个切片都必须保留旧数据可打开、旧备份可导入；
- 不采用“先合一半 UI、数据层后补”的顺序。

### 进入发布的条件

- schema v8 迁移和回滚路径通过；
- 命令层单测覆盖幂等、冲突、失败；
- E2E 主链路通过；
- 视觉基线覆盖新页面；
- 完整备份导入导出通过；
- 旧 v7 数据在升级后仍能查看；
- 文档、CHANGELOG、release notes 更新；
- 未经确认不推送、不合并、不发布。

---

## 11. 验收矩阵

| 场景 | 必须通过 |
|---|---|
| 新建批次并带出全班 | participants 无重复，快照正确 |
| 同一学生重复添加 | 只保留一条 |
| 关联已有荣誉 | 记录 roundId 写入，评议页出现 |
| 关联已属于其他评议的记录 | 必须确认移动，不能静默覆盖 |
| 从评议生成荣誉 | 预填学生/班级/学期/roundId，保存后双向可见 |
| 删除记录 | 评议保留学生，提示记录已删除 |
| 删除评议 | 关联记录回未归入评议，材料进回收站 |
| 归档/解锁 | 归档只读，解锁需确认 |
| 学生改名/转班 | 历史快照不变，仍按 studentId 关联 |
| 学生删除 | participant 快照保留，可读 |
| 移除有记录的学生 | 必须确认“取消关联并移出”，不能静默删记录 |
| 身份待确认 | 不按姓名静默合并，可人工绑定 |
| 记录移动到其他评议 | 原批次显示已移出，新批次出现，不重复 |
| 保存失败 | 明示“已修改但保存失败”，可重试，不报成功 |
| 顶栏范围与深链 | 深链优先，班级栏不反向改顶栏 |
| 已归档批次 | 学生/结果/材料只读，解锁需确认 |
| 班级荣誉 | 不进入评议 participants，不报错 |
| 图片/PDF | 评议详情直接可见，可预览 |
| 旧数据 | v7 备份导入后不丢记录，旧批次可打开 |
| 备份 | 完整 ZIP 导入后评议、学生、材料保留 |

### 测试分层

- 纯函数：commands、migration、integrity；
- 组件：评议批次列表、学生表、材料画廊、关联弹窗；
- E2E：新建评议 → 带学生 → 关联荣誉 → 生成记录 → 归档 → 在荣誉页按评议查看；
- 视觉：评议页、评优页按评议、贫困认定页按评议、学生详情；
- 回归：v7 数据、完整备份、材料包导出。

---

## 12. 已确定口径

按“全部按建议”落定：

1. 班级评议独立页面，侧栏入口；
2. 评优榜样、家庭困难默认“按评议”，辅以“按班级”；
3. 未归入评议单独分组；
4. 评议默认带出全班，可标请假/未参加；
5. 一条荣誉/资助最多属于一个评议；
6. 评议结果不自动生成正式记录，逐人确认生成；
7. 已归档只读，解锁需二次确认；
8. 评议现场照片/评议表/公示只挂批次，不复制到学生；
9. 材料图片直接缩略图，PDF 文件卡，所有文件可在评议详情打开；
10. schema v8，旧数据迁移不自动改业务字段。

## 12.1 开工前确认清单

请逐项确认；确认后按 A → E 顺序开工。

- [ ] 班级评议独立页面，侧栏入口，评优/贫困认定只留入口；
- [ ] 评优、家庭困难默认“按评议”，辅以“按班级”，保留“未归入评议”；
- [ ] 评议默认带出全班，可标请假/未参加；
- [ ] 一条荣誉/资助记录最多属于一个评议；
- [ ] 评议结果不自动生成正式记录，逐人确认生成；
- [ ] “已评议”锁学生/结果但允许补材料，“已归档”全锁，解锁需确认；
- [ ] 评议现场照片/评议表/公示只挂批次，不复制到学生；
- [ ] 班级荣誉不进入本次评议参与学生范围；
- [ ] 竞赛/班会材料策略作为并行小改，允许单独回滚；
- [ ] 目标版本 `3.3.0`、schema v8、切片 A–E 验收门禁。

---

## 13. 风险与防护

- **重复记录**：严格一条记录一个 roundId，移动需确认；
- **悬挂关联**：roundId 失效按未归入评议展示，启动扫描提示；
- **姓名匹配风险**：旧数据缺 studentId 时标 identityPending，不静默合并；
- **材料重复**：批次材料与个人材料分 owner，不复制；
- **归档后误改**：状态锁 + 解锁确认 + 操作日志；
- **大班级性能**：学生表虚拟滚动/分页，材料缩略图懒加载；
- **窄屏布局**：三栏折叠为两级，不把表格硬塞进抽屉；
- **备份体积**：照片走文件系统，不写 base64 进 store；
- **上下文冲突**：深链、顶栏、页面筛选三层来源必须按优先级固定，班级栏不反向改顶栏；
- **范围蔓延**：竞赛/班会材料调整单独切片，不能拖住评议核心；
- **多窗口/重复点击**：命令幂等 + 保存中禁用按钮，防止重复关联/生成；
- **旧数据身份错配**：缺 studentId 只标待确认，不按姓名静默合并。

---

## 14. 下一步

本文件确认后，按切片 A → E 顺序实施；每个切片独立验证，不一次性改完整个模块。

**当前只写计划，没有改业务代码。**
