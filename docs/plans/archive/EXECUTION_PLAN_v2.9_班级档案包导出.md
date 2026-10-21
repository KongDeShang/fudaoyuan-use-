# EXECUTION_PLAN_v2.9 · 班级档案包导出与课表增强

> 版本：v2.9.0 ｜ 作者：孔德尚 ｜ 状态：待确认
> 关联：P15 导出多样化、P16 照片与主数据分离（照片桶 wb:photos）、importer.js（SheetJS 复用）

> **评审修订（2026-10-20，优先于下文冲突内容）**
>
> 下文保留作需求背景，但其中 ZIP 选型、导入中心数量、综测入口、课表网格解析、
> 成绩学分回退和测试文件位置均以本修订段为准。
>
> **目标版本**：下一个未占用版本（建议 `v2.10.0`）。`v2.9.0` 已发布，不能把本计划
> 再写进已发布的版本说明。

## 0. 评审结论：先修 9 个硬问题

1. **不新增 JSZip。** 项目已有唯一 ZIP 实现 `src/main/zip.js`，支持 UTF-8 文件名、
   CRC32、deflate 与单测往返。班级档案包应通过主进程 IPC 调 `makeZip`，不要引入第二套
   ZIP 实现。若坚持纯渲染层打包，必须明确接受两套实现长期并存的成本。
2. **照片不能只读 `photoStore.getPhoto`。** 刚上传、尚未迁移进桶的照片仍在
   `student.photo` 里。所有头像/导出统一调用 `getStudentPhoto(student)`。
3. **“班级档案包”不是“学生完整档案”。** 本期交付物是花名册、照片、说明；谈话、成绩、
   考勤等记录集合不在本期，文案不能写成“完整材料”。
4. **导入中心不是 11 个集合，是 13 个。** 现有 7 个 + 新增 6 个 = 13。
5. **综测已经有入口。** `Scores.vue` 已有“综测成绩”页签；导入入口应加到该页签，
   导入中心只是统一汇总，不是“唯一入口”。
6. **`ImportRows` 不支持“无 key 逐行新增”。** 没有主键的行会被 `signature()` 判为
   无法归档。科创赛事必须定义复合主键，不能靠无 key 自动新增。
7. **课表网格解析器必须一起改。** 只改 `LESSON_COLUMNS` 不够；
   `scheduleGrid.js` 的“课程|教师|地点|周次”格式、模板说明、解析与回写都要支持第五段
   学分，并兼容旧四段格式。
8. **成绩学分回退不能只传 `timetable` 数组。** 还必须知道成绩属于谁、哪个班、哪个学期，
   再按“班级 + 学期 + 归一后的课程名”匹配；同名课程、跨班、跨学期都不能串。
9. **AI 课表不是新增域。** `entities.js` 已经有 `DOMAINS.timetable`，目前是
   `askable:false, words:[]`；应解禁并补词表、意图、筛选口径、schema 与测试。

另：

- 测试统一放仓库根目录 `tests/`，不要放在 `src/renderer/src/utils/` 下。
- 所有时间戳用本地日期工具，不用 `toISOString().slice(0,10)`。
- 每一批完成后先跑测试、再提交，通过后才进入下一批；公开 Release 必须最后单独确认。

---

## 修订版总目标

| 批次 | 交付 |
| --- | --- |
| A | 班级花名册档案包（花名册 + 照片 + 说明） |
| B | 课表学分字段、网格导入兼容、档案小课表显示 |
| C | AI 课表查询（课程/地点/教师/学分/当天课程） |
| D | 成绩缺学分时回退课表，一处口径全站生效 |
| E | 新增 6 个导入集合（总计 13 个） |
| F | 各页导入入口 + 导入中心 |
| G | 全量验证、视觉基线、冒烟与发布检查 |

---

## A. 班级花名册档案包（修订）

### A1. 用户流程

- 入口：学生页 → 更多 → **导出班级花名册包（含照片）**。
- 班级下拉显示：班级、人数、有照片人数。
- 默认班级：当前班级视图的 `activeClass` → 当前工作区班级 → 都没有则要求选择。
- “未分班”不作为正式班级出现在下拉里；如确需导出，单独标“临时分组”。
- 空班级提示“该班暂无学生”，不生成空 ZIP。
- 选项只有“包含敏感字段”（默认关闭）；照片是本功能的核心，不另设开关。
- 进度按真实阶段显示：读取学生与照片 X/Y → 生成花名册 → 打包并保存。
- 完成后由主进程弹保存对话框；取消不算失败。

### A2. 架构

**推荐：复用主进程 ZIP，不新增 JSZip。**

- `src/renderer/src/utils/classArchive.js` 负责纯数据：
  - 花名册 workbook；
  - 照片收集；
  - 说明文本；
  - 返回 `{ fileName, entries, warnings }`。
- 新增 `src/main/classArchiveIpc.js`：
  - `assertTrusted(event)`；
  - 只接受 basename，拒绝绝对路径、`..`；
  - 限制条目数、单条大小、总大小（建议 1000 条 / 200MB）；
  - `makeZip(entries)`；
  - `dialog.showSaveDialog`；
  - `writeFileAtomicAsync` 落盘；
  - 返回 `{ ok, path, canceled }`。
