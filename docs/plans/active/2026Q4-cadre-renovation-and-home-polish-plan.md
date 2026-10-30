# 2026Q4 · 班委端改造与首页打磨计划（5.3）

- 状态：**计划中 · 待开工**（A 线决策已确认，B 线随提随记）
- 计划版本：v1.1
- 日期：2026-10-30
- 目标版本：5.3.0
- 基线：5.2.0 已发布
- 关联：`AGENTS.md`、`docs/architecture/dual-product-boundaries.md`、`DESIGN.md`、`docs/runbooks/5.2.0-release-runbook.md`、`docs/runbooks/5.3.0-release-runbook.md`

## 0. 目标与使用方式

把班委端从「能用的单班工具」打磨成「绑定清晰、节点明确、首页克制」的产品。不新增业务能力，只做绑定模型收口、身份贯通、页面打磨与发布验证。

这是一份**活文档**：用户每提出一个改动，先在 B 线登记一条（写清现状证据、改法、验收、风险），完善后再开工，做完更新执行记录。A 线是已确认的结构性改造，B 线是逐条追加的体验打磨。

## 0.1 不改动边界（硬约束）

- 不复制业务页、store、AI 核心；班委专属只放 `src/renderer/src/apps/cadre/` 与 `src/main/cadre/`。
- 业务页不写 `isCadre` / edition 判断；差异走 `productContext`、capability、单班上下文或域注册。
- 所有写入走统一 mutation；同步仍是不可变操作，不整库覆盖，冲突人工裁定。
- 共享文件（`views/Settings.vue`、`SettingsProfilePane.vue`、同步栈、`AppHeader.vue`）改动必须同时回归辅导员端。
- 不改成绩 / 考勤 / 统计口径，不改定价与档位边界。
- 构建产物、`RELEASE_NOTES.md`、`resources/git-head.json` 与并行会话未提交文件不碰。

## 1. 已确认的产品决策（2026-10-30）

- 单班工作区**永久绑定**：填写班级信息后不可退出、不可换班；换班只能「恢复出厂设置」（会清空本机数据，需二次确认 + 备份提示）。
- 绑定后可修改班级名称与个人资料（`classId` 不变），但不能再解除绑定。
- 「班内协同节点」三态：**主节点 / 副节点 / 不填**；不填按副节点处理。
- 一个班**最多一个主节点**；第二台设备选主节点时走「申请 + 原主节点确认」流程。
- 全班都没有主节点时，冲突不自动偏向任何一方，全部进人工裁定。
- 主节点与「班长」身份解耦：任何一台电脑都可以选主节点，不要求是班长。
- 绑定资料是单一事实源：姓名 / 学号 / 班内职务 / 班级 / 节点角色，同时驱动设置页个人信息与局域网设备名。
- 局域网设备名格式：`姓名 · 职务`（为空回退「本机」），`classId` 不重复塞进设备名。
- 统一安装包按所选角色创建桌面/开始菜单快捷方式（班干部工作平台 / 辅导员工作平台）；**不保留**通用「教育工作台」开始菜单入口，安装器标题仍叫「教育工作台」；独立班委包保持「班干部工作平台」。
- `LockScreen` 首次称呼示例按端区分：班委「张三」、辅导员「孔老师」。
- 班委端所有栏目页不再出现常驻「班级名 + 退出班级」条。
- 同步状态改为**全局顶栏**小图标，所有页面可见。

## 2. A 线 · 班委端绑定与节点模型

| ID | 任务 | 优先级 | 工作量 | 依赖 |
|---|---|---|---|---|
| A-1 | 统一包按角色创建快捷方式（已完成） | P0 | S | 无 |
| A-2 | 永久绑定、移除退出班级 | P0 | S | 无 |
| A-3a | 引入 `nodeRole` 数据模型 + 创建/设置 UI | P0 | M | A-2 |
| A-3b-1 | 同步界面统一主节点/副节点口径（已完成） | P0 | S | A-3a |
| A-3b-2 | 主节点“申请 + 原主节点确认”接管协议 | P0 | L | A-3b-1 |
| A-4 | 身份贯通（设置个人信息 + 局域网设备名） | P1 | M | A-2、A-3a |
| A-5 | 首次称呼示例按端区分 | P1 | S | 无 |
| A-6 | 移除全部栏目的班级常驻条 | P0 | S | A-2（同文件） |
| A-7 | 迁移与同步测试 | P0 | M | A-3b、A-4 |

