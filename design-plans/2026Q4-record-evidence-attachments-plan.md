# 记录材料与评议证据（附件系统）计划

> 状态：**方向草案，暂不开工；先确认范围、数据模型和优先级**
>
> 计划版本：v0.1
>
> 编写日期：2026-10-24
>
> 编写基线：v3.1.1 后的本地分支；设置页/体验修补未发布
>
> 关联：`design-plans/2026Q4-v3.2-materials-and-ux-plan.md` 的 1A（回收站）、1D（资料库随备份）、批次 2（材料中心）· [v1 实施与验收计划](2026Q4-record-materials-v1-execution-plan.md)

## 1. 一句话结论

不要给每个模块各写一套上传。做一个**通用“记录材料”系统**：文件二进制落在 `userData/attachments/`，数据库只存元数据；每条记录/每个班级评议批次挂多个材料；评奖、竞赛、资助、党团、班会全部复用同一个 `AttachmentPanel`。

这件事真正的难点不是“加一个上传按钮”，而是四件事：

1. **材料归属**：个人材料挂学生记录，班级评议照片/小组名单挂“评议批次”，不能混。
2. **材料不丢**：删除记录/附件要能恢复，备份必须把二进制一起带走。
3. **材料不泄露**：资助、入党申请书属于高敏感材料，默认不进普通导出，但全量备份必须说清楚是明文。
4. **材料可用**：能预览、能分类、能标“缺什么”，而不是只堆一个文件名列表。

## 2. 用户场景（按你举的例子展开）

### 2.1 评奖评优

- 个人：申请表、获奖证书、审批表、公示截图。
- 班级/年级：评议照片、评议小组签到表、评议记录、公示照片。
- 一条荣誉记录可能对应 1 个学生，也可能对应一个班级评议批次。

### 2.2 科创竞赛

- 个人/团队：报名表、作品/项目书、获奖证书、通知文件、现场照片。
- 竞赛本身（`comp`）可能只需要通知文件；获奖记录（`comp_awards`）需要证书/作品；成果（`comp_works`）需要成果证明。
- 现在 `CompDetailDrawer` 只有一个“通知文件”槽位，需要升级成多材料。

### 2.3 家庭经济困难评议

- 个人：申请表、家庭情况说明、相关证明（高敏感，默认隐私）。
- 班级：评议照片、评议小组名单/签到表、评议记录、公示材料。
- 班级材料不属于某一个学生，必须有“评议批次”这个归属。

### 2.4 入团/入党

- 个人：入团/入党申请书、思想汇报、推荐表、谈话记录、阶段材料。
- 挂在 `party` 的具体阶段记录上，不是只挂在学生时间线上。

### 2.5 班级会议/主题班会

- 班级：会议照片、签到表、会议记录、主题班会材料。
- 挂在 `meeting` 记录上（班级级，不挂学生）。

### 2.6 班团组织/其他

- 班团活动照片、组织生活记录、成员名单、活动总结。
- 其他模块以后新增时，只加“材料分类策略”，不重写上传逻辑。

## 3. 现状与可复用基础

| 现有能力 | 位置 | 可复用程度 |
|---|---|---|
| 记录型附件 IPC | `src/main/recordFilesIpc.js` | **高**：扩展名白名单、64MB、落盘名净化、路径越界、打开/读取/删除都在 |
| 资料库文件落盘 | `src/main/docsIpc.js` | **高**：`safeFileName` / `isAllowedExt` / `MAX_BYTES` 已是唯一实现 |
| 竞赛通知文件 UI | `src/renderer/src/components/comp/CompDetailDrawer.vue` | **中**：交互可参考，但只支持单文件 |
| 政策库附件 | `src/main/policyIpc.js` | 低：保持独立，不建议混入记录材料 |
| 备份 | `src/renderer/src/utils/backup.js` + `main/backupIpc.js` | **低**：目前是 JSON；材料二进制不在里面 |
| 回收站 | 计划中的 1A | **依赖**：删除记录/附件要能恢复 |
| 材料中心 | 计划中的批次 2 | **依赖**：一人一档/评优材料导出要带附件 |

关键结论：

