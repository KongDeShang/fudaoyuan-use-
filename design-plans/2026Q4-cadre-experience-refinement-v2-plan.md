# 班干部工作平台单班体验与业务页面深化计划

> 状态：**已完成（版本发布另行执行）**
>
> 计划版本：v2.1（细化执行版）
>
> 编写日期：2026-11-01
>
> 基线：`5.3.1`，提交 `e5ef89762aad99dd237ae6b8b952690348a991d0`
>
> 关联约束：`AGENTS.md`、`DESIGN.md`、`docs/architecture/dual-product-boundaries.md`
>
> 输入：用户提供的 9 张运行时截图及本轮逐条意见

## 1. 执行摘要

本轮不是单纯“删掉几处班级字样”，而是把班委端从“共享页面上的单班隐藏版”进一步收口成真正按单班工作区组织的产品体验。

共拆为 24 个可独立验证的任务，按 6 个阶段推进：

1. **A 单班边界与身份**：先修数据范围，再删无效班级信息。
2. **B 学生档案与列表密度**：学生独立页面、紧凑表格、筛选降噪。
3. **C 评议与荣誉**：统一横向时间线、去掉重复区、支持自定义荣誉类型。
4. **D 心理摸排**：只统计本班，时间节点改为连续时间线。
5. **E 授权入口**：恢复班委端激活码入口。
6. **F 全量验收**：双端测试、视觉、构建和发布前门禁。

最终目标：

- 班委端首次进入任何页面都只处理绑定班数据。
- 不再出现无意义的“班级数 1、按班级、全部班级、班级列”。
- 学生档案以独立页面承载，而不是右侧抽屉。
- 列表默认紧凑，筛选能力保留但视觉降噪。
- 评优与评议只有一套清晰的横向时间线入口。
- 荣誉可添加自定义类型，活动获奖无需关联评议。
- 心理摸排只显示本班数据，周期节点用连续横向时间轴表达。
- 班委端设置可查看当前授权并输入当前产品激活码。
- 辅导员端既有行为和发布隔离不被破坏。

## 2. 设计语言与系统所有权

### 2.1 审计表面

- 班委端 `/students` 与新增 `/students/:id`
- 班委端 `/discipline`
- 班委端 `/finance`
- 班委端 `/honor`
- 班委端 `/reviews`
- 班委端 `/psych`
- 班委端 `/settings`
- 共享侧栏、表格、学生身份卡、评议时间线和设置关于页

### 2.2 设计来源

- `DESIGN.md`
- `src/renderer/src/styles/tokens.css`
- 现有 `RecordTable`、`ClassGrid`、`StudentIdentityCard`
- 现有 `ReviewTimelineStrip`、`ReviewRoundsDrawer`
- 现有 `SettingsAboutPane`、`settingsCatalog`

### 2.3 文档化决策

- 冷蓝灰画布、深海蓝品牌色、暖白卡片表面。
- 列表使用统一表格与状态徽标，不另造页级样式体系。
- 卡片只复用现有 token；不在页面写新的颜色、圆角、阴影或字体。
- 班委端与辅导员端共享业务核心，产品差异通过 capability 和单班上下文表达。

### 2.4 主要所有者

| 能力 | 单一所有者 |
|---|---|
| 单班能力与班范围 | `utils/workspaceContext.js` |
| 学生档案正文 | `components/student/StudentProfileDrawer.vue` |
| 通用记录表密度 | `components/table/RecordTable.vue` |
| 横向时间线外壳 | `components/common/HorizontalTimelineRail.vue`（新增） |
| 评议时间线语义 | `components/review/ReviewTimelineStrip.vue` |
| 荣誉类型字典 | `utils/honorTypes.js`（新增） |
| 授权状态与激活表单 | `components/settings/SettingsAboutPane.vue` |
| 产品能力 | `features/productContext.js` |

### 2.5 明确例外

- 辅导员端继续保留多班筛选、班级分级、班级列、档案抽屉和跨班心理统计。
- 班委端保留搜索、筛选、排序、批量操作和列设置；删的是单班场景下无区分力的信息，不是功能。

## 3. 已证实的问题与对应决策

| 问题 | 证据 | 决策 |
|---|---|---|
| 学生页首次进入未强制当前班 | `Students.vue` 只监听后续 `workspaceClass` 变化，隐藏班级导航后 `filterClass` 初始为空 | 先修数据范围，再做视觉简化 |
| 旧视图状态可能继续按班级渲染 | `useViewState` 会恢复持久化 `viewMode` | 班委端增加有效视图归一化，不信任旧值 |
| 学生档案抽屉不适合高频深度浏览 | 当前抽屉宽 72%，承载画像、概览、成绩和全部记录 | 班委端改全页，辅导员端保留抽屉 |
| 单班表格仍显示班级列与密度切换 | `RecordTable` 默认标准密度；学生、处分、重点学生存在班级列 | 班委端锁紧凑、去班级列 |
| 评优与评议容易重复显示 | 顶部小时间线、分组区和批次抽屉存在多入口 | 评议只留一套时间线入口 |
| 荣誉类型是固定常量 | `HONOR_TYPES` 与导入校验只接受固定类型 | 增加自定义类型字典，评议关联继续选填 |
| 心理摸排包含跨班条形图 | `panelBars` 直接遍历全部学生并按班聚合 | 班委端只显示本班 KPI |
| 心理周期当前只是按钮组 | `psych-flat__periods` 没有连续轨道 | 使用横向时间线 |
| 班委授权卡被显式隐藏 | `Settings.vue` 过滤 `sec-license`，`SettingsAboutPane` 整卡 `v-if="!isCadre"` | 恢复授权入口，保留产品码隔离 |