进度（2026-10-30）：A 线（A-1 / A-2 / A-5 / A-6 / A-3a / A-4 / A-3b-1 / A-3b-2 / A-7）与 B 线（B-1~B-5）全部完成并 verify 通过；仅剩发布前干净机器实机安装验证（A-1 外部项）。

### A-1 统一包按角色创建快捷方式 · 已完成

现状证据：独立班委包 `class-cadre-workbench-5.2.0-setup.exe` 二进制只含「班干部工作平台」；统一包 `edu-workbench-5.2.0-setup.exe` 含「教育工作台」+「辅导员工作平台」但不含「班干部工作平台」。`build/installer.nsh` 角色页在 99–101 行，`customInstall` 写 `edition.json`；`electron-builder.cadre.yml:27` 与 `electron-builder.unified.yml:9` 各自设了 `shortcutName`。

落点：`build/installer.nsh`、`electron-builder.unified.yml`、`scripts/verify-package.mjs`。

改法：

1. 角色页选定后，在 `customInstall` 里按 `$eduEditionRole` 创建桌面 + 开始菜单快捷方式：`班干部工作平台.lnk` / `辅导员工作平台.lnk`，指向 `$INSTDIR\教育工作台.exe`。
2. 不保留通用「教育工作台」桌面/开始菜单入口（安装器标题、卸载页仍用 `${PRODUCT_NAME}`）。
3. 升级/覆盖安装时清理旧的角色快捷方式与通用入口，保留用户自己的其他快捷方式（只删本项目已知名字）。
4. `verify-package` 增加断言：统一包安装脚本包含两种角色快捷方式名；独立班委包快捷方式名为「班干部工作平台」。

验收：统一包选班委 → 桌面与开始菜单只有「班干部工作平台」，双击进入班委 UI；选辅导员 → 「辅导员工作平台」；独立班委包校验通过；干净机器实测截图留档。

完成记录：角色页与角色快捷方式用 `!if "${PRODUCT_NAME}" == "教育工作台"` 限定为统一包；独立辅导员/班委包不再显示角色页、不再写 `edition.json`；统一包关闭通用「教育工作台」快捷方式，由 `customInstall` 按角色创建桌面/开始菜单快捷方式，卸载时清理两种角色入口。已用 `!error` 探针确认条件在统一包为真、在班委包为假；`electron:build:unified` 与 `electron:build:cadre` 均构建通过，verify 6389 通过。干净机器实机安装截图留待发布前演练。

风险与回滚：快捷方式写错会留下死链；先在本机 + 一台干净 VM 各装一次验证。回滚只改 `installer.nsh` 与 yml，不动产物协议。

### A-2 永久绑定、移除退出班级

现状证据：`CadreWorkspaceGate.vue` 顶部 `.cadre-bound__bar` 有「退出班级」，`confirmLeave → clearWorkspace()`；`cadreWorkspace.js` 的 `createWorkspace` 已拒绝二次创建。

落点：`CadreWorkspaceGate.vue`、`cadreWorkspace.js`、`CadreWorkspaceSetup.vue`、`views/Settings.vue`。

改法：

1. 删除退出按钮、`confirmLeave` 与相关样式；`clearWorkspace` 只保留给恢复出厂调用，页面不再直接引用。
2. 创建页与设置页文案统一：「绑定后不可更换，换班只能恢复出厂（会清空本机数据）」。
3. 恢复出厂入口保持显眼、二次确认、先提示备份；文档与 Runbook 同步。
4. 兼容旧 `source === 'demo'` 工作区：若存量存在，提供一次性「转为正式班级」入口（classId 不变），避免用户被永久困在演示态；新建流程只产生 `source: 'real'`。

验收：应用内无任何退出/换班入口；恢复出厂后工作区清空可重新创建；旧演示工作区可转正式或经恢复出厂退出。

### A-3a 引入 `nodeRole` 数据模型与界面

现状证据：`cadreWorkspace.js:45/59/86-92` 用 `isMonitor`；`CadreWorkspaceSetup.vue` 没有节点字段；`SettingsProfilePane.vue:55-100` 有「班长主节点」开关；`CadreCollab.vue:53` 显示「班长电脑/班委设备」。

落点：`cadreWorkspace.js`、`CadreWorkspaceSetup.vue`、`SettingsProfilePane.vue`、`views/Settings.vue`。

改法：