- `preload/index.js` 暴露 `classArchive.save`；`utils/ebridge.js` 封装桌面调用与
  “网页预览模式不支持”的明确提示。

### A3. 花名册与照片

标准列：

`学号、姓名、性别、班级、专业、年级、政治面貌、民族、出生日期、手机号、邮箱、
宿舍楼、宿舍号、学籍状态、重点关注、照片（有/无）、备注`

敏感列（勾选后才加）：

`身份证号、家庭住址、家长姓名、家长电话、紧急联系人、紧急联系电话`

- 学号必须按字符串写入，读回时 `cell.t === 's'`；不要依赖社区版不支持的 `cellStyles`。
- 所有文本单元格按字符串写入，避免 `= + - @` 开头内容被部分表格软件当公式。
- `班级统计` sheet 增加：班级、学期、班主任、人数、男女、重点关注、照片数、
  无照片/坏照片数、导出时间、导出人、应用版本、是否含敏感字段。
- 照片使用 `getStudentPhoto(student)`；支持 jpeg/png/webp；演示数据 SVG 按实际格式
  处理或跳过并记入说明。
- 文件名 `学号-姓名.ext`；学号为空用 `student-<id>`；统一 `safeFilename`，冲突追加
  `-2`、`-3`。坏 data URL 跳过并写入“无照片/坏照片名单”。
- 演示模式：花名册过 `maskDeepForDemo`，照片不导出，说明文件写明原因。

### A4. 测试

- 学号前导零/12 位数字不转科学计数。
- 正常/无照片/坏照片/空学号/重名文件名。
- 空班级拒绝生成。
- 敏感字段默认不出现，勾选后出现。
- 演示模式文本打码、照片不导出。
- 用 `src/main/zip.js` 的 `readZip` 独立解包验证中文名与内容，不只用打包库自读。
- 手工用资源管理器、7-Zip 解压；macOS 归档在发布检查中人工确认。

---

## B. 课表学分（修订）

### B1. 数据与网格

- `dataSheets.js`：`LESSON_ALIASES` 加 `credit`；`LESSON_COLUMNS` 加可选“学分”列。
- `normalizeLesson`：`3`/`3.5` 转数字；空不写；非法值不静默变 0。
- **必须改 `scheduleGrid.js`**：
  - 新格式 `课程|教师|地点|周次|学分`；
  - 旧四段格式继续可用；
  - 空段不覆盖已有值；
  - 模板说明同步。
- `Timetable.vue`：表单加学分、编辑回显；格子优先显示教师与地点，学分放详情/tooltip，
  不把每格堆满。
- `MiniSchedule.vue`：窄格仍只显示课程名；tooltip 改为
  “课程 · 地点 · 教师 · 学分 · 周次”。

### B2. 导入警告通道

现有 `mergeRows` 只有“跳过行”，没有“已导入但有问题”的通道。增加最小扩展：

- `sheet.warn(record, raw)` 返回字符串；
- `stat.warnings: [{ line, message }]`；
- `ImportDialog` 预演页显示“N 条提示”，可展开；
- 不影响新增/更新计数；没声明 `warn` 的旧表行为不变。

非法学分保留课程、丢掉错误学分，并进入警告列表；不阻断整份导入。

### B3. 测试

- 旧四段/新五段网格都能导入。
- 学分合法、空值、非法文本三种情况。
- 模板说明、解析、导出三处一致。
- MiniSchedule 有/无学分两种 tooltip。

---

## C. AI 课表查询（修订）

### C1. 共享查询层

新增 `src/renderer/src/utils/timetableQuery.js`，builder 与 readTools 共用：

- `resolveTimetableContext(store, question, now)`：
  - 班级：明确班级 → `settings.workspaceClass` → 只有一个班时用它 → 否则澄清；
  - 学期：明确学期 → 设置当前学期 → 数据里最新学期；
  - 星期：今天/明天/周三；
  - 时段：上午 1–4、下午 5–8、晚上 9–10，按 `schedule.js` 口径；
  - 当前周次：`semesterStart` + `weekOfDate`。
- `dayLessons`、`courseLessons`、`courseCredits`。

### C2. 接线

- `entities.js`：把现有 `DOMAINS.timetable` 改为 `askable:true`，加入受控词。
- `answer.js` / `answerBuilders.js`：增加 timetable 意图与 builder。
- `readTools.js`：增加 `timetable.day`、`timetable.course`、`timetable.credits`，
  内部只调用 `timetableQuery`，不复制过滤逻辑。
- `ai/schema.js`、AI 帮助文案、快捷问法同步。
- 更新 `entities/answer/readTools/aiChatPanel` 相关测试。

### C3. 口径

- 学分汇总先按“班级 + 学期 + 课程名”去重，不能按每节课重复加。
- 单双周在当前周可知时过滤；不可知时保留并显示周次。
- 跨班同名课程不串；跨学期同名课程不串。
- 课程名至少做 trim、空格、全/半角括号归一；只有唯一匹配才回退。
- 没有课表时明确说“还没有导入课表”，不编造。

---

## D. 成绩学分回退（修订）

### D1. API

不能把 `timetable` 数组直接塞进 `computeScoreStats`。建议：

```js
computeScoreStats(list, { creditResolver } = {})
```

规则：