- **不要**把图片转 base64 塞进 IndexedDB/备份 JSON。500 张照片会把数据库和备份拖垮。
- **不要**让每个模块自己调 `dialog.showOpenDialog` 再写文件。路径校验、白名单、重名、越界会在不同模块长出不同洞。
- `recordFilesIpc` 的二进制层可以复用；但“按 owner 分目录 + 多文件元数据”需要新增一个 `attachmentsIpc`，而不是把政策附件目录继续扩大。

## 4. 产品原则（建议默认）

1. **一条记录多个材料，不设单文件上限**（有数量/体积上限，见下）。
2. **个人材料挂记录，班级材料挂评议批次**；不要用“学生姓名 + 班级”拼一个假 owner。
3. **保存记录不是上传的前置条件**：新建时先生成草稿 owner；保存后把草稿材料改挂到正式 id，取消则清理草稿。
4. **材料完整度是提示，不是保存门槛**：允许先存草稿；标记“完成/归档”时提示缺哪些材料，用户可继续。
5. **高敏感材料默认不进普通导出**，但全量备份包含；备份必须明确提示“明文，请妥善保管”。
6. **文件只在本机**；不做云盘、不做自动 OCR、不把附件正文送给 AI。
7. **能预览的预览，不能预览的用系统程序打开**；HTML/SVG/JS/EXE 等不放进白名单。
8. **所有删除可恢复**：附件进回收站，随记录一起恢复；不做“删了立刻没”。
9. **一个可复用组件** `AttachmentPanel`；模块只提供“允许哪些分类、哪些必填、默认是否隐私”。
10. **先做通用底座，再按模块接入**；不建议先做五个页面各自的上传。

## 5. 数据模型

### 5.1 `attachments`（元数据集合）

```js
{
  id: 'att_xxx',
  ownerType: 'honor' | 'comp.award' | 'comp.work' | 'finance' |
             'party' | 'meeting' | 'org' | 'reviewRound',
  ownerId: '记录 id 或评议批次 id',
  category: 'application' | 'reviewPhoto' | 'certificate' |
            'committeeSheet' | 'meetingPhoto' | 'meetingRecord' |
            'applicationLetter' | 'publicity' | 'other',
  name: '申请表.pdf',             // 原始文件名，只用于显示
  storedName: '20261024-xxxx-申请表.pdf', // 相对 attachments/ 的落盘名
  ext: 'pdf',
  mime: 'application/pdf',
  bytes: 123456,
  sha256: '...',                  // 可选：去重/完整性
  caption: '2026 年国家励志奖学金申请表',
  sensitive: true,                // 默认不进普通导出
  sort: 0,
  addedAt: '2026-10-24T...',
  addedBy: 'local',
  deletedAt: null                 // 软删除；30 天后清理
}
```

索引：

- `ownerType + ownerId`：详情抽屉一次只取一条记录的材料。
- `deletedAt`：回收站/清理任务。
- 可选 `sha256`：同一文件重复上传时提示“这份材料已存在”，不强制去重。

**不要**在每个业务集合里加 `attachments: []` 数组。理由：

- 十几条业务集合都要迁移；
- 回收站/选择性恢复要改十几处；
- 列表页统计材料数会变成每个集合的重复逻辑；
- 附件表天然适合按 owner 查，不需要冗余数组。

### 5.2 `reviewRounds`（班级评议批次）

评奖评优/资助评议的班级材料需要这个实体，否则只能挂在某个学生记录上，语义不对。

```js
{
  id: 'rr_xxx',
  module: 'honor' | 'finance',
  term: '2026-2027学年第一学期',
  scope: 'class' | 'grade' | 'major',
  className: '24安全1班',          // scope=class 时必填
  title: '2026 年国家励志奖学金班级评议',
  committeeMembers: [
    { name: '张老师', role: '组长' },
    { name: '李同学', role: '学生代表' }
  ],
  reviewDate: '2026-10-20',
  status: 'draft' | 'reviewed' | 'archived',
  notes: '',
  createdAt, updatedAt
}
```

材料挂 `ownerType:'reviewRound', ownerId:round.id`：

- 评议照片
- 评议小组签到表/签名表
- 评议记录
- 公示照片
- 班级汇总表

`committeeMembers` 是**结构化名单**；如果学校要求签字表，再挂一张 `committeeSheet` 文件。两者不互相替代：名单可筛选/统计，签字表是证据。