1. 工作区新增 `nodeRole: 'main' | 'secondary' | ''`；`isMonitor` 改为派生值（`nodeRole === 'main'`）供旧报文兼容。
2. `ensureClassId` 之外补一次性迁移：无 `nodeRole` 的旧工作区，`isMonitor === true` → `'main'`，否则 `'secondary'`；迁移只写一次并留迁移标记。
3. 创建页与设置页用「主节点 / 副节点 / 不填」单选；文案说明「主节点负责冲突裁定，不要求是班长；一个班最多一个」。
4. UI 文案从「班长电脑/班委设备」改为「主节点/副节点」。

验收：旧工作区迁移后角色正确；创建页/设置页可选可改；不填按副节点处理。

### A-3b-1 同步界面统一主节点/副节点口径（已完成）

现状证据：同步页、顶栏芯片、冲突台账、协作引导、首启引导里仍是“班长电脑 / 班委设备 / 待班长确认 / 班长离线 / 加入班长班级”。

改法：统一改为“主节点 / 副节点 / 待主节点确认 / 主节点离线 / 加入已有班级”；`isMonitor` 继续作为 wire 兼容字段，行为由 A-3a 的 `nodeRole === 'main'` 派生，班长职务与主节点身份解耦。

验收：同步页、顶栏芯片、冲突台账、协作引导、首启引导全部使用主/副节点口径；相关测试同步更新。verify 6385 通过。

### A-3b-2 主节点接管协议（申请 + 原主节点确认）· 已完成

现状证据：`isMonitor` 已由 `nodeRole` 派生（A-3a），冲突裁定行为已按“主节点为准”；缺的是跨设备的接管申请/确认流程。

落点：`src/main/cadre/syncServer.js`、`syncClient.js`、`syncStore.js`、`syncIpc.js`、`apps/cadre/cadreSyncBridge.js`、`CadreCollab.vue`。

改法：

1. `syncStore` 新增 `nodeRoleRequests`（fromDeviceId / fromName / requestedAt / status: pending|granted|rejected）。
2. 副节点通过已认证会话发起 `node-role-request`；主节点在协作页设备列表看到申请，确认或拒绝。
3. 确认后主节点 `setNodeRole('secondary')`；申请方轮询到 `granted` 后 `setNodeRole('main')`；双方在请求记录/变更台账留痕。
4. 原主节点离线 → 申请挂起；角色变更后刷新同步身份（A-4 的 500ms 防抖 watcher 已具备）。
5. 拒绝/超时的申请可重新发起；同一设备只保留一条最新 pending。

验收：申请/确认/拒绝/离线挂起/双方角色切换正确；2/4/8 设备测试；不破坏旧 wire `isMonitor`；旧设备仍可握手。

### A-4 身份贯通

现状证据：`SettingsProfilePane.vue` 的班委资料与 `workspace.profile` 同源；`CadreWorkspaceGate.vue` 用 `settings.userName` 作 `cadreSyncInit` 的 `name`。

落点：`cadreWorkspace.js`、`CadreWorkspaceGate.vue`、`SettingsProfilePane.vue`、`views/Settings.vue`。

改法：

1. `workspace.profile` 为唯一事实源；设置页补「班级（只读）」与「协同节点」。
2. 设备名 = `姓名 · 职务`（都空回退「本机」）；唯一性仍靠 `deviceId`，名称只做展示。
3. 资料或节点变更后重跑同步身份初始化，不重启应用。
4. 防止双写：设置页写回 `workspace.profile`，`settings.userName` 仅作为派生展示值。

验收：创建页资料即时出现在设置页与设备名；设置页修改回写工作区；两端设备名长度/空值不报错。

### A-5 首次称呼示例按端区分

现状证据：`components/startup/LockScreen.vue:100` 固定 `placeholder="例如：孔德尚"`。

改法：班委 `例如：张三`、辅导员 `例如：孔老师`，与 `Onboarding.vue` 现有写法一致；后缀「同学/老师」保持由 `honorific` 驱动。

验收：班委首启显示「例如：张三」+「同学」；辅导员显示「孔老师」+「老师」。

### A-6 移除全部栏目的班级常驻条

现状证据：`CadreWorkspaceGate.vue:13-19` 的 `.cadre-bound__bar` 与样式。

改法：删除整条与样式；班级信息只在设置页（个人资料/班级概览）查看。

验收：所有栏目页顶部不再出现班级常驻条；设置页仍能看到绑定班级。

### A-7 迁移与同步测试 · 已完成