1. 成绩自带有效 `credit > 0`：用成绩；
2. 否则用 `creditResolver(record)`；
3. resolver 只在班级、学期、课程唯一匹配时返回学分；
4. 无法唯一确认时按 1，不猜。

新增 `utils/creditResolver.js`：

- 预建 `className | term | normalizedCourse → Set<credit>` 索引；
- 从成绩记录取 `studentName`、`subject/course`、`termOf('scores', record)`；
- 需要 `store.classOf(studentName)`；
- 同一门课多节出现时 Set 去重；
- 冲突学分返回空，不任选一个。

### D2. 调用点

必须逐个改并测试：

`scoreBoard.js`、`alertRules.js`、`riskRadar.js`、`compareScore.js`、
`studentProfile.js`、`answerBuilders.js`、`avgOfStudents` 及其上层。

### D3. 测试

- 成绩自带学分优先；
- 成绩缺学分 + 课表唯一 → 课表学分；
- 同名多格不重复；
- 跨班/跨学期不串；
- 学分冲突 → 按 1；
- 旧数据无学期 → 与现状一致；
- `ai:eval` 基线变化有说明。

---

## E. 导入扩展（修订）

### E1. 集合与入口

新增 6 个集合：`zongce`、`finance`、`honor`、`comp`、`comp_awards`、`comp_works`；
总计 **13** 个。

- `Finance.vue`、`Honor.vue`、`Comp.vue` 保留就近导入；
- `Comp.vue` 按 tab 绑定 `comp` / `comp_awards` / `comp_works`；
- `Scores.vue` 的“综测成绩”页签增加导入；
- 导入中心做成隐藏路由 `/import-center`（`hidden:true`），从“设置 → 数据”进入，
  不新增常驻侧边栏项；
- 卡片由 `Object.values(DATA_SHEETS)` 动态生成，不写死数量。

### E2. 新集合主键

| 集合 | 主键 |
| --- | --- |
| zongce | 学生 + 学期 |
| finance | 学生 + 日期 + 类型 |
| honor | 学生 + 日期 + 奖项名称 |
| comp | 赛事名称 + 日期 |
| comp_awards | 学生 + 赛事名称 + 获奖级别 + 日期 |
| comp_works | 学生 + 成果名称 + 日期 |

必填主键缺失就跳过并报行号；不能生成随机身份，否则重复导入会持续新增。

### E3. 字段

- 每个新条目补全：`collection`、`label`、`aliases`、`key`、`keyAll`、`idPrefix`、
  `normalize`、`validate`、`template`、`templateSensitive`、`export`、
  `exportSensitive`、`student`。
- zongce：总分 0–100；六维按 20/35/15/10/10/10 校验；等级走 `ZONGCE_GRADES`。
- finance：金额数字；类型/等级/状态走现有常量；日期有效。
- honor：类型/级别走现有常量；单项类别只在对应类型下校验。
- comp_awards/works：学生必须认得到；枚举走现有常量。
- comp：不挂学生，但赛事名称与日期必填。
- 可选值不认识走 `warn`；必填值无效走跳过。

### E4. 测试

- 每个新集合：新增、同主键更新、空主键跳过、重复行不重复新增、撤销导入。
- zongce 导入后 `Scores.vue` 与档案抽屉均可见。
- comp 三类 collection 与 tab 对应。
- 导入中心 13 个集合、模板下载、导入弹窗可用。
- 非 student 集合不出现“新增字段”入口。

---

## F. 修正后的实施顺序

1. **A 班花名册档案包**：纯数据 → 主进程 ZIP/保存 → 学生页入口 → 测试 → 提交。
2. **B 课表学分**：dataSheets → scheduleGrid → Timetable/MiniSchedule → 警告通道 →
   测试 → 提交。
3. **C AI 课表**：timetableQuery → DOMAINS/INTENTS/READ_TOOLS/schema → 测试 +
   `ai:eval` → 提交。
4. **D 成绩学分回退**：creditResolver → scoreStats → 全调用点 → 测试 + `ai:eval` →
   提交。
5. **E 导入数据层**：6 个集合 + 主键/校验/归一 + 测试 → 提交。
6. **F 导入入口**：Finance/Honor/Comp/Scores + 导入中心 + 测试 → 提交。
7. **G 收尾**：`verify` + `visual:check` + `smoke` + 手工验收 → 等用户确认发布。

每批未通过测试不得进入下一批；UI 批次只更新有意的视觉基线；发布前再次确认不修改
已发布的 v2.9.0 标签与资产。

---

> 以下为原计划内容，仅保留作需求背景。与上方“评审修订”冲突之处，一律以上方修订为准。

## 一、背景与目标

辅导员高频场景：领导/评奖/存档需要"一个班的完整材料"。现在学生模块只能导出
Excel/CSV/JSON（不含照片），照片散在本地桶里，无法一次交付。

**目标**：选中班级 → 一键导出 `班级档案包.zip`，内含：

| 内容 | 说明 |
| --- | --- |
| 花名册.xlsx | 真 xlsx（非 HTML 伪 xls），全字段 + 班级统计 sheet |
| 照片/ | 每生一张，命名 `学号-姓名.jpg`（按实际格式） |
| 说明.txt | 导出时间、数据范围、无照片名单、格式说明 |