## 4. 架构决策

### 4.1 只扩大 capability，不散写产品判断

在 `useWorkspaceCapabilities()` 中集中增加产品能力：

```js
{
  singleClass: true,
  showClassColumns: false,
  showClassGrouping: false,
  profilePresentation: 'page',
  defaultTableDensity: 'compact',
  showTableDensitySwitch: false,
  identityFallback: '示例同学'
}
```

辅导员端对应值保持：

```js
{
  singleClass: false,
  showClassColumns: true,
  showClassGrouping: true,
  profilePresentation: 'drawer',
  defaultTableDensity: 'standard',
  showTableDensitySwitch: true,
  identityFallback: '未设置姓名'
}
```

业务页只消费能力，不写 `isCadre` 或 edition 字符串判断。

### 4.2 班级边界是工作区，不是筛选器

班委端当前班必须作为数据查询前置条件：

- 学生列表、搜索、分页、导出使用同一当前班集合。
- 记录页的“当前班”过滤不依赖用户手动选择。
- 心理 KPI、分组、时间线使用同一当前班集合。
- 导入名单和生成演示数据写入当前绑定班。
- 旧库外班记录不自动重写，但不得混入当前班统计。

### 4.3 学生档案使用双外壳、单正文

`StudentProfileDrawer.vue` 增加 `presentation: 'drawer' | 'page'`：

- `drawer`：辅导员端现有行为。
- `page`：班委端独立页面。
- 正文、页签、附件、编辑、删除、导出和计算保持一份。
- 页面模式更新 URL，支持刷新、深链、前进后退和上一人/下一人。

### 4.4 时间线使用共享外壳

新增 `HorizontalTimelineRail.vue`，只负责：

- 横向轨道和节点连接。
- 横向滚动。
- 当前节点定位。
- 键盘可操作。
- 深浅色与 reduced-motion。

评议、资助与心理各自保留业务字段，不把评议语义塞进通用组件。

### 4.5 自定义荣誉类型不升级业务 schema

- `honor.type` 仍是分类。
- `honor.title` 仍是具体奖项名。
- 新增 `settings.honorCustomTypes: string[]`，缺失时视为空数组。
- 历史记录不迁移。
- 评议关联 `roundId` 保持选填。
- 导入不认识的新类型时不静默写入，提示先添加类型。

## 5. 通用执行规则

每个任务都必须满足：

- 一次提交只完成一个任务或一个明确子步骤。
- 先加测试，再改行为；纯搬移和视觉修改分开提交。
- 涉及共享组件时，同时验证辅导员端。
- 所有写入继续经过 mutation 或现有 settings 写入口。
- 不新增业务集合，不在页面直接修改业务数组。
- 类名、token 和组件复用优先于新增局部样式。
- 每个阶段结束运行该阶段检查点，不把失败累积到最后。

## 6. 任务依赖图

```text
C-01 能力契约
  ├─ C-02 学生硬范围
  │   └─ C-03 导入与旧数据边界
  ├─ C-04 侧栏身份
  ├─ C-05 视图状态归一化
  │   ├─ C-06 处分页
  │   ├─ C-07 资助/荣誉/组织页
  │   └─ C-08 评议班级文案
  └─ C-09 紧凑表格
      ├─ C-10 学生列表简化
      └─ C-11 学生卡去班级信息

C-12 档案双外壳
  ├─ C-13A 独立路由与页面
  └─ C-13B 导航、面包屑与命令面板（依赖 C-13A）

C-14 时间线外壳
  ├─ C-15 评议去重
  └─ C-20 心理时间线

C-16 自定义荣誉数据层
  ├─ C-17 荣誉表单与类型管理
  └─ C-18 导入、历史与档案编辑兼容

C-19 心理单班统计
  └─ C-20 心理时间线

C-21 授权入口（可与 C-02 之后任何 UI 任务并行）

C-22 测试补强 → C-23 全量验收与发布准备
```

## 7. 精细任务卡

### 阶段 A：单班边界、身份与旧状态

#### C-01：建立班委端展示能力契约

- 优先级：P0
- 规模：S
- 依赖：无
- 主要文件：
  - `src/renderer/src/utils/workspaceContext.js`
  - `tests/workspaceContext.test.js`
  - `tests/static/cadreSingleClassStatic.test.js`

实施：

- 增加 `showClassColumns`、`showClassGrouping`、`profilePresentation`、`defaultTableDensity`、`showTableDensitySwitch`、`identityFallback`。
- 所有值仍由 edition 在唯一入口计算，业务页只消费能力。
- 增加双端能力矩阵测试。

验收：

- 班委端能力返回单班配置。
- 辅导员端能力保持多班配置。
- 业务视图无需新增 edition 判断。