测试矩阵见 4.1；重点：旧工作区迁移、主/副/无主节点裁定、接管申请确认、永久绑定不可退出、资料与设备名一致、双端回归。已补 `syncLanE2E` 真实 HTTP 接管演练：副节点申请 → 主节点确认 → 申请方会话转主节点 → 状态轮询为 granted；store/server/runtime/组件层测试均已覆盖。

## 3. B 线 · 首页与页面打磨（持续追加）

> 登记模板：现状证据（文件:行）→ 改法 → 验收 → 风险。用户每提一个改动新增 `B-n`，开工后更新执行记录。

进度（2026-10-30）：B-1 / B-2 / B-3 / B-4 / B-5 已完成。

### B-1 AI 助手空态「不装模型也能用」重设计

现状证据：`components/ai/AiChatWelcome.vue:31-36` 的 `.chat-welcome__notice` 是 warn 色药丸，长句 + 行内链接挤在一起。

改法：改成紧凑卡片（非警告色）：左侧小图标 + 标题「不装模型也能用」；正文两行——「规则引擎直接回答：学生查询、统计、预警问答」「装本地模型后增加：复杂分析、自然语言改数据」；下方一个「下载本地模型 →」真实按钮（可键盘聚焦）。限宽居中、左对齐，字号 12.5–13px。

验收：空态不再出现长句药丸；浅色/深色对比达标；键盘可达；按钮跳转设置模型页。

### B-2 「生成演示数据」入口移到「导入本班学生名单」右边

现状证据：`Home.vue:41-52` 空态仅有导入（生成按钮被 `!singleClass` 隐藏）；`Home.vue:69` 挂 `DemoWorkspaceCard`；`DemoWorkspaceCard.vue:43-56` 有生成/清除按钮。

改法：

1. `Home.vue` 空态操作行改为「导入本班学生名单 + 生成演示数据」，两端都显示；班委走 `generateDemoWorkspace(store, { studentCount: 40, classNames: [workspaceName] })`，复用 `startDemo` 并补单班参数。
2. `DemoWorkspaceCard` 在无演示数据时不再重复生成入口（空态隐藏）；有演示数据时保留「重新生成 / 清除」。
3. 不新增第二套生成逻辑，统一走 `utils/demoWorkspaceFlow.js`。

验收：班委空态导入右侧出现「生成演示数据」，点击走单班演示流程；清除入口仍在；不出现两个生成按钮。

### B-3 同步状态条改为全局顶栏小图标

现状证据：`Home.vue:75-84` 的 `.ws-handoff` 整条横幅；`components/layout/AppHeader.vue:45` 已有 `CadreSyncChip`；`CadreSyncChip.vue` 已是小按钮 + 状态文案 + 跳转 `/cadre-collab`。

改法：

1. 删除 `Home.vue` 的 `.ws-handoff` 横幅与相关计算/样式。
2. 增强现有 `CadreSyncChip.vue`（不新造第二个图标）：三态（已同步/待同步/冲突）+ 数字角标 + `title`/`aria-label`；深浅色、键盘聚焦一致。
3. 仅在班委端有工作区时显示（现有 `syncSignal.bound` 已满足，需确认 demo/无工作区隐藏）。

验收：首页不再有整条同步横幅；全局顶栏在任意页面显示同步图标并能准确反映状态；点击进入班内协作。

### B-4 班级评议页补「新建评议」入口

现状证据：`views/Reviews.vue:4-12` PageHeader 只有视图切换；`:59` 空态提示去评优/资助页新建。创建流程 `components/review/ReviewRoundsDrawer.vue` 需要 `module`（honor/finance），内部已有「新建评议批次」。

改法：

1. `PageHeader` actions 加「新建评议」按钮，先弹模块选择（评优评议 / 资助评议），再用对应 `module` 打开 `ReviewRoundsDrawer`（复用现有组件与逻辑）。
2. 空态文案改为指向本页入口，不再让用户跳去别的页面。
3. 班委端同样可用（评议域两端可见）。

验收：评议页可直接新建评优/资助评议批次；创建后时间线立即出现；不新增第二套创建逻辑。

### B-5 四个页面移除「缺材料筛选」

现状证据：「缺材料筛选」按钮出现在 `Finance.vue:20`、`Honor.vue:20`、`Party.vue:26`、`Meeting.vue:17`、`Comp.vue:87/174`。

改法：