一个 zip = 一份可直接上交的班级材料。

---

## 二、功能定义（用户视角）

**入口**：学生页 → 右上「更多」下拉 → 新增一项 **「导出班级档案包（含照片）」**

**交互流程**：
1. 点击后弹出班级选择框：列出所有班级 + 人数 + 有照片人数（`el-select`，默认当前工作区班级）
2. 确认 → 显示进度弹窗（读取照片 → 生成花名册 → 打包），可感知不假死
3. 完成 → 下载 `班级档案包-机械2301班-2026-10-20.zip`（沿用现有 blobDownload 通道）

**边界**：
- 只允许选一个班级（档案包按班交付；全选导出不属于本需求）
- 无照片学生：花名册标「无照片」，zip 内不建文件，说明.txt 列出名单
- 空班级（0 人）：提示"该班暂无学生"，不产出 zip

---

## 三、技术方案

### 3.1 ZIP 打包：新增 `jszip`（推荐，需确认）

- **为什么不自写**：zip 的正确性陷阱在中文文件名（UTF-8 标志位）、CRC32、
  本地头/中央目录结构，手写容易产出"能打开但个别解压器报错"的文件；
  项目工程门槛（@ts-check、单测、审计）要求导出物可被权威方式验证。
- **jszip 优点**：成熟、纯 JS、打进 bundle 后**离线可用**（不违反"零依赖离线"精神——
  它和 xlsx 一样是打包进本地的库，不是运行时联网依赖）；自带 `loadAsync` 可供测试反向解压验证。
- **落位**：`devDependencies`（与 xlsx 同层，renderer 由 vite 打包进 bundle）。
- **备选**：若坚持零新增依赖，可自写 `utils/zipStored.js`（stored 无压缩 + CRC32，约 130 行），
  但测试需要自研 readZip 反向验证，风险和工作量都更大。**推荐 jszip。**

### 3.2 花名册：复用已有 SheetJS（`xlsx`）

- `importer.js` 已用 `await import('xlsx')`，同款动态引入。
- 生成：`XLSX.utils.aoa_to_sheet` → `book_new` → `book_append_sheet` → `write`（type: 'array'）。
- **学号防科学计数法（关键）**：12 位学号默认会被当 number 转科学计数。
  写入前转 String，并对学号列设置文本格式（单元格 `z: '@'`，或整列 `cellStyles` 处理）。
- 两个 sheet：
  - `花名册`：学号、姓名、性别、政治面貌、民族、出生日期、联系方式、宿舍、
    家庭住址、状态、重点关注、照片（有/无）、备注
  - `班级统计`：总人数、男生、女生、重点关注人数、导出时间、数据来源说明

### 3.3 照片读取：复用 `photoStore.getPhoto(studentId)`

- 返回 dataURL（`data:image/png;base64,...`）。
- 流程：解析 MIME 定扩展名（png/jpg/jpeg/webp）→ atob 解码 → `Uint8Array` → `zip.file()`。
- 无照片/坏照片（dataURL 解析失败）：跳过 + 计入说明.txt。
- 性能：班级粒度 ≤ 60 人，内存可控（每人 dataURL 约 20–200KB），无需流式。

### 3.4 说明.txt

```
班级档案包 · 辅导员工作平台 v2.9.0
导出时间：2026-10-20 14:30
班级：机械2301班（43 人）
照片：40 人有照片，3 人无照片（名单：XXX、XXX、XXX）
花名册列含义见 Excel 表头；照片文件名 = 学号-姓名。
```

---

## 四、文件变更清单

| 文件 | 动作 | 内容 |
| --- | --- | --- |
| `package.json` | 修改 | 新增 devDependency `jszip` |
| `src/renderer/src/utils/classArchive.js` | **新增** | 核心逻辑：buildClassArchiveZip(store, className, photos) |
| `src/renderer/src/utils/classArchiveExport.test.js` | **新增** | 单测 |
| `src/renderer/src/views/Students.vue` | 修改 | 更多下拉新增「导出班级档案包」+ 班级选择弹窗 + 进度反馈 |
| `src/renderer/src/utils/exportSheets.js` | 修改 | （可选）暴露 `sheetToXlsxBlob` 供复用，或逻辑放 classArchive 内部 |

> 不动：photoStore.js（只读复用 getPhoto）、importer.js、备份链路。

---

## 五、实现步骤

**阶段 1：核心逻辑（纯函数，可先测）**
1. 安装 jszip（devDependencies）
2. 新建 `utils/classArchive.js`：
   - `buildRosterSheet(students)` → SheetJS workbook（含统计 sheet，学号文本格式）
   - `collectPhotos(students, getPhoto)` → `{ files: [{name, bytes}], missing: [names] }`
   - `buildClassArchiveZip({ store, className, getPhoto })` → `Promise<Uint8Array>` + 说明.txt 文本
3. 单测覆盖（见 §六）

**阶段 2：界面接入**
4. Students.vue：下拉新增项 + 班级选择对话框（复用班级分组数据，默认当前班）
5. 进度弹窗：读取照片/打包两段式进度（el-dialog + 简易百分比）
6. 完成后 blobDownload 下载；失败统一 ElMessage 具体原因