验证：

```text
npx vitest run tests/workspaceContext.test.js tests/static/cadreSingleClassStatic.test.js
```

回滚：

- 移除新增 capability 字段即可；没有数据变更。

#### C-02：修正学生页首次进入的单班硬范围

- 优先级：P0
- 规模：M
- 依赖：C-01
- 主要文件：
  - `src/renderer/src/views/Students.vue`
  - `src/renderer/src/utils/workspaceContext.js`
  - `tests/studentFilter.test.js`
  - `tests/e2e/cadre-shell.e2e.ts`

实施：

- 班委端初始化时立即使用绑定班，而不是等用户点班级卡片。
- `filteredStudents`、KPI、分页、搜索和导出统一读取当前班集合。
- 班级筛选在班委端由工作区锁定；辅导员端保持现有联动。
- 空班级工作区仍进入建班门控，不显示全库数据。

验收：

- 绑定“24安全2班”后首次进入学生页只显示该班学生。
- 其他班学生不出现在搜索、总数、分页和导出中。
- 辅导员端多班导航不回归。

验证：

```text
npx vitest run tests/studentFilter.test.js tests/workspaceContext.test.js
npx playwright test tests/e2e/cadre-shell.e2e.ts
```

回滚：

- 恢复旧的学生页筛选初始化；不改动现有数据。

#### C-03：锁定名单导入并补齐旧数据边界提示

- 优先级：P0
- 规模：M
- 依赖：C-02
- 主要文件：
  - `src/renderer/src/utils/dataSheets.js`
  - `src/renderer/src/components/import/ImportDialog.vue`
  - `src/renderer/src/utils/importRows.js`
  - `src/renderer/src/utils/dataQuality.js`
  - 对应单测

实施：

- 班委端学生名单导入的班级字段锁定为当前绑定班。
- 表格里的班级为空时自动归入当前班；不同班级时在预览中提示冲突。
- 演示数据继续使用现有 `classCount: 1 + classNames: [当前班]` 路径，并增加回归测试。
- 数据体检增加“工作区外学生”计数；只提示，不自动修改历史数据。

验收：

- 新导入学生全部属于绑定班。
- 冲突行在写入前可见，不静默混入。
- 既有外班记录被班委端隔离，并可在数据体检定位。

验证：

```text
npx vitest run tests/importRows.test.js tests/dataQuality.test.js tests/demo.test.js
```

回滚：

- 移除导入锁定和体检提示；业务数据保持原样。

#### C-04：重做班委端侧栏身份摘要

- 优先级：P1
- 规模：S
- 依赖：C-01
- 主要文件：
  - `src/renderer/src/components/layout/AppSidebar.vue`
  - `src/renderer/src/apps/cadre/cadreWorkspace.js`
  - 对应组件/视觉测试

实施：

- 班委端读取 `cadreWorkspace.profile` 作为姓名、班级、职务来源。
- 第一行：姓名，空值显示“示例同学”。
- 第二行：`学校 · 学院`，缺失时不显示占位句。
- 第三行：`当前班名 · 职务`，不再出现“管理”或班级数量。
- 辅导员端继续使用现有年级/班级数摘要。

验收：

- 截图中的“管理：当前班：1”消失。
- 班委端空身份不再显示“未设置姓名”。
- 长班名、长职务在 1024 宽度和折叠侧栏下不溢出。

验证：

- 组件测试 + `npm run visual:check` 相关设置/首页快照。

回滚：

- 恢复旧摘要 computed；无迁移。

#### C-05：归一化班委端持久化视图状态

- 优先级：P0
- 规模：S
- 依赖：C-01
- 主要文件：
  - `src/renderer/src/utils/workspaceContext.js`
  - `src/renderer/src/utils/useViewState.js`
  - `tests/workspaceContext.test.js`
  - `tests/static/cadreSingleClassStatic.test.js`

实施：

- 提供单班有效视图映射函数，例如 `class` 自动映射到该域合法视图。
- 页面在读取持久化状态后立即归一化，而不是只在模板隐藏按钮。
- 辅导员端不归一化。

验收：

- 升级前保存过 `viewMode=class` 的班委数据不会在启动后回到班级分组。
- 保存值可被一次修复为合法值，后续启动稳定。

验证：

```text
npx vitest run tests/workspaceContext.test.js tests/static/cadreSingleClassStatic.test.js
```

回滚：

- 停止归一化；旧状态仍可读，但会恢复旧显示。

#### C-06：处分页班委端直接进入紧凑记录表

- 优先级：P1
- 规模：S
- 依赖：C-05
- 主要文件：
  - `src/renderer/src/views/Discipline.vue`
  - 相关组件/E2E 测试

实施：

- 班委端不渲染“按班级/全部记录”切换。
- 直接显示当前班处分记录表。
- 删除班级列。
- 保留新增、导入、模板、批量修改和删除。
- 辅导员端仍可进入班级卡片视图。

验收：

- 班委端打开处分页即看到表格。
- 页面无“按班级”“全部记录”双态入口。
- 空态直接提示新增第一条处分。

验证：

- `Discipline` 组件测试 + 班委 E2E。

回滚：

- 恢复原双态视图；数据无变化。