1. 先只读审计每个页面 `onlyMissingMaterials` 是否只服务该按钮；只服务则连状态 + 过滤逻辑一起删。
2. 从 `Finance.vue`、`Honor.vue`、`Party.vue`、`Meeting.vue` 移除按钮与相关死代码。
3. `Comp.vue` 保持现状（本次不在移除范围），如后续要求再单独登记。

验收：上述 4 个页面不再出现「缺材料筛选」；筛选/列表行为不受影响；`Comp.vue` 仍保留。

### B-6 预留

后续改动逐条追加到这里。

## 4. 执行顺序与批次

| 批次 | 内容 | 说明 |
|---|---|---|
| 批次 0 | 只读审计 + 基线确认 | 记录各文件现状行号；跑一次 `npm run verify` 确认 5.2.0 基线绿 |
| 批次 1 | A-1 / A-5 / A-2 / A-6 | 快捷方式、称呼、永久绑定、去常驻条；A-2/A-6 同文件一起提交 |
| 批次 2 | A-3a / A-3b-1 / A-3b-2 / A-7 | 节点模型、同步口径、接管协议、迁移与多设备测试 |
| 批次 3 | A-4 | 身份贯通（设置页 + 设备名） |
| 批次 4 | B-1 / B-2 / B-3 / B-4 / B-5 | 页面打磨，每条独立提交 |
| 批次 5 | 双端回归 + 发布 | 构建、冒烟、迁移、发版 Runbook |

依赖：A-2 先于 A-3a；A-3a 先于 A-3b-1 与 A-3b-2 与 A-4；A-3b-1 先于 A-3b-2；A-1 独立但发布前必须真机验证；B 线可在 A 线批次之间穿插，但每条都要独立验证。

## 4.1 测试矩阵

| 改动 | 单测 | 组件 | 静态守卫 | 手工/E2E |
|---|---|---|---|---|
| A-1 快捷方式 | — | — | verify-package 断言 | 干净机器安装两种角色 |
| A-2 永久绑定 | cadreWorkspace 迁移/拒绝二次创建 | CadreWorkspaceGate | 无退出入口扫描 | 恢复出厂重建 |
| A-3 nodeRole | 迁移 + 裁定纯逻辑 | 创建页/设置页 | — | 2/4/8 设备 + 接管 |
| A-4 身份贯通 | profile→设备名纯函数 | SettingsProfilePane | — | 双机看设备名 |
| A-5 称呼示例 | — | 按端渲染 | — | 首启两版 |
| A-6 去常驻条 | — | CadreWorkspaceGate | 无 `cadre-leave` 残留 | 全栏目巡检 |
| B-1 AI 空态 | — | AiChatWelcome | — | 深浅色/键盘 |
| B-2 演示入口 | — | Home | — | 单班生成/清除 |
| B-3 同步图标 | syncStatusLabel 已有 | CadreSyncChip | — | 三态 + 跳转 |
| B-4 新建评议 | — | Reviews | — | 两种模块创建 |
| B-5 缺材料筛选 | — | 4 个页面 | 无按钮文本残留 | 列表行为不变 |

## 4.2 风险与回滚

| 风险 | 应对 | 回滚 |
|---|---|---|
| `isMonitor` 改动破坏已配对设备 | wire 字段保留 `isMonitor`，新端双写；旧数据迁移 | 保留旧字段读取分支，回退同步栈改动 |
| 永久绑定误操作 | 文案明确、恢复出厂二次确认、备份提示 | 恢复出厂是唯一出口，不能静默清数据 |
| 快捷方式死链/重复 | 干净机器实测；只删本项目已知名字 | 回退 `installer.nsh` 与 yml |
| 共享 Settings 影响辅导员端 | 双端回归；差异走 capability | 共享改动单独提交，便于回退 |
| 页面打磨引入视觉回归 | 定向组件测试 + 视觉快照 | 视觉基线可回退 |

## 5. 执行纪律

- 每批：只读确认 → 最小改动 → 定向测试 → `npm run verify` → 双端回归 → 提交推送。
- 只 `git add` 明确文件；不碰并行会话未提交的文件。
- 共享文件改动必须同时回归辅导员端。
- 涉及同步协议、数据结构、发布配置时，先写兼容与回滚方案。
- 没有测试证据，不标记完成。

## 6. 完成定义

- A 线全部完成：快捷方式正确、永久绑定、节点模型解耦、身份贯通、常驻条移除。
- B 线当前登记项全部完成并留测试。
- `npm run verify` 全绿；双端构建与冒烟通过；旧工作区迁移通过；发版 Runbook 更新。