**阶段 3：验证与收尾**
7. `npm run verify` 全绿
8. 手工验收：真实班级导出 → 系统解压 → 核对花名册/照片/说明.txt
9. 提交

---

## 六、测试计划（单测）

| 用例 | 断言 |
| --- | --- |
| 正常导出 | `zip.loadAsync` 解压后：花名册.xlsx 存在且可 parse、照片数=有照片人数、说明.txt 含班级名 |
| 学号文本格式 | 解析花名册 sheet，学号单元格为文本（不以科学计数出现，值=原学号） |
| 无照片学生 | zip 中无该生文件；说明.txt 名单包含该生；花名册该行标「无照片」 |
| 全班无照片 | zip 内无照片目录；导出成功，说明.txt 写明 |
| 空班级 | 拒绝导出，返回明确原因 |
| 中文文件名 | 解压后照片文件名 = `学号-姓名.jpg` 精确匹配 |
| 数据URL 损坏 | 该生跳过计无照片，不中断整体导出 |

> 照片桶在测试中注入 mock（getPhoto 可注入，保持 photoStore 只读）。

---

## 七、验收标准

1. 学生页下拉出现「导出班级档案包」，班级选择弹窗显示人数/照片数
2. 导出 zip 可被 Windows 资源管理器、7-Zip、macOS 归档正常解压（中文名不乱码）
3. 花名册用 Excel/WPS 打开无"格式与扩展名不一致"警告，学号不转科学计数
4. 照片文件名与花名册学号一一对应
5. 无照片/坏照片有名单交代，不静默丢失
6. `npm run verify` 全绿（lint / typecheck / strict / test / build / bundle）

---

## 八、风险与对策

| 风险 | 对策 |
| --- | --- |
| zip 中文文件名兼容 | jszip 自动设 UTF-8 标志位；验收步骤 2 用三种解压器实测 |
| 学号科学计数 | 文本格式列 + 单测断言 |
| 大班级内存 | 提示一次一个班；如 >100 人照片，先转存临时 Blob 再逐个写入 |
| 照片桶损坏 | getPhoto 返回异常 dataURL 时跳过并计入名单，不抛中断 |
| 与用户进行中的 import 改动冲突 | 新增文件为主，Students.vue 改动独立，提交前 git status 确认 |

---

## 九、明确不做（本期范围外）

- 多班级合并导出、全量导出
- 导出 PDF/Word 版花名册
- 照片压缩/统一转 jpg
- 导出进"备份"链路（备份仍走原加密 JSON）

---

# 第二部分 · 课表导入增强与 AI 课表查询

## 十、背景（现状盘点，已核实代码）

课表导入链路**已完整存在**，不需要重做：

| 能力 | 现状 |
| --- | --- |
| 导入入口 | `Timetable.vue` 已接 `ImportDialog`（collection="timetable"） |
| 模板下载 | `DATA_SHEETS.timetable`（长表 9 列） |
| 字段识别 | `LESSON_ALIASES`：班级/学期/星期/节次/课程/任课教师/上课地点/周次/备注 |
| 时间归一 | `normalizeLesson`："周一"→1、"第3节"→3（`utils/schedule.js`） |
| 校验 | `validateLesson`：课程名 + 星期/节次可解析 |
| 使用链路 | 课程表视图 ✓、考勤联动 ✓（班级考勤课表/学生周课表按课请假）、学生档案 ✓（classSchedule） |

**两个缺口**：
1. **课表没有学分字段**：`LESSON_ALIASES` 无 credit（学分只在成绩 scores 里有）；
2. **AI 层查不了课表**：`utils/ai/answer.js` 无 timetable 构建器、`readTools.js` 无课表工具——"机械2301班今天下午什么课"AI 答不了。

## 十一、目标

- 课表导入支持**学分**识别、入库、视图显示
- **AI 能查课表**：课程/地点/时间/老师/学分，一问即答（打通"问一句话"闭环）

## 十二、改动清单

### A. 学分字段（导入 + 显示）

| 文件 | 动作 |
| --- | --- |
| `src/renderer/src/utils/dataSheets.js` | `LESSON_ALIASES` 加 `credit: ['学分','学分数','课程学分','credit']`；`LESSON_COLUMNS` 加可选列 `{ key:'credit', label:'学分', example:'3.5' }`；`normalizeLesson` 学分转数字（空→不设；数字字符串→Number；非数字→忽略并计入导入提示） |
| `src/renderer/src/views/Timetable.vue` | 课程信息显示学分（格子/详情/课程卡片） |
| `DATA_SHEETS.timetable` 模板 | 增加"学分"列 |

规则：学分**可空**（旧 9 列文件照常导入）；非数字学分不阻断导入，导入报告里提示该行。

### B. AI 课表查询（缺口 2，价值最大）

| 文件 | 动作 |
| --- | --- |
| `src/renderer/src/utils/ai/answer.js` | 新增 timetable 构建器 + `DOMAINS.timetable` 词表（课表/课程/今天有什么课/几点上课/在哪上课/任课老师/谁教/学分） |
| `src/renderer/src/utils/ai/readTools.js` | 新增课表读工具（供 Agent 复杂查询）：`timetable.day`（按班级+星期查当天课）、`timetable.course`（按课程查地点/老师/学分）、`timetable.credits`（班级学期总学分） |
| 规则路由 | 二级路由候选加入 timetable（如"今天有什么课""下午几点上课"） |