#### C-07：家庭困难、评优榜样和班团组织去掉班级层级

- 优先级：P1
- 规模：M
- 依赖：C-05
- 主要文件：
  - `src/renderer/src/views/Finance.vue`
  - `src/renderer/src/views/Honor.vue`
  - `src/renderer/src/views/Org.vue`
  - 相关组件测试

实施：

- 班委端默认直接显示当前班的业务分类或记录，不出现班级卡片层。
- 班级相关标题、返回文案和 ActiveFilterTag 不渲染。
- 家庭困难、重点学生、处分均使用紧凑平铺列表。
- 辅导员端多班视图保持。

验收：

- 班委端无班级级钻取。
- 辅导员端原有多班分组和钻取正常。

验证：

- 三页组件测试 + 班委/辅导员 E2E。

回滚：

- 恢复单页能力分支。

#### C-08：清理评议中的班级上下文文案

- 优先级：P1
- 规模：S
- 依赖：C-05
- 主要文件：
  - `src/renderer/src/components/review/ReviewTimelineStrip.vue`
  - `src/renderer/src/components/review/ReviewRoundsDrawer.vue`
  - 评议相关测试

实施：

- 班委端评议节点不显示 `round.className || '全部班级'`。
- 抽屉上下文只显示当前班名或直接省略。
- 辅导员端保留班级上下文。

验收：

- 班委端评议相关页面无“全部班级”。
- 班级筛选和分组文案无残留。

验证：

- `tests/components/reviewsView.test.js`、`reviewRoundsDrawer.test.js`。

回滚：

- 恢复班级上下文展示。

#### 阶段 A 检查点

- [x] 首次进入学生页只显示当前班。
- [x] 班委端所有页面不出现班级层级入口。
- [x] 旧 `viewMode` 不再导致班级视图复活。
- [x] 侧栏无“管理：当前班：1”。
- [x] 辅导员端多班行为通过回归。

### 阶段 B：学生档案页面与列表密度

#### C-09：RecordTable 班委端紧凑锁定

- 优先级：P0
- 规模：S
- 依赖：C-01
- 主要文件：
  - `src/renderer/src/components/table/RecordTable.vue`
  - `tests/components/recordTable.test.js`（新增）
  - `tests/static/recordTableView.test.js`

实施：

- 读取 `defaultTableDensity` 和 `showTableDensitySwitch`。
- 班委端固定 `small` 表格尺寸，不渲染“标准/紧凑”按钮。
- 辅导员端保持持久化密度切换。
- 列设置、排序、分页、批量选择不改变。

验收：

- 班委端首屏行数明显增加。
- 辅导员端密度切换仍可用。
- 深浅色和 125%/150% 下文字不重叠。

验证：

```text
npx vitest run tests/components/recordTable.test.js tests/static/recordTableView.test.js
```

回滚：

- 恢复组件默认标准密度和切换按钮。

#### C-10：简化学生档案列表

- 优先级：P1
- 规模：M
- 依赖：C-02、C-09
- 主要文件：
  - `src/renderer/src/views/Students.vue`
  - `src/renderer/src/components/common/FilterBar.vue`
  - 相关组件/视觉测试

实施：

- 搜索提示改为“搜索姓名/学号”。
- 班委端删除当前班重复大标题、班级数、第二行人数摘要。
- 无筛选条件时 FilterBar 整行不渲染。
- “筛选”改为图标按钮，保留 badge、tooltip、`aria-label` 和键盘焦点。
- 表格删除班级列。
- KPI 保留四张，筛选后统计与列表同源。

验收：

- 班委端第一屏不再出现“班级”“筛选”等大段文字。
- 筛选可用、可清空、可显示条件数量。
- 1024 宽度无横向滚动。

验证：

- 学生页组件测试 + 视觉快照。

回滚：

- 恢复文字按钮和摘要区。

#### C-11：学生身份卡在班委端隐藏班级重复信息

- 优先级：P1
- 规模：S
- 依赖：C-01
- 主要文件：
  - `src/renderer/src/components/student/StudentIdentityCard.vue`
  - 相关组件测试

实施：

- 读取 `showClassColumns` 或独立能力 `showIdentityClass`。
- 班委端 meta 顺序改为 `学号 · 性别`，不显示班名。
- 辅导员端保持 `班级 · 学号 · 性别`。
- aria-label 同步使用实际可见信息。

验收：

- 心理、请假等使用学生卡的位置不再出现当前班重复文本。
- 辅导员端信息不缺失。

验证：

- 学生卡和消费页组件测试。

回滚：

- 恢复 meta 默认拼接。

#### C-12：学生档案组件支持 page 外壳

- 优先级：P0
- 规模：M
- 依赖：C-01
- 主要文件：
  - `src/renderer/src/components/student/StudentProfileDrawer.vue`
  - `tests/components/studentProfileDrawer.test.js`
  - `tests/components/allViewsMount.test.js`

实施：

- 增加 `presentation` prop，复用 `ReviewRoundsDrawer` 的 `component :is` 模式。
- `drawer` 模式保留拖拽、外部点击关闭和关闭按钮。
- `page` 模式不注册外部点击关闭、不启用拖拽、不显示“关闭抽屉”。
- 页面模式使用现有档案正文和 token，不新增一套档案内容。
- 页面模式保留返回、上一人、下一人、编辑、导出和删除。