## 7. 已确认 / 待确认

已确认（2026-10-30）：

- 主节点接管：第二台选主节点时「申请 + 原主节点确认」。
- 统一包：不保留通用「教育工作台」开始菜单入口，只留角色命名的快捷方式；安装器标题仍为「教育工作台」。
- 同步状态图标：全局顶栏，所有页面可见。

待确认：

- 暂无阻塞项；B 线后续改动随提随记。

## 8. 执行记录

| 日期 | 批次 | 结果 |
|---|---|---|
| 2026-10-30 | 计划编写 | 基于 5.2.0 只读盘点产出 v1.0：A 线 7 项 + B 线 3 项，未动业务代码 |
| 2026-10-30 | 计划完善 v1.0 | 确认主节点接管、统一包快捷方式、同步图标位置；新增 B-4 评议入口、B-5 缺材料筛选 |
| 2026-10-30 | 计划完善 v1.1 | 拆 A-3 为 a/b；补 0.1 不改动边界、依赖顺序、测试矩阵、风险回滚、变更登记模板；B-3 改为复用已有 `CadreSyncChip`，不新造图标；A-2 补旧演示工作区兼容 |
| 2026-10-30 | 批次 1（部分） | A-2/A-5/A-6 完成：移除退出班级与常驻条、创建页/恢复出厂文案改为“换班只能恢复出厂”、称呼示例按端区分；补 `cadrePermanentBinding` 静态守卫。顺带修 `syncAcceptanceCopy` 跟随落地页 FAQ 精简。verify 6382 通过；A-1 待安装包批次 |
| 2026-10-30 | 批次 2a | A-3a 完成：工作区新增 `nodeRole`（main/secondary/空），`isMonitor` 降为兼容派生；创建页与设置页改为“主节点/副节点/不填”单选；旧工作区一次性迁移；补 `cadreWorkspace` 节点角色/迁移测试。verify 6384 通过 |
| 2026-10-30 | 批次 3 | A-4 完成：`workspaceDeviceName` 统一“姓名 · 职务”设备名；设置页补只读班级；工作区 profile/nodeRole 变化 500ms 防抖后刷新同步身份。补设备名测试。verify 6385 通过 |
| 2026-10-30 | 批次 4（B-1） | AI 空态「不装模型也能用」改为紧凑卡片：图标 + 标题 + 两行说明 + 下载本地模型按钮；同步更新 chatAuthority 守卫。verify 6385 通过 |
| 2026-10-30 | 批次 4（B-2/B-3） | “生成演示数据”并入空态操作行（班委走单班 40 人）；演示管理卡只在有演示数据时显示；首页整条同步横幅删除，顶栏 `CadreSyncChip` 改为三态小图标 + 数字角标。同步更新 homePolish/homeDemoCard/cadreCollabCopy/semanticColorGuard。verify 6385 通过 |
| 2026-10-30 | 批次 4（B-4/B-5） | 评议页补“新建评议”（评优/资助下拉，复用 ReviewRoundsDrawer）；家庭困难/评优榜样/党团发展/主题班会移除“缺材料筛选”及死代码，综合测评保留。allViewsMount 76 通过；verify 6385 通过 |
| 2026-10-30 | 批次 2b（A-3b-1） | 同步页/顶栏芯片/冲突台账/协作引导/首启引导统一“主节点/副节点”口径，班长职务与主节点身份解耦；相关测试同步更新。verify 6385 通过。A-3b-2 接管协议待做 |
| 2026-10-30 | 批次 2c（A-3b-2） | 主节点接管协议落地：`syncStore.nodeRoleRequests`、`/node-role/request|state` 认证路由、runtime/ipc/preload/bridge 全链、协作页“申请主节点/同意/拒绝/等待确认”界面；确认后申请方转主节点、原主节点转副节点，离线挂起。补 store/server/runtime/组件测试。verify 6389 通过 |
| 2026-10-30 | 批次 1（A-1） | 统一包按角色创建桌面/开始菜单快捷方式，关闭通用“教育工作台”入口；角色页/edition.json 限定统一包，独立辅导员/班委包不再显示角色页。`!error` 探针确认条件分支；unified + cadre 构建均通过；verify 6389 通过。干净机器实机安装待发布前演练 |
| 2026-10-30 | 批次 5（A-7） | 补真实 HTTP 接管演练：副节点申请、主节点确认、申请方会话转主节点、状态轮询 granted；store/server/runtime/组件层测试齐。verify 6390 通过 |