**AI 能回答的问题（验收样例）**：
- "机械2301班周三上午有什么课" → 课程 + 节次 + 地点 + 老师 + 学分
- "高等数学在哪个教室上" → 地点 + 老师
- "机械2301班这学期总共多少学分" → 数字来自工具求和
- "今天下午有什么课" → 按当前日期算星期 → 当天课表

## 十三、测试计划

| 用例 | 断言 |
| --- | --- |
| 导入带学分列 | 学分入库为数字（"3.5"→3.5），视图显示 |
| 学分可空 | 旧 9 列文件正常导入，学分=空 |
| 非数字学分 | 不阻断，该行提示，学分不入库 |
| AI 规则命中 | "周三上午有什么课"命中 timetable 构建器，返回当日课程清单 |
| AI 工具形状 | timetable.day/course/credits 返回 JSON 字段齐全（课程/节次/地点/老师/学分） |
| 总学分求和 | credits 工具求和 = 各课学分之和（工具计算，模型不编） |
| 回归 | 现有课表/考勤/档案功能不受影响（`npm run verify` 全绿） |

## 十四、验收标准

1. 下载的课表模板含"学分"列；导入带学分的 Excel → 学分入库并在课程表显示
2. AI 问课表相关 4 类问题全部答出，数字来自工具
3. `npm run verify` 全绿
4. 无课表数据时 AI 明确说"还没有导入课表"，不编造

## 十五、风险与对策

| 风险 | 对策 |
| --- | --- |
| 学分与成绩表学分混淆 | 课表 credit 只作展示与汇总，加权绩点仍走成绩表（改动不碰 alertRules 绩点逻辑） |
| AI 词表误命中（"课程"泛指） | 词表收紧（"有什么课/几点上课/在哪上/谁教/学分"组合词），测试反例覆盖 |
| 导入报告需扩展 | 非数字学分提示走现有导入提示通道，不新增机制 |
| 与用户进行中 import 改动冲突 | dataSheets.js 若与 ImportDialog 工作重叠，先 git diff 确认再改 |

---

# 第三部分 · 课表字段完善、档案联动与成绩学分回退

## 十六、背景（已核实代码）

用户验收课表功能后指出三处不完善。核实结论：

1. **地点/时间/老师字段已存在**（`LESSON_ALIASES`、模板 9 列、表单、课表视图格子显示 `teacher · location`），
   **学分是唯一真缺字段**（`LESSON_ALIASES`/`LESSON_COLUMNS`/表单/视图均无 credit）；
2. **学生档案课表不完整**：`MiniSchedule.vue` 格子只显示课程名，地点/老师仅在 `title` 悬浮提示里；
3. **成绩计算与课表零联动**：全项目加权口径集中在 `utils/scoreStats.js` 的 `computeScoreStats`，
   **成绩缺学分时按 1 计**（`utils/ai/schema.js` L270 明文）——课表学分补进来后，可让"成绩表没带学分"也能算准加权。

## 十七、目标

- 课表字段补全（学分）；学生档案课表显示地点/老师/学分
- 成绩计算学分回退课表：**成绩自带学分 > 课表学分 > 按 1 计**，一处改动、全项目生效

## 十八、改动清单

### A. 课表学分字段（第二部分 A 的细化）

| 文件 | 动作 |
| --- | --- |
| `dataSheets.js` | `LESSON_ALIASES` + `credit`（别名：学分/学分数/课程学分/credit）；`LESSON_COLUMNS` 加可选列；`normalizeLesson` 学分转数字（空→不设；数字→Number；非数字→忽略并计入导入提示） |
| `Timetable.vue` | 表单加"学分"输入；格子 `lesson__meta` 追加 `· {credit}学分`；编辑弹窗回显 |
| 模板 | `DATA_SHEETS.timetable` 增加"学分"列 |

学分**可空**：旧 9 列文件照常导入；非数字不阻断，导入报告提示该行。

### B. 学生档案课表增强

| 文件 | 动作 |
| --- | --- |
| `MiniSchedule.vue` | 格子内显示课程名 + 地点（窄格只显示课程名，tooltip 补全）；`lessonTitle` 改为"课程 · 地点 · 老师 · X学分 · 周次"；无学分课程不显示学分段 |

### C. 成绩学分回退课表（核心，一处改全联动）

| 文件 | 动作 |
| --- | --- |
| `utils/scoreStats.js` | `computeScoreStats` 内取学分逻辑改为：成绩自带 `credit`（数字且 >0）→ 否则按 `className + subject/course` 匹配 `store.timetable` 取该课程学分 → 再缺才按 1。函数签名传入 timetable 数据（默认空数组，向后兼容） |
| `utils/ai/schema.js` | 口径文案同步："缺学分时按 1 计" → "优先成绩自带，缺失时用课表学分，都没有按 1 计" |
| 调用方 | `scoreBoard.js` / `alertRules.js` / `answerBuilders.js` / `compareScore.js` / `riskRadar.js` 传入 timetable（只加参数，不改逻辑） |

> 收益：成绩表不带学分时，加权均分/绩点/学业预警/AI 成绩回答自动用课表学分算准，**一处改动全项目受益**。