### 5.3 个人材料挂哪里

| 模块 | ownerType | ownerId | 典型材料 |
|---|---|---|---|
| 评优榜样 | `honor` | 荣誉记录 id | 申请表、证书、审批表 |
| 竞赛获奖 | `comp.award` | 获奖记录 id | 报名表、作品、证书 |
| 竞赛成果 | `comp.work` | 成果记录 id | 成果证明、作品 |
| 家庭困难 | `finance` | 资助记录 id | 个人申请表、家庭情况说明 |
| 入团/入党 | `party` | 阶段记录 id | 申请书、思想汇报、推荐表 |
| 主题班会 | `meeting` | 会议记录 id | 照片、签到表、会议记录 |
| 班团组织 | `org` | 组织记录 id | 活动照片、记录、名单 |

班级评议材料挂 `reviewRound`；个人材料不要挂到评议批次上，否则一个人不能有不同阶段的材料。

### 5.4 材料分类与完整度策略

新增 `src/renderer/src/utils/attachmentPolicy.js`（纯配置，不碰文件）：

```js
export const ATTACHMENT_POLICY = {
  honor: {
    label: '评优材料',
    categories: ['application', 'certificate', 'approval', 'publicity', 'other'],
    requiredForFinal: ['certificate'],
    sensitiveByDefault: false
  },
  'comp.award': {
    label: '竞赛获奖材料',
    categories: ['application', 'work', 'certificate', 'notice', 'photo', 'other'],
    requiredForFinal: ['certificate'],
    sensitiveByDefault: false
  },
  finance: {
    label: '资助材料',
    categories: ['application', 'proof', 'approval', 'publicity', 'other'],
    requiredForFinal: ['application'],
    sensitiveByDefault: true
  },
  'finance.review': {
    label: '班级评议材料',
    categories: ['reviewPhoto', 'committeeSheet', 'reviewRecord', 'publicity', 'other'],
    requiredForFinal: ['reviewPhoto', 'committeeSheet', 'reviewRecord'],
    sensitiveByDefault: true
  },
  party: {
    label: '党团材料',
    categories: ['applicationLetter', 'thoughtReport', 'recommendation', 'stageForm', 'other'],
    requiredForFinal: ['applicationLetter'],
    sensitiveByDefault: true
  },
  meeting: {
    label: '班会材料',
    categories: ['meetingPhoto', 'meetingRecord', 'signIn', 'other'],
    requiredForFinal: ['meetingPhoto', 'meetingRecord'],
    sensitiveByDefault: false
  }
}
```

完整度只做提示：

- 列表显示 `材料 2/3` 或 `缺证书`；
- 点“标记完成/归档”时弹一次清单，允许“仍然完成”；
- 导出材料包时默认只带已选材料，缺必填项给警告，不静默。

## 6. 文件落盘与 IPC

### 6.1 目录

```text
userData/
  attachments/
    honor/<recordId>/
      20261024-xxxx-申请表.pdf
    reviewRound/<roundId>/
      20261024-xxxx-评议照片.jpg
    ...
  attachments-trash/
    2026-10-24/<...>        # 删除后 30 天保留
```

按 owner 分目录，原因：

- 删除一条记录时可以只处理它的目录；
- 选择性恢复/一人一档导出按 owner 取文件；
- 不会出现“listFiles 把别的模块文件列出来”的老问题（`policyIpc`/`compIpc` 已经踩过）。

### 6.2 新增 `main/attachmentsIpc.js`

复用 `docsIpc` 的：

- `isAllowedExt`
- `safeFileName`
- `MAX_BYTES`（建议 64MB）
- `extOf`

新增通道：

- `attachments:addFile({ ownerType, ownerId, name, buffer })`
- `attachments:openFile({ storedName })`
- `attachments:revealFile({ storedName })`
- `attachments:deleteFile({ storedName })`（移到 `attachments-trash`，不直接 unlink）
- `attachments:listPresent()`（返回存在的 storedName 集合，用于“文件不在本机”提示）
- `attachments:restoreFile({ storedName })`（从 trash 恢复）
- `attachments:purgeTrash({ before })`（30 天清理，仅启动/手动）

安全约束：