验收：

- 正文功能两种外壳完全一致。
- 页面模式不出现抽屉遮罩和抽屉动画。
- 删除、编辑、附件和导出仍走原有 mutation。

验证：

```text
npx vitest run tests/components/studentProfileDrawer.test.js tests/components/allViewsMount.test.js
```

回滚：

- 删除 page 分支，保留原抽屉。

#### C-13A：增加学生独立路由与页面

- 优先级：P0
- 规模：M
- 依赖：C-12
- 主要文件：
  - `src/renderer/src/views/StudentProfilePage.vue`（新增）
  - `src/renderer/src/domains/students/domain.js`
  - `src/renderer/src/views/Students.vue`
  - `src/renderer/src/App.vue`

实施：

- 新增 `/students/:id`。
- 路由带 `meta.activeMenu='/students'` 和学生姓名标题来源。
- 班委端学生列表行点击进入页面。
- 页面上一人/下一人更新路由参数，不重载页面。
- 返回学生页时保留原搜索、筛选和分页状态。

验收：

- 点击、刷新、直接粘贴 URL、浏览器后退均正常。
- 无效学生 ID 显示明确空态和返回入口。

验证：

- 路由/组件测试 + `tests/e2e/student-profile-page.e2e.ts`（新增）。

回滚：

- 删除路由并恢复班委端开抽屉。

#### C-13B：统一学生档案导航、面包屑与命令面板入口

- 优先级：P1
- 规模：S
- 依赖：C-13A
- 主要文件：
  - `src/renderer/src/components/layout/AppSidebar.vue`
  - `src/renderer/src/components/layout/AppHeader.vue`
  - `src/renderer/src/components/CommandPalette.vue`
  - 路由/导航测试

实施：

- 侧栏高亮读取 `route.meta.activeMenu`，不再只比较精确 `route.path`。
- 面包屑在 `/students/:id` 显示“学生档案 / 学生姓名”。
- 班委端命令面板学生结果跳转独立页面；辅导员端保持打开抽屉。

验收：

- 独立页面下侧栏学生档案保持高亮。
- 面包屑和返回路径准确。
- 命令面板在学生档案页的落点与列表一致。

验证：

- 导航组件测试 + `tests/e2e/student-profile-page.e2e.ts`。

回滚：

- 恢复精确路径匹配和抽屉入口；独立页面仍可直接访问。

#### 阶段 B 检查点

- [x] 班委端点击学生进入独立页面。
- [x] 刷新和前进后退可用。
- [x] 学生表格无班级列并默认紧凑。
- [x] 筛选图标可访问，功能未减少。
- [x] 辅导员端抽屉、班级列和密度切换正常。

### 阶段 C：评议时间线与自定义荣誉

#### C-14：新增 HorizontalTimelineRail

- 优先级：P1
- 规模：S
- 依赖：无
- 主要文件：
  - `src/renderer/src/components/common/HorizontalTimelineRail.vue`（新增）
  - `tests/components/horizontalTimelineRail.test.js`（新增）

实施：

- 节点使用按钮语义，轨道只做视觉连接。
- 支持 `modelValue`、`items`、slot 内容、自动滚动到选中节点。
- left/right 方向键可移动选中节点，Enter/Space 激活。
- 支持 reduced-motion。
- 空数组时不渲染。

验收：

- 深色、浅色、键盘和 1024 宽度可用。
- 只负责视觉和焦点，不包含评议或心理业务字段。

验证：

```text
npx vitest run tests/components/horizontalTimelineRail.test.js
```

回滚：

- 删除新组件；没有业务数据变化。

#### C-15：评议与资助使用统一时间线并删除重复区域

- 优先级：P1
- 规模：M
- 依赖：C-08、C-14
- 主要文件：
  - `src/renderer/src/components/review/ReviewTimelineStrip.vue`
  - `src/renderer/src/views/Reviews.vue`
  - `src/renderer/src/views/Honor.vue`
  - `src/renderer/src/views/Finance.vue`
  - `tests/components/reviewsView.test.js`

实施：

- ReviewTimelineStrip 改用横向轨道。
- 班委端评议页删除只剩一个值的视图切换。
- 删除评优页下方重复评议区以及“全部班级”重复列表。
- “新建评议批次”只保留一个。
- 点击节点更新筛选；再次点击当前节点回到全部。

验收：

- 同一评议批次在班委端只出现一次。
- 评议页、评优页、资助页入口和筛选行为一致。
- 辅导员端班级信息仍可见。

验证：

- 评议、评优、资助组件测试 + 双端 E2E。

回滚：

- 恢复旧按钮组和重复批次区。

#### C-16：建立自定义荣誉类型数据层

- 优先级：P1
- 规模：M
- 依赖：无
- 主要文件：
  - `src/renderer/src/utils/honorTypes.js`（新增）
  - `src/renderer/src/utils/constants/school.js`
  - `tests/honorTypes.test.js`（新增）
  - 备份/默认 settings 测试

实施：