### D. 档案成绩行展示联动（可选，范围可控再做）

学生档案成绩行（`StudentProfileDrawer`）：按课程名匹配课表，行内补显示"任课老师 / 上课地点"。
（C 为核心，D 若做，在 B 完成后顺手接。）

## 十九、测试计划

| 用例 | 断言 |
| --- | --- |
| 学分导入 | "3.5"→3.5 入库；空学分/非数字不阻断 |
| 课表视图 | 格子显示学分；无学分课程不显示 |
| MiniSchedule | 档案课表 tooltip 含地点/老师/学分；空态引导正确 |
| 学分回退-成绩有学分 | 加权仍用成绩 credit（不回退） |
| 学分回退-成绩缺学分+课表有 | 用课表学分算加权，结果=手算值 |
| 学分回退-都缺 | 按 1 计，与现状一致 |
| 回退不跨班 | 同名课程不同班不互相污染（按 className+course 精确匹配） |
| 回归 | `npm run verify` 全绿；`npm run ai:eval` 基线核对（若演示数据带学分则基线不变，若有变需重录基线并说明） |

## 二十、验收标准

1. 课表模板含学分列；导入带学分 Excel → 学分入库并在课程表/档案显示
2. 学生档案课表可见地点/老师/学分（不靠悬浮）
3. 成绩表不带学分时，加权均分/绩点/预警/AI 回答使用课表学分，数字与手算一致
4. `npm run verify` + `ai:eval` 通过（基线变化有说明）

## 二十一、风险与对策

| 风险 | 对策 |
| --- | --- |
| 口径变化影响演示数据基线 | 先跑 `ai:eval` 比对基线；若有变化，确认是"学分回退生效"再重录基线并记录 |
| 回退误匹配同名课程 | className + course 精确匹配；单测"不跨班"用例 |
| 老数据课表无学分 | 回退链最后仍是按 1，行为与现状一致，不恶化 |
| scoreStats 签名扩展破坏调用方 | 新参数默认值 `timetable=[]`，调用方逐个传入；`@ts-check` 保证 |

---

# 第四部分 · 批量导入覆盖扩展（综测/家庭困难/获奖/科创竞赛 + 导入中心）

## 二十二、背景（已核实代码）

现状：`DATA_SHEETS` 已有 7 个可导入集合（students/talks/attendance/discipline/scores/timetable/psych），
各视图已接 `ImportDialog`（模板下载 → 导入 → 预演 → 落库 → 撤销）。

**缺口**：
1. **综测（zongce）、家庭困难（finance）、获奖荣誉（honor）、科创竞赛（comp×3 子集合）无导入通道**，
   只能手动一条条录；其中综测每学期全班打分、困难认定是批量申报，最痛；
2. **zongce 没有独立视图**（记录在 `StudentProfileDrawer` 档案抽屉里管理），导入入口无处可挂；
3. **导入入口分散**在各模块页，首次建档要逐个找。

**目标**：补齐 6 个集合的导入模板（zongce/finance/honor/comp/comp_awards/comp_works），
新增**导入中心**页面统一收口（同时解决 zongce 入口问题）。

## 二十三、字段清单（与编辑表单对齐，已核实）

### A. zongce 综测成绩（入口：导入中心）
| 列 | 字段 | 说明 |
| --- | --- | --- |
| 学号/姓名 | studentNo/studentName | 认人（idKeys/nameKeys） |
| 学期 | term | 文本，如 2025-2026学年第一学期 |
| 总分 | total | 数字，上限 100 |
| 等级 | grade | 优秀/良好/合格/不合格 |
| 排名 | rank | 数字，可空 |
| 思想品德/学业水平/体育健康/美育素养/劳动实践/创新实践 | moral/academic/physical/aesthetic/labor/innovation | 六维，上限 20/35/15/10/10/10 |
| 备注 | notes | 可空 |

> 维度别名直接认中文列名（"思想品德"→moral）；normalize 新建 `normalizeZongce`（参照 scores 归一：id/createdAt/数字清洗）。

### B. finance 家庭困难（入口：Finance.vue）
| 列 | 字段 |
| --- | --- |
| 学号/姓名 | studentNo/studentName |
| 类型 | type（奖/助/贷等，认现有 FINANCE_TYPES 文案） |
| 等级/类别 | level |
| 认定依据 | basis |
| 金额 | amount（数字，可空） |
| 日期 | date（YYYY-MM-DD，缺省按 term 推断） |
| 学期 | term（可空，留空按日期推断——复用 term.js 口径） |
| 原因 | reason |
| 状态 | status（可空） |
| 备注 | notes |

### C. honor 获奖荣誉（入口：Honor.vue）
| 列 | 字段 |
| --- | --- |
| 学号/姓名 | studentNo/studentName |
| 荣誉类型 | type（国家奖学金/单项奖学金/荣誉称号等） |
| 单项类别 | subtype（仅单项奖学金时有效，可空） |
| 级别 | level |
| 荣誉名称 | title |
| 获奖日期 | date |
| 学期 | term（可空，留空按日期推断） |
| 颁发单位 | issuer |
| 备注 | notes |