- `ownerType` 白名单；`ownerId` 只允许 `[A-Za-z0-9_-]`，避免路径注入。
- `storedName` 只接受相对路径，主进程 `resolve` 后必须仍在 `attachments/` 内。
- 文件大小、扩展名、空文件、同名不覆盖（`时间戳-随机-原名`）。
- 不返回绝对路径给渲染层；打开/定位由主进程拼。
- 白名单沿用资料库：PDF/图片/Office/文本/压缩包；**不加** html/svg/js/exe/bat/cmd/ps1/lnk。
- 单条记录建议上限：30 个文件 / 200MB；总额超出时提示先清理或压缩，不静默失败。

### 6.3 与 `recordFilesIpc` 的关系

- `recordFilesIpc` 继续服务政策库/竞赛旧通知文件；不强行改。
- 新附件系统独立 `attachmentsIpc`，但共享同一套校验函数。
- `CompDetailDrawer` 的旧 `record.notice` 保留只读卡片；新上传走 `attachments`。后续再做一次性迁移（见 9.3）。

## 7. UI/UX

### 7.1 通用 `AttachmentPanel.vue`

```text
材料（4）        完整度 3/4    [上传材料] [拍照/粘贴]
[申请表] [评议照片] [证书] [其他]
┌────┐ ┌────┐ ┌────┐ ┌────┐
│缩略│ │缩略│ │PDF │ │文件│
└────┘ └────┘ └────┘ └────┘
```

能力：

- 多选文件；拖拽上传；粘贴剪贴板图片。
- 分类选择（上传前/后都可改）。
- 图片缩略图；PDF/Office 图标；点击预览或系统打开。
- 重命名显示标题（不改磁盘文件名）、排序、删除确认。
- 标记“隐私材料”；隐私材料默认不进普通导出。
- 显示“文件不在本机”（换机/恢复后）并给“重新上传/打开所在文件夹”。
- 上传进度与失败原因；不吞错。
- 移动端/窄屏单列，不横向溢出。

`AttachmentPanel` 只认 `ownerType/ownerId` 和 `policy`，不认业务模块；这样以后新增“评优”“资助”“党团”都不重写。

### 7.2 各模块接入位置

| 模块 | 入口 |
|---|---|
| 评优榜样 Honor | 学生时间线里每条荣誉的“材料 N”按钮；班级视图加“评议材料”入口（reviewRound） |
| 科创竞赛 Comp | `CompDetailDrawer`：旧通知文件卡片 + 新 `AttachmentPanel`（获奖/成果分别挂） |
| 家庭困难 Finance | 班级钻取头部“班级评议材料”；个人记录时间线“个人材料” |
| 党团发展 Party | 阶段时间线每条记录的“材料 N” |
| 主题班会 Meeting | 班会记录详情/编辑抽屉 `AttachmentPanel` |
| 班团组织 Org | 组织记录详情抽屉 `AttachmentPanel` |

统一交互：

- 列表行显示 `📎 N`；有缺项时显示 `材料 2/3`（颜色提示，不阻断）。
- 详情抽屉顶部固定“材料”区，不用再跳页面。
- 材料区默认展开最近上传的 3 个，其余“查看全部”。
- 删除附件二次确认；删除后进回收站，可在“最近删除”恢复。

### 7.3 新建记录的草稿材料

问题：新建记录还没保存时没有 id，无法挂 owner。

方案 A（推荐）：

- 打开新建弹窗时生成 `draft:<uuid>` 作为临时 owner；
- 上传先挂草稿；
- 保存时把 `ownerId` 批量改为正式记录 id；
- 取消时删除草稿元数据 + 文件（或进草稿回收站）。

方案 B：

- 先保存基本记录，再开放材料上传；
- 简单，但用户要“先保存再补材料”，不如 A 顺手。

建议 v1 用 A，但只在 `AttachmentPanel` 内部做，不改 `useCrud` 的公共保存逻辑。

## 8. 备份、恢复与导出

### 8.1 备份格式（硬依赖）

当前备份是 JSON；材料二进制必须在 **完整 ZIP** 里：

```text
backup.zip
  backup.json          # 业务集合 + attachments 元数据 + reviewRounds
  manifest.json        # 文件数、总大小、sha256 清单
  attachments/         # 按 storedName 原样
  documents/           # 资料库文件（v3.2 1D 已有计划）
```