- `honorTypes.js` 提供：
  - `BUILTIN_HONOR_TYPES`
  - `customHonorTypes(settings)`
  - `honorTypeOptions(settings)`
  - `addHonorType(settings, label)`
  - `removeHonorType(settings, label)`
  - `isKnownHonorType(settings, type)`
- `settings.honorCustomTypes` 使用字符串数组。
- trim、去重、大小写/全半角按普通中文输入处理，不接受空字符串。
- 仍被历史荣誉引用的类型不可删除。

验收：

- 旧 settings 无字段时返回内置类型。
- 新增、重复、空值和删除被引用类型均有测试。
- 不新增数据库集合，不做 schema 升级。

验证：

```text
npx vitest run tests/honorTypes.test.js tests/backup.test.js
```

回滚：

- 忽略并保留 `honorCustomTypes`；历史记录不受影响。

#### C-17：评优页增加类型管理和自定义类型选择

- 优先级：P1
- 规模：M
- 依赖：C-16
- 主要文件：
  - `src/renderer/src/views/Honor.vue`
  - `src/renderer/src/utils/recordEditorFields.js`
  - 荣誉表单组件测试

实施：

- 工具栏新增“管理类型”入口。
- 类型管理支持新增和删除未被引用类型。
- 新增/编辑荣誉时，类型下拉使用 `honorTypeOptions(store.settings)`。
- “荣誉名称”继续自由输入，活动奖励无需预设固定奖项。
- “所属评议”描述为“选填，不关联评议也可保存”。
- `typeKey` 对自定义类型直接使用类型名。

验收：

- 用户新增“活动获奖”后立即可在表单选择。
- 不关联评议的荣誉可保存并在列表显示。
- 删除仍被引用类型被阻止并说明原因。

验证：

- Honor 组件、类型管理和表单测试 + 视觉快照。

回滚：

- 隐藏管理入口；已有自定义类型记录仍正常显示。

#### C-18：自定义类型兼容档案编辑、导入和导出

- 优先级：P1
- 规模：M
- 依赖：C-16、C-17
- 主要文件：
  - `src/renderer/src/components/student/StudentProfileDrawer.vue`
  - `src/renderer/src/utils/recordEditorFields.js`
  - `src/renderer/src/utils/dataSheets.js`
  - `src/renderer/src/utils/importRows.js`
  - 导入/档案测试

实施：

- `getRecordEditor('honor', { settings })` 返回包含自定义类型的字段。
- 导入预览使用当前 settings 验证荣誉类型。
- 模板说明内置类型和当前自定义类型；Excel 无法动态枚举时可写“请与已添加类型一致”。
- 未登记类型在预览报错，不静默写入。
- 导出继续使用 `honor.type` 原值，旧未知类型保留。

验收：

- 从学生档案新增自定义类型荣誉正常。
- 导入已登记自定义类型成功。
- 导入未登记类型被拦截并可定位行号。
- 导出再导入不丢类型。

验证：

- `studentProfileDrawer`、`importDialog`、`importRows` 测试。

回滚：

- 档案编辑退回内置类型；历史自定义类型记录仍可查看。

#### 阶段 C 检查点

- [x] 评议在班委端只有一个入口和一套时间线。
- [x] 无“全部班级”重复区域。
- [x] 自定义荣誉类型可新增、可选择、可导入。
- [x] 活动获奖可不关联评议。
- [x] 历史荣誉和旧备份正常。

### 阶段 D：心理摸排单班化

#### C-19：班委端心理统计只使用当前班

- 优先级：P0
- 规模：S
- 依赖：C-01、C-02
- 主要文件：
  - `src/renderer/src/views/Psych.vue`
  - `tests/components/psychL1Kpi.test.js`
  - `tests/psych.test.js`

实施：

- 班委端 DataPanel 只保留三个本班 KPI。
- `panelBars` 在班委端返回空数组，不生成跨班覆盖率。
- 待摸排名单、已摸排人数、风险栏使用同一当前班记录集合。
- 页面不显示班级筛选和班级名。

验收：

- 班委端心理页没有任何其他班名。
- KPI 与下方名单人数一致。
- 辅导员端多班条形图不回归。

验证：

```text
npx vitest run tests/components/psychL1Kpi.test.js tests/psych.test.js
```

回滚：

- 恢复 `panelBars` 全量数据源。

#### C-20：心理周期节点改用横向时间线

- 优先级：P1
- 规模：M
- 依赖：C-14、C-19
- 主要文件：
  - `src/renderer/src/views/Psych.vue`
  - `src/renderer/src/components/common/HorizontalTimelineRail.vue`
  - `tests/components/psychRiskBoard.test.js`
  - `tests/e2e/psych-timeline.e2e.ts`（新增）

实施：

- 将 `psych-flat__periods` 按钮组替换为横向时间线。
- 节点按周期倒序：月份或周次、已摸排人次。
- 默认选择最近周期；“全部”为独立轻量按钮。
- 节点切换后更新高危/关注/正常三栏。
- 没有心理记录时只显示空态，不显示空轨道。

验收：

- 节点连接连续，选中态明确。
- 点击和键盘切换结果一致。
- 1024、1366、1920 均无页面横向溢出。

验证：

```text
npx vitest run tests/components/psychRiskBoard.test.js
npx playwright test tests/e2e/psych-timeline.e2e.ts
```