### D. comp 科创竞赛（入口：Comp.vue，按激活 tab 选 collection）
- **comp 赛事**（不挂学生）：赛事名称 name、竞赛类别 compClass、级别 level、主办方 organizer、日期 date、状态 status、官网链接 url、备注 notes
- **comp_awards 获奖**：学号/姓名、作者次序 authorOrder、赛事 compName、获奖级别 awardLevel、获奖等级 awardGrade、获奖日期 date、学期 term、备注 notes
- **comp_works 成果**：学号/姓名、成果类型 type、成果名称 title、级别 level、成果日期 date、学期 term、备注 notes

> Comp.vue 有三个 tab（赛事/获奖/成果），导入按钮按当前 tab 绑定对应 collection；或一个按钮弹窗内选类型（实现时定，倾向 tab 联动）。

## 二十四、改动清单

| 文件 | 动作 |
| --- | --- |
| `utils/dataSheets.js` | 新增 6 个 `DATA_SHEETS` 条目（zongce/finance/honor/comp/comp_awards/comp_works）：aliases（中文列名同义词表）、key（认人：studentNo 主键、studentName 备选；comp 赛事无学生）、template（模板列+example）、normalize（zongce 新建 `normalizeZongce`；其余复用/参照现有记录归一）、fields:null |
| `utils/importRows.js` 或 importer 链路 | 确认 6 个新集合走现有"mapTable→normalize→mergeRows→落库"管道（若 comp 赛事无学生列，走无 key 的"逐行新增"路径——参照现有集合处理） |
| `views/Finance.vue` | 工具栏加「导入」按钮 + 模板下载（复用 `downloadSheetTemplate(DATA_SHEETS.finance)`）+ `<ImportDialog collection="finance">` |
| `views/Honor.vue` | 同上（collection="honor"） |
| `views/Comp.vue` | 工具栏加导入按钮（collection 随 tab：comp/comp_awards/comp_works）+ 模板下载 |
| `views/ImportCenter.vue`（**新增**） | 导入中心页：11 个集合卡片列表（图标+名称+说明+模板下载+导入按钮，点击弹 ImportDialog）；zongce 入口落在**这里** |
| `domains/` 注册 | 新增 /import-center 路由（注册到设置或首页分组） |
| 导航/首页 | 导入中心入口（首页快捷入口或侧边栏"数据"分组） |

> 不复用 ImportDialog 的公司级改动：组件本身通用（collection 参数驱动），4 个视图 + 导入中心只是换 collection 调用。

## 二十五、测试计划

| 用例 | 断言 |
| --- | --- |
| zongce 导入 | 认人正确；六维分数入库数字；总分超 100 提示；等级非法值提示 |
| finance 导入 | 金额数字清洗；日期/学期推断口径与手输一致；类型不认识 → 报告提示 |
| honor 导入 | 荣誉类型/级别枚举校验；日期格式校验 |
| comp 三集合 | 赛事（无学生）逐行新增；获奖/成果按学号认人；tab 与 collection 对应 |
| 认人失败 | 学号不存在 → 报告列出失败行，不落库 |
| 空行/重复 | 参照现有集合去重口径（mergeRows） |
| 导入中心 | 11 个集合都能打开模板下载 + 导入弹窗；zongce 导入成功后档案抽屉可见 |
| 回归 | `npm run verify` 全绿（新增文件进 lint/typecheck/test） |

## 二十六、验收标准

1. 综测/家庭困难/获奖/竞赛（含获奖、成果）均可下载模板并批量导入，预演/撤销/导入报告与现有 7 类一致
2. zongce 导入后，学生档案抽屉综测区显示（含六维分数）
3. Comp.vue 按 tab 导入正确集合；赛事库可批量建
4. 导入中心列出全部 11 个集合，模板下载 + 导入可用
5. `npm run verify` 全绿

## 二十七、风险与对策

| 风险 | 对策 |
| --- | --- |
| 6 个集合枚举/归一口径不一致 | 全部从 `recordEditorFields.js` / `constants/status.js` 取唯一口径，不另抄一份 |
| comp 无学生 key 的导入路径 | 先确认现有管道对"无 key 集合"的支持（如 comp 赛事当前如何落库），没有则按"批量新增"最小实现，单测覆盖 |
| 导入中心与现有视图按钮重复 | 导入中心做"汇总入口"，各视图按钮保留（就近导入），两者同一套 ImportDialog |
| 与用户进行中 import 改动冲突 | 开工前 git status + diff 确认；dataSheets/importRows 若有在途改动先合入再动 |

---

## 实施顺序（四部分合并）

**第一批（档案包导出）**：classArchive.js + 单测 → Students.vue 接入 → verify → 提交
**第二批（课表学分 + 档案显示）**：dataSheets/Timetable.vue/MiniSchedule → 模板 → 单测 → verify
**第三批（成绩学分回退）**：scoreStats.js + schema 文案 + 调用方传参 → 单测 → ai:eval 基线核对 → verify
**第四批（导入扩展 + 导入中心）**：
  - 4a：dataSheets 新增 6 条目 + normalizeZongce + 管道确认（纯数据层，先测）
  - 4b：Finance/Honor/Comp 三视图接入
  - 4c：ImportCenter 页面 + 路由 + 入口；zongce 落到导入中心
  - 4d：verify 全绿 + 手工验收 → 提交