`backup.json` 里的 `attachments` 是元数据；ZIP 里的文件是二进制。二者缺一不可：

- 只有 JSON → 材料引用还在，文件不在；恢复后必须逐条标“文件缺失”。
- 只有文件没有元数据 → 恢复后不知道属于谁；不能这么做。

### 8.2 自动/更新前备份

- 默认包含 attachments；超过 500MB 给“仅数据 JSON”选项，并明确提示材料不会包含。
- 更新前备份也包含；如果材料过大，至少保证“数据 JSON + 最近 N 个材料”或提示“本次不含材料”。
- 不建议静默跳过材料；用户会以为备份完整。

### 8.3 选择性恢复

按 owner 选择：

- 一条荣誉/资助/党团记录 → 该记录 attachments；
- 一个评议批次 → reviewRound + 它的 attachments；
- 一个班级时间段 → 该班相关记录和批次。

恢复前预演：材料数量、总大小、缺失文件列表。默认只增不覆盖；冲突时让用户选择“保留现有/替换”。

### 8.4 材料导出

- 一人一档、评优材料包、班级评议包：可选附件分类；
- 高敏感材料默认不勾选，用户显式勾选并看到“明文导出”提示；
- ZIP 目录按“学生/奖项/材料分类”分层，文件名保留原名；
- 缺文件时写 `缺失材料.txt`，不静默。

## 9. 迁移与兼容

### 9.1 Schema

- `SCHEMA_VERSION` 从当前升到 5（或 6，视 v3.2 材料中心占用）；
- 新增集合 `attachments`、`reviewRounds`；
- 加入 `BACKUP_COLLECTIONS`、`DATA_COLLECTIONS` 和 `getSnapshot`；
- 迁移幂等，旧备份缺集合时补空数组。

### 9.2 旧记录

- 没有 `id` 的业务记录先补稳定 id（迁移时生成并写回）；
- `honor`/`finance`/`party`/`meeting`/`org` 记录 id 作为 ownerId；
- 班级评议批次按“模块+学期+班级+标题”去重生成。

### 9.3 旧 `comp.notice`

- 不强制迁移：旧通知文件继续用 `record.notice` + `comp-files` 展示；
- 提供“并入材料库”按钮：复制/移动文件到 attachments，创建元数据；
- 旧文件若不在备份范围内，需要在迁移时明确提示“旧通知文件不在本备份中”。建议在附件系统 v1 中把 `comp-files` 也纳入完整备份，避免旧数据丢失。

### 9.4 旧备份

- 旧 JSON 备份没有 attachments：恢复后正常，材料区为空；
- 如果 JSON 里有 `attachments` 元数据但 ZIP 缺文件：逐条标缺失，不报“恢复成功”。

## 10. 隐私与安全

- 附件只在本地；不上传、不联网、不进 AI 上下文。
- 资助/入党材料默认 `sensitive: true`；普通导出不勾选，全量备份仍包含（用户已明确不做加密备份）。
- 备份/导出界面必须写：“材料是明文文件，请存放在受控位置；不要发到公开群。”
- 文件预览禁止 HTML/SVG/JS；文档用系统程序打开时提示来源。
- 文件名可能含学生姓名；可把磁盘名改为 `uuid.ext`，显示名仍在元数据，减少目录被误发时的泄露面。建议默认用 `uuid`，保留原名只做显示。
- 日志只记“上传/删除/恢复 + 记录类型 + 数量”，不记文件正文/原件名中的学生信息。
- 不把附件加入全局搜索/AI 检索；以后做 OCR 也必须显式开关 + 脱敏预览。

## 11. 分阶段计划

### 阶段 0：确认与原型（3–5 天）

- 确认 owner 粒度（记录/评议批次/学生时间线）。
- 确认材料分类、必填清单、敏感默认。
- 画 `AttachmentPanel` 和 `ReviewRoundDrawer` 线框。
- 用 10 个真实文件（2 张照片、1 个 PDF、1 个 docx、1 个 xlsx）验证落盘/预览/打开。

### 阶段 1：通用底座（约 2 周）