回滚：

- 恢复月份按钮组；筛选状态字段不变。

#### 阶段 D 检查点

- [x] 班委端心理页只显示本班。
- [x] 多班覆盖率图完全不渲染。
- [x] 时间节点为连续横向轨道。
- [x] 辅导员端多班心理视图正常。

### 阶段 E：授权入口

#### C-21：班委端关于页恢复授权与激活码

- 优先级：P0
- 规模：S
- 依赖：无
- 主要文件：
  - `src/renderer/src/features/productContext.js`
  - `src/renderer/src/views/Settings.vue`
  - `src/renderer/src/components/settings/SettingsAboutPane.vue`
  - `tests/components/cadreSingleClass.test.js`
  - `tests/static/cadreSingleClassStatic.test.js`

实施：

- 删除 `sec-license` 的班委端过滤。
- 删除 `SettingsAboutPane` 授权卡片的 `v-if="!isCadre"`。
- `showLicense` 不再作为隐藏班委授权的依据；若保留，则两端均为 true。
- 复用现有试用、激活、升级、设备绑定与错误提示。
- 激活码继续由主进程按 `product` 字段隔离。

验收：

- 班委端“关于”显示当前档位、试用剩余时间、升级和输入激活码。
- 设置搜索能命中“授权、激活码、档位”。
- 辅导员码在班委端被拒绝；班委码在辅导员端被拒绝。
- 激活成功后档位立即刷新。

验证：

```text
npx vitest run tests/components/cadreSingleClass.test.js tests/license.test.js tests/static/cadreSingleClassStatic.test.js
```

回滚：

- 恢复隐藏规则；已激活授权文件和业务数据不受影响。

#### 阶段 E 检查点

- [x] 班委端激活入口可见、可搜、可用。
- [x] 产品码隔离仍有效。
- [x] 辅导员端授权流程不变。

### 阶段 F：测试、视觉与发布准备

#### C-22：补齐静态守卫与自动化测试

- 优先级：P0
- 规模：M
- 依赖：A-E 全部任务
- 主要文件：
  - `tests/static/cadreSingleClassStatic.test.js`
  - `tests/components/recordTable.test.js`（新增）
  - `tests/components/horizontalTimelineRail.test.js`（新增）
  - `tests/e2e/cadre-shell.e2e.ts`
  - `tests/e2e/settings-search.e2e.ts`

新增 E2E：

1. 首次进入学生页只显示当前班。
2. 学生行进入独立档案，刷新和返回正常。
3. 处分、家庭困难、重点学生直接显示紧凑表。
4. 评优与评议没有重复批次区。
5. 添加自定义“活动获奖”并保存未关联评议的荣誉。
6. 心理时间线切换后三栏同步。
7. 班委关于页可看到激活码入口，并能显示无效码的明确错误。
8. 辅导员端抽屉、多班列表和授权不变。

验收：

- 所有新增守卫能阻止问题回退。
- 每个 E2E 都有失败截图和稳定选择器。

#### C-23：视觉基线、全量门禁与发布准备

- 优先级：P0
- 规模：M
- 依赖：C-22
- 主要文件：
  - 视觉基线
  - `CHANGELOG.md`
  - `RELEASE_NOTES.md`
  - 发布说明相关测试

视觉验收矩阵：

- 班委端：1024 / 1366 / 1920。
- 深浅色。
- 125% / 150%。
- 空数据、1 条、40 条、长班名、长荣誉类型。
- 时间线可滚动但不造成页面横向溢出。
- 键盘焦点、reduced-motion、深浅色对比度。

命令门禁：

```text
npm run lint
npm run typecheck
npm run typecheck:strict
npm run test:run
npm run build
npm run build:cadre
npm run check:bundle
npm run test:e2e
npm run visual:check
npm run electron:build:unified
npm run electron:build:cadre
npm run smoke
npm run smoke:cadre
npm run check:docs
```

最终文档：

- 更新 `CHANGELOG.md` 的本轮班委端变化。
- 更新发布说明，明确未改变辅导员端多班体验。
- 记录自定义荣誉类型无需 schema 升级。
- 记录单班学生硬范围的修复。

#### 阶段 F 检查点

- [x] 双端全量测试通过。
- [x] 视觉基线更新并通过检查。
- [x] 统一包和独立班委包构建通过。
- [x] 双端冒烟通过。
- [x] 发布说明与实际产物一致。
- [x] 工作区无未提交业务改动。

## 8. 推荐并行策略

在只有一个执行代理时，按任务编号顺序执行。

在多人/多代理协作时：

- C-01 完成前不并行修改 UI。
- C-02、C-04、C-05 可在 C-01 后并行。
- C-09、C-12、C-14、C-16、C-21 可并行；它们分别拥有表格、档案、时间线、荣誉数据和授权。
- C-10、C-11 依赖 C-09；C-13 依赖 C-12。
- C-15 依赖 C-08 与 C-14；C-17/C-18 依赖 C-16 顺序推进。
- C-19 可在 C-02 后独立进行；C-20 依赖 C-14 与 C-19。
- C-22 必须最后统一执行，不在共享测试文件上并行修改。

## 9. 风险与缓解

