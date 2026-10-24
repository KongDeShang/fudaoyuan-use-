# 班级评议与学生数据互通计划（v3.3.0 / schema v8）

> 状态：**计划稿，未开工**  
> 基线：`v3.2.0`（tag `v3.2.0`，提交 `6b535bd`）  
> 目标版本：`3.3.0`  
> 目标 schema：`v8`  
> 建议分支：`feat/class-review-v1`  
> 关联设计：`design-plans/2026Q4-record-materials-v1~v4-execution-plan.md`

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
- 不改变现有荣誉/资助字段的业务含义。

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
- 删除批次仅用于误建；删除前展示影响。

### 5.2 必须成立的不变量

1. 同一评议批次内 `studentId` 不重复；
2. 一条 `honor` / `finance` 最多属于一个评议；
3. `roundId` 指向不存在的批次时，按未归入评议展示，不能报错；
4. 已关联记录的学生必须存在于 participants，缺失时自动补；
5. participants 的姓名/班级是快照，不因学生改名/转班回写；
6. 学生删除后 participants 保留，显示“学生已删除”；
7. 记录删除后 participant 保留，显示“记录已删除”；
8. 删除评议时清空关联记录 `roundId`，材料软删除；
9. 评议材料和个人材料不互相复制。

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

### 撤销

- 关联/移动/取消关联：日志保存 record 的 `roundId` 和 participant 快照；
- 批量关联：一条日志，撤销整体恢复；
- 生成记录：日志包含新记录和 participant 的 before/after；
- 删除评议：提示为高影响操作；保留材料回收站，不承诺一键撤销整批。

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

### 备份

- 完整 ZIP 自动包含 `reviewRounds.participants` 和新字段；
- 评议材料仍在 `attachments/`；
- 评议包导出复用 v4 的 `attachments:exportPackage`；
- 不新增第二套材料目录。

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

---

## 13. 风险与防护

- **重复记录**：严格一条记录一个 roundId，移动需确认；
- **悬挂关联**：roundId 失效按未归入评议展示，启动扫描提示；
- **姓名匹配风险**：旧数据缺 studentId 时标 identityPending，不静默合并；
- **材料重复**：批次材料与个人材料分 owner，不复制；
- **归档后误改**：状态锁 + 解锁确认 + 操作日志；
- **大班级性能**：学生表虚拟滚动/分页，材料缩略图懒加载；
- **窄屏布局**：三栏折叠为两级，不把表格硬塞进抽屉；
- **备份体积**：照片走文件系统，不写 base64 进 store。

---

## 14. 下一步

本文件确认后，按切片 A → E 顺序实施；每个切片独立验证，不一次性改完整个模块。

**当前只写计划，没有改业务代码。**