- `attachmentsIpc` + `attachments-trash`。
- `attachments` 集合、schema/迁移。
- `AttachmentPanel`（上传/分类/预览/删除/隐私/文件缺失）。
- 草稿 owner 改挂。
- 备份 ZIP 含 attachments；旧 JSON 兼容。
- **退出标准**：Comp 详情能挂 3 个文件；备份后新 profile 恢复，文件能打开；删除记录进回收站可恢复。

### 阶段 2：评优 + 竞赛（约 2 周）

- Honor 时间线每条记录的“材料 N”。
- Comp 获奖/成果替换旧通知单文件。
- 列表材料计数/缺项提示。
- 班级评议批次（Honor 班级视图）+ 评议照片/小组名单。
- **退出标准**：一条荣誉有证书+申请表；一个班级评议有照片+签到表；列表能看到计数。

### 阶段 3：资助评议（约 2 周）

- `reviewRounds` 的资助类型。
- 个人申请表/证明（敏感默认）。
- 班级评议照片/评议记录/小组名单/公示。
- Finance 班级钻取入口与个人时间线入口。
- **退出标准**：一个班完成“个人材料 + 班级评议材料”；导出评议包时敏感项默认不勾。

### 阶段 4：党团 + 班会 + 组织（约 1.5–2 周）

- Party 阶段记录：入团/入党申请书、思想汇报、推荐表。
- Meeting：会议照片、签到表、会议记录。
- Org：活动照片、记录、成员名单。
- **退出标准**：四类记录各挂 2 个材料；1 个 1024 宽屏详情抽屉无溢出。

### 阶段 5：收口（约 1 周）

- 材料完整度、缺失文件提示、批量导出。
- 全量备份/选择性恢复/回收站联调。
- E2E/视觉/a11y/性能（大图、30 个文件、200MB）。
- **退出标准**：完整备份往返、选择性恢复、删除恢复、导出材料包全过。

总计：**约 8–10 周**（一个人；如果只做阶段 1+2，约 4–5 周可先发“记录材料 v1”）。

## 12. 发布切片建议

| 切片 | 内容 | 依赖 | 估算 |
|---|---|---|---|
| **v3.3.0 记录材料 v1** | 通用附件 + 备份 + Comp/Honor/Meeting | v3.2.1 备份/回收站 | 5–6 周 |
| **v3.3.1 评议材料** | Finance reviewRound + Party/Org + 完整度/导出 | v3.3.0 | 3–4 周 |
| **v3.3.2 迁移/旧通知** | comp.notice 并入、旧备份提示、材料检索 | v3.3.1 | 1 周 |

如果 v3.2.1 还没做，**不要先做附件**：删除恢复和完整备份是附件的地基，返工成本高。

## 13. 验收场景（建议直接写进 E2E）

1. 竞赛获奖：新建获奖 → 上传 1 张证书 + 1 份 PDF 申请表 → 保存 → 重开详情 → 材料 2 个，均能预览/打开。
2. 评优：一条荣誉上传证书；列表显示 `📎 1`；删除材料 → 回收站恢复 → 仍在。
3. 资助个人：上传申请表（自动隐私）→ 普通导出材料包默认不含 → 勾选“包含隐私材料”后包含。
4. 资助班级：建评议批次 → 填 3 名评议成员 → 上传评议照片 + 签到表 → 缺“评议记录”时提示完整度 2/3。
5. 入党：阶段记录上传申请书；换机恢复后文件可打开；文件缺失时显示“不在本机”，不伪装成功。
6. 班会：上传 3 张照片 + 会议记录；列表显示材料数；删除会议 → 回收站恢复 → 材料一起回来。
7. 备份：完整 ZIP 含 `attachments/` 和 `manifest.json`；新 profile 导入后文件数/大小一致。
8. 旧 JSON 备份：导入成功，材料区显示“旧备份不含材料”，不报“恢复完整”。
9. 非法文件：`.exe`/`.html`/`.svg` 被拒；超过 64MB 被拒；同名文件不覆盖。
10. 窄屏：1024×768 详情抽屉材料区单列，无横向滚动。