| 风险 | 等级 | 触发点 | 缓解 |
|---|---|---|---|
| 隐藏班级列后仍混入外班数据 | 高 | 学生页只做 UI 隐藏 | C-02 先完成硬范围；导出也走同一集合 |
| 旧 viewMode 让班级视图复活 | 高 | C-05 只加隐藏按钮 | 有效视图归一化 + 启动测试 |
| 档案页面复制一套业务 | 高 | 新页面重写头像/页签/编辑 | C-12 双外壳单正文 |
| 页面路由破坏侧栏高亮 | 中 | `/students/:id` 精确路径失效 | `meta.activeMenu` + 路由测试 |
| 紧凑密度降低可读性 | 中 | 全表固定 small | 1024/缩放视觉验收；保留排序和列设置 |
| 自定义类型让导入变宽松 | 高 | 直接允许任意 type | 通过 settings 白名单校验 |
| 删除类型造成历史归档丢失 | 中 | 直接删除 settings 值 | 被引用类型禁止删除 |
| 评议去重误删管理入口 | 中 | 同时删时间线和抽屉按钮 | 只保留唯一入口，复用原命令 |
| 心理时间线横向溢出 | 中 | 节点过长、缩放 | Rail 内部滚动，页面 overflow 检查 |
| 恢复授权破坏产品隔离 | 高 | 直接显示表单但漏 product 校验 | 主进程现有 product 绑定测试 + 双端 E2E |
| 共享组件影响辅导员端 | 高 | RecordTable/Profile/Timeline 改动 | 每个任务都跑辅导员端定向回归 |

## 10. 数据与兼容性

### 10.1 不改变的数据

- 学生、处分、资助、荣誉、评议、心理记录字段结构不变。
- 现有同步操作格式不变。
- `.ewclass` 包格式不变。
- 产品 userData、appId、更新源不变。

### 10.2 新增的可选设置

```js
settings.honorCustomTypes = ['活动获奖', '志愿服务荣誉']
```

- 缺失时按空数组处理。
- 备份恢复保留。
- 固件恢复出厂时随 settings 一并清除。
- 不需要数据库版本升级。

### 10.3 历史记录策略

- 不自动改写外班学生。
- 不自动删除未知荣誉类型。
- 不自动合并重复评议。
- 不自动迁移旧 `viewMode`；运行时归一化后再持久化合法值。

## 11. 回滚策略

| 阶段 | 回滚方式 | 数据影响 |
|---|---|---|
| A 单班边界 | 回退相关提交 | 无数据改写 |
| B 档案页面 | 删除新路由并恢复抽屉入口 | 无数据改写 |
| C 自定义荣誉 | 隐藏管理入口，保留字段和记录 | 历史数据继续可读 |
| D 心理时间线 | 恢复月份按钮组 | 筛选字段不变 |
| E 授权入口 | 恢复原隐藏规则 | 授权文件不清除 |
| F 发布 | 不发布失败构建，保留上一版 Release | 旧版本可回退 |

## 12. 需要确认的默认口径

若用户不修改，则开工时按以下默认执行：

1. 学生独立页面只对班委端启用，辅导员端继续用抽屉。
2. 班委端筛选按钮改图标，筛选功能不删。
3. 班委端所有 RecordTable 锁定紧凑，不保留标准/紧凑切换。
4. 自定义荣誉类型由评优榜样页的“管理类型”维护，存本机 settings。
5. 已被历史记录引用的自定义类型不可删除。
6. 班委端授权卡与辅导员端同权限，只通过激活码 product 字段隔离产品。
7. 旧库中的外班学生不自动迁移，只隔离并从数据体检提示。

## 13. 完成定义

- 所有 24 个任务均完成并有验证记录。
- 班委端没有跨班学生混入、跨班统计或班级分类残留。
- 学生档案独立页面支持直接访问、刷新、返回和连续浏览。
- 表格紧凑策略在班委端一致，筛选能力未丢失。
- 评议与评优只有一套清晰时间线入口。
- 自定义荣誉类型覆盖录入、档案、导入、导出和历史兼容。
- 心理摸排仅显示本班数据，周期节点视觉统一。
- 班委端授权入口恢复且产品隔离有效。
- 辅导员端回归无退化。
- 全量门禁、视觉检查、双端构建、双端冒烟和发布文档全部通过。

## 14. 执行记录

| 日期 | 范围 | 结果 |
|---|---|---|
| 2026-11-01 | C-01–C-23 | 完成单班数据边界、学生档案独立页、紧凑列表、横向时间线、自定义荣誉类型、班委授权入口恢复及相关回归测试。 |
| 2026-11-01 | 质量门禁 | `npm run verify` 通过：551 个测试文件通过、6435 项测试通过、13 项跳过；类型检查、严格棘轮、生产构建和首屏体积预算通过。 |
| 2026-11-01 | 端到端与视觉 | 完整 E2E 46 项通过；视觉回归 144 张快照全部通过；班委专项 E2E、双端生产构建、双端冒烟和打包校验此前已通过。 |
| 2026-11-01 | 提交前审计 | `git diff --check` 仅报告既有文件换行符归一化提示，无空白错误；`resources/git-head.json` 构建元数据保持不变。 |