## 14. 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| 附件体积失控 | 备份巨大、磁盘满 | 单文件 64MB、单记录 30 个/200MB；上传前显示总量；超过阈值提示 |
| 备份缺文件 | 换机后材料全丢 | ZIP + manifest；缺文件逐条列出；JSON-only 明确警告 |
| 敏感材料泄露 | 资助/入党材料被误发 | 默认隐私、导出二次确认、备份明文提示 |
| 删除不可逆 | 证书/评议照片丢失 | 附件软删除 + 回收站；记录删除不级联硬删 |
| 路径/注入 | 任意文件写入/打开 | owner 白名单、storedName 越界校验、扩展名白名单、无绝对路径 |
| 模块各写一套 | 行为不一致、漏洞 | 唯一 `AttachmentPanel` + 唯一 `attachmentsIpc`；模块只配置 policy |
| 旧数据不兼容 | comp.notice 文件丢失 | 保留旧卡片 + 迁移按钮；旧备份检测 + 提示 |
| 预览依赖 Office | 打不开 docx | 系统程序打开 + “来源可信”提示；不承诺内嵌预览所有格式 |
| 班级材料归属错 | 照片挂到某个学生 | 评审批次模型；个人/班级 owner 分开 |

## 15. 需要你确认的决策（按优先级）

1. **是否接受“评议批次”这个新实体？** 推荐接受；否则班级照片只能挂某个学生记录。
2. **个人材料挂记录，班级材料挂批次**，是否同意？
3. **材料完整度是提示还是硬门槛？** 推荐提示，不阻断保存。
4. **高敏感默认**：资助/入党材料默认隐私，普通导出不勾选；全量备份仍包含，是否接受？
5. **备份包含附件**：完整 ZIP 默认包含；超过 500MB 是否允许“仅数据 JSON”回退？
6. **单文件/单记录上限**：64MB/30 个/200MB，是否合适？
7. **先做哪些模块**：推荐 Comp + Honor + Meeting 先发，再做 Finance/Party/Org。
8. **旧 comp.notice**：先保留只读，还是一并迁移？
9. **HEIC/Office 预览**：v1 不支持 HEIC；Office 用系统程序打开，是否可接受？
10. **草稿材料**：新建记录时先挂草稿，保存后改挂正式 id；是否接受这种交互？

## 16. 本轮不做

- 不把附件正文送 AI / 不做 OCR。
- 不做多人共享/云同步/权限角色。
- 不做图片编辑/裁剪/打码（只做缩略图与隐私标记）。
- 不做附件全文检索（以后另开）。
- 不做自动识别证书真伪/去重（sha256 只提示重复）。
- 不改变现有政策库/资料库的独立目录（只共享校验函数）。
- 不做加密备份（按你之前的要求）。

## 17. 完成判定

- 五个模块的新增记录都能挂多张图片/多份文件，分类清晰；
- 个人材料/班级评议材料归属正确，不出现“挂错学生”；
- 列表能看到材料数量/缺项，详情能预览/打开/定位/删除/恢复；
- 完整备份 ZIP 包含附件；恢复/选择性恢复/换机后文件可打开，缺文件如实提示；
- 删除记录/附件可从回收站恢复；
- 高敏感材料默认不进普通导出，备份明文有明确提示；
- 1024/1440/1920 无横向溢出；上传/预览/列表不卡顿；
- 旧 `comp.notice` 与旧 JSON 备份有明确兼容提示，不静默丢文件。

---

## 附：为什么不是“每个页面加一个上传框”

- 评优、竞赛、资助、党团、班会五个模块的“上传”看似一样，真正不同的是**归属**和**必填项**；上传逻辑一样。
- 如果五处各写：
  - 五套路径校验，迟早有一处漏；
  - 五套删除逻辑，回收站要改五次；
  - 五套备份逻辑，漏一个模块就丢一类材料；
  - 五套 UI，行为不一致。
- 正确拆法是：**一个附件底座 + 一份模块策略 + 五个接入点**。

## 附：建议的最小可用版本（MVP）

如果不想一次做 8–10 周，先做：

1. `attachments` 元数据 + `attachmentsIpc` + `AttachmentPanel`；
2. Comp 获奖、Honor 荣誉、Meeting 班会三个模块；
3. 完整 ZIP 备份 + 删除恢复；
4. 图片/PDF 预览、分类、隐私标记、缺项提示；
5. 先不做评议批次/Finance/Party/Org。

约 **4–5 周**，能验证“上传—归属—备份—恢复”整条链，再扩到评议和党团。
