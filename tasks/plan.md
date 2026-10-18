# Implementation Plan: v2.5.1 用户体验闭环优化

> 状态：**等待确认**。确认前不修改业务代码；确认后按批次逐一实施，每批完成测试并提交，再进入下一批。

## 1. 目标

在不改变产品“高密度、本地优先、专业辅导员桌面工具”定位的前提下，补齐 v2.5.1 按需加载后的交互闭环，并继续提升：

- 768px 最小窗口与窄窗口下的导航可用性。
- AI、命令面板、学生档案等异步边界的等待、失败、重试反馈。
- 键盘、读屏、焦点管理和触控目标。
- 命令面板从“搜到内容”到“带到目的地”的完整性。
- 高风险操作、演示数据、批量操作的可预期性。
- 窄屏弹层、卡片反馈、深色模式等视觉细节。
- 大数据列表和设置页的长期可维护性。

## 2. 明确不做

- 不引入后端、云同步、账号体系。
- 不改授权、模型目录、sha256、OCR 白名单、CSP 或 IPC 信任边界。
- 不升级 `package.json` 版本号，不重新声明发布，不打 Windows 安装包。
- 不把 AI、demo、OCR 等重依赖重新移回首屏包。
- 不做泛 AI 风格视觉重做，不改变产品的数据密度定位。
- 不提交 `dist/`、`release/`、`.tmp-probe/`。

## 3. 执行与提交规则

每批按同一节奏执行：

1. **先写失败测试或补充守卫**，确认问题能被测试捕获。
2. 做最小实现，保持改动聚焦。
3. 运行该批相关聚焦测试。
4. 运行完整门禁：`npm run verify`。
5. 涉及外壳、弹层、导航、AI 抽屉的批次额外运行：`npm run smoke`。
6. 检查 `git diff`，确认无无关文件。
7. 通过后按批次提交。
8. 提交成功后自动进入下一批，不需要再次确认。

暂停条件：

- 完整测试或构建失败且短时间无法安全修复。
- 发现会改变数据语义、授权、模型或 IPC 信任边界的需求。
- 发现计划中的 UX 选择存在真实产品歧义。

除上述阻塞外，持续完成所有批次后才停止。

## 4. 架构与体验原则

- **桌面折叠偏好与移动抽屉状态分离**：不能用同一个 `sidebarCollapsed` 同时表达两种状态。
- **按需加载边界必须有状态**：loading、error、retry、busy 是性能优化的配套体验。
- **优先原生控件**：能使用 `<button>` 的自定义可点区域不继续叠加 `div + keydown`。
- **状态可感知**：重要加载与失败不能只依赖控制台；视觉装饰可对读屏隐藏，但状态文本必须可播报。
- **不提前抽象**：列表和设置页先补行为测试与证据，再抽公共能力。
- **视觉沿用现有 token**：使用 `DESIGN.md` 中的间距、圆角、颜色、动效和 44px 触控目标，不新增风格体系。

## 5. 批次总览

1. 窄屏导航闭环。
2. 懒加载等待、失败、重试与防重复操作。
3. 键盘/ARIA 小修与演示数据反馈统一。
4. 命令面板语义与内容跳转增强。
5. 高风险操作反馈与首页信息层级。
6. 窄屏弹层、卡片反馈与深色模式视觉打磨。
7. 大数据列表体验基线。
8. 设置页按用户任务拆分。
9. 最终全量验收与收尾。

---

# Phase 1：窄屏导航闭环

## Task 1.1：建立导航响应式状态模型

**描述：** 新增可测试的导航状态组合，区分桌面端手动折叠状态与窄屏抽屉打开状态，并监听 768px 媒体查询。

**验收标准：**

- 桌面端默认保持 240px 展开。
- 桌面端手动折叠为 68px 的偏好不被窄屏状态污染。
- 进入 768px 以下时默认关闭导航抽屉。
- 从窄屏返回宽屏时恢复桌面端展开/折叠偏好。
- 宽度变化时不会出现抽屉状态反向残留。

**可能文件：**

- `src/renderer/src/components/layout/useResponsiveNav.js`（新增，名称实施时可按项目习惯调整）
- `src/renderer/src/components/layout/AppSidebar.vue`
- `src/renderer/src/components/layout/AppHeader.vue`
- `tests/responsiveNav.test.js`（新增）

**规模：** Medium。

## Task 1.2：顶栏增加窄屏菜单按钮

**描述：** 768px 以下在顶栏提供明确的“打开导航菜单”入口。

**验收标准：**

- 菜单按钮只在窄屏布局中显示。
- 打开时 `aria-expanded="true"`，关闭时为 `false`。
- 使用 `aria-controls` 关联侧栏导航区域。
- 图标按钮具备可读名称，例如“打开导航菜单”。
- 触控目标至少 44px。
- 769px 以上顶栏视觉和密度保持现状。

**可能文件：**

- `src/renderer/src/components/layout/AppHeader.vue`
- `src/renderer/src/styles/layout.css`
- `tests/responsiveNav.test.js`

**规模：** Small。

## Task 1.3：补齐抽屉遮罩、Esc、路由后关闭与焦点归还

**描述：** 窄屏导航按模态抽屉处理，打开后有遮罩、键盘退出路径和明确焦点流。

**验收标准：**

- 打开导航时显示轻量遮罩。
- 点击遮罩关闭导航。
- 按 Esc 关闭导航。
- 点击导航项跳转后自动关闭。
- 打开后焦点进入导航；关闭后焦点回到菜单按钮。
- 命令面板打开时，Esc 优先关闭命令面板，不发生两层抢键。

**可能文件：**

- `src/renderer/src/App.vue`
- `src/renderer/src/components/layout/AppHeader.vue`
- `src/renderer/src/components/layout/AppSidebar.vue`
- `src/renderer/src/styles/layout.css`
- `tests/responsiveNav.test.js`

**规模：** Medium。

## Task 1.4：完善窄屏搜索与侧栏 CSS

**描述：** 让现有侧栏搜索、折叠按钮和底部操作在窄屏抽屉中可达且不违反触控尺寸。

**验收标准：**

- 768px 抽屉内搜索仍可使用。
- 480px 浏览器预览下搜索入口不会无替代地消失；若保留会导致拥挤，则提供命令面板/搜索入口。
- 侧栏关闭时宽度为 0，不遮挡内容。
- 侧栏打开时覆盖内容并有明确层级阴影。
- 窄屏下侧栏折叠/关闭类主要操作具备至少 44px 点击区域。
- 不影响桌面端 240px/68px 样式。

**可能文件：**

- `src/renderer/src/components/layout/AppSidebar.vue`
- `src/renderer/src/styles/layout.css`
- `tests/responsiveNav.test.js`
- 既有 CSS/布局守卫测试

**规模：** Medium。

## Checkpoint：Phase 1

- 聚焦测试通过。
- `npm run verify` 通过。
- `npm run smoke` 通过。
- 手动检查 768、769、1024、1440 宽度。
- 提交：`fix(ui): 完善窄屏导航抽屉闭环`。

---

# Phase 2：懒加载等待、失败、重试与防重复操作

## Task 2.1：AI 抽屉增加 loading/error/retry 状态

**描述：** 首次打开 AI 抽屉时，为 `chatSession` 动态加载提供可见状态和恢复路径。

**验收标准：**

- 首次打开显示“正在打开 AI 助手…”一类明确加载状态。
- 加载中抽屉 body 设置 `aria-busy="true"`。
- 加载完成后移除 busy 并聚焦输入框。
- 动态 import 失败时显示“AI 助手打开失败”、重试按钮和关闭出口。
- 重试成功后正常显示 `AiChatPanel`。
- 已成功加载后不重复显示首次加载态。
- 不把 `chatSession` 移回首屏静态依赖。

**可能文件：**

- `src/renderer/src/components/ai/AiDock.vue`
- 可能新增小型局部加载/错误组件，或在同文件内实现（优先简单方案）
- `tests/components/aiDockAsyncState.test.js`（新增）
- `tests/lazyGlobalComponents.test.js`

**规模：** Medium。

## Task 2.2：命令面板、快捷键帮助、学生档案异步组件加占位与错误出口

**描述：** 为 `App.vue` 中三个 `defineAsyncComponent` 入口补轻量加载与失败反馈，同时保持 v-if 拆包收益。

**验收标准：**

- 第一次打开命令面板时出现稳定的搜索框/面板级占位，而不是无反馈。
- 第一次打开快捷键帮助时出现简短加载状态。
- 第一次打开学生档案时出现抽屉/标题级骨架。
- 任一 chunk 加载失败时有关闭与重试路径。
- loading 不把重组件静态拉回首屏。
- 既有 bundle 守卫继续通过。

**可能文件：**

- `src/renderer/src/App.vue`
- 可能新增共享轻量异步占位组件
- `tests/lazyGlobalComponents.test.js`
- 新增异步边界测试

**规模：** Medium。

## Task 2.3：首页 AI 输入条防重复提交

**描述：** AiPromptBar 在首次动态加载会话模块期间提供 busy 状态，防止连点/连按 Enter。

**验收标准：**

- 提交后按钮显示“打开中…”并禁用。
- 加载期间重复提交只调用一次 `askSelected`。
- 成功后清空输入并打开 AI 抽屉。
- 加载失败时保留用户原输入，显示失败提示并可重试。
- 空输入仍不发送。

**可能文件：**

- `src/renderer/src/components/home/AiPromptBar.vue`
- `tests/components/aiPromptBar.test.js`

**规模：** Small。

## Task 2.4：选中文本问 AI 的打开反馈

**描述：** 用户点击选区浮层动作后，在浮层隐藏与 AI 抽屉准备好之间提供轻反馈。

**验收标准：**

- 点击后用户能感知 AI 正在打开。
- 成功后不出现重复提示。
- 失败时提示可重试。
- 选区浮层仍按原设计及时隐藏，不继续遮挡页面。
- 不为该反馈静态引入 AI 会话引擎。

**可能文件：**

- `src/renderer/src/utils/ai/useAiSelection.js`
- `src/renderer/src/components/ai/AiSelectionMenu.vue`
- 相关 AI 选择测试

**规模：** Small。

## Checkpoint：Phase 2

- 模拟慢加载和失败的测试通过。
- `npm run verify` 通过。
- `npm run smoke` 通过。
- 手动检查首次打开 AI、Ctrl+K、快捷键帮助、学生档案。
- 提交：`fix(ai): 补齐懒加载等待失败反馈`。

---

# Phase 3：键盘/ARIA 小修与演示数据反馈统一

## Task 3.1：修复设置页身份摘要 Enter 双触发

**描述：** 将自定义摘要行改为原生按钮语义，消除 `v-activate` 与 `@keydown.enter` 双触发。

**验收标准：**

- Enter 只展开/收起一次。
- Space 只展开/收起一次。
- 鼠标点击行为不变。
- 按现有视觉保持整张摘要卡外观。
- 具备 `aria-expanded` 与 `aria-controls`。
- 被控制表单区域有稳定 id。

**可能文件：**

- `src/renderer/src/views/Settings.vue`
- `tests/settingsProfileToggle.test.js`（新增或并入现有设置测试）

**规模：** Small。

## Task 3.2：侧栏分组补 ARIA 关联

**描述：** 侧栏可折叠分组标题与内容区域建立正确关系。

**验收标准：**

- 每个分组标题有稳定 `aria-controls`。
- 对应内容区域有匹配 id。
- `aria-expanded` 与实际展示状态一致。
- 侧栏导航有明确的导航 landmark/可访问名称。
- 视觉结构不变。

**可能文件：**

- `src/renderer/src/components/layout/AppSidebar.vue`
- `tests/brandMark.test.js` 或新增侧栏 a11y 测试

**规模：** Small。

## Task 3.3：启动骨架增加读屏状态

**描述：** 装饰骨架可继续视觉隐藏，但必须让读屏用户知道应用正在加载本地数据。

**验收标准：**

- 加载期间存在“正在加载本地数据…”状态文本。
- 状态区域使用 `role="status"` 或 `aria-live="polite"`。
- 数据就绪或失败后状态消失/切换为实际错误。
- 视觉设计不发生明显变化。

**可能文件：**

- `src/renderer/src/App.vue`
- `src/renderer/src/styles/tokens.css` 或相关样式（如需复用 `.sr-only`）
- 新增/更新 App 外壳测试

**规模：** XS-S。

## Task 3.4：统一演示数据生成/清除的 busy 与错误反馈

**描述：** 首页、命令面板、首次引导三处演示数据操作采用一致的取消、忙碌、成功、失败语义。

**验收标准：**

- 用户取消确认框时不报错、不提示失败。
- 真实生成/清除失败时显示可读错误。
- 操作期间防重复触发。
- busy 文案先绘制，再执行重计算。
- 成功后展示学生、班级、成绩或删除条数。
- 首次引导、首页、命令面板三处行为一致。
- 不改变 `generateDemoData` / `clearDemoData` 的数据语义。

**可能文件：**

- `src/renderer/src/views/Home.vue`
- `src/renderer/src/components/CommandPalette.vue`
- `src/renderer/src/components/startup/Onboarding.vue`
- 可新增仅负责交互编排的 demo action 辅助模块
- 相关首页、引导、命令面板测试

**规模：** Medium。

## Checkpoint：Phase 3

- 设置页键盘回归测试通过。
- 演示数据三处操作测试通过。
- `npm run verify` 通过。
- 提交：`fix(a11y): 修复折叠控件语义与演示数据反馈`。

---

# Phase 4：命令面板语义与内容跳转增强

## Task 4.1：将命令面板结果改为标准 combobox/listbox 交互

**描述：** 保持焦点在输入框，通过 `aria-activedescendant` 表达当前高亮结果。

**验收标准：**

- 输入框具备 `role="combobox"`、`aria-expanded`、`aria-controls`、`aria-activedescendant`。
- 结果列表具备 `role="listbox"`，结果项具备 `role="option"` 与唯一 id。
- 当前项具备 `aria-selected="true"`，其余项为 false。
- ↑/↓、Enter、Esc、鼠标点击行为保持现状。
- 当前项自动滚动到可见区域。
- 鼠标悬停与键盘高亮不互相打架。
- 无结果时状态清楚。

**可能文件：**

- `src/renderer/src/components/CommandPalette.vue`
- `tests/commandPaletteA11y.test.js`（新增）
- 现有命令面板测试

**规模：** Medium。

## Task 4.2：支持内容结果带关键词跳转

**描述：** 对已有关键词筛选能力的页面，从命令面板点击具体内容后自动带入查询条件；不支持详情的页面不假装直达。

**验收标准：**

- 先审计谈话、任务、政策、考勤、成绩等页面是否读取路由查询。
- 已支持筛选的页面跳到对应路由并带 `q` 或该页面既有查询参数。
- 目标页面初始化后能过滤/高亮相关记录。
- 暂不支持筛选或详情的内容仍跳转栏目，但结果 hint 不承诺“打开详情”。
- 学生结果继续打开全局档案抽屉。
- 不破坏最近访问、页面、操作命令的执行顺序。

**可能文件：**

- `src/renderer/src/components/CommandPalette.vue`
- 支持查询的目标视图（按审计结果逐个小改）
- 命令面板与相关视图测试

**规模：** Medium-Large，按页面拆小提交或在本批内分任务推进。

## Task 4.3：统一演示数据命令文案

**描述：** 消除“示例/演示”“清空/只删除 demo 数据”文案歧义。

**验收标准：**

- 统一用户可见术语，建议使用“演示数据”。
- “生成演示数据”明确会清空当前业务数据。
- “清除演示数据”明确只删除演示标记数据，不影响真实记录。
- 命令面板 hint、确认框、首页横幅、首次引导文案一致。

**可能文件：**

- `src/renderer/src/components/CommandPalette.vue`
- `src/renderer/src/views/Home.vue`
- `src/renderer/src/components/startup/Onboarding.vue`
- 文案守卫测试

**规模：** Small。

## Task 4.4：优化无结果出口

**描述：** 命令面板无结果时提供简短、可执行的下一步。

**验收标准：**

- 无结果文案说明可搜索姓名、拼音、科目、政策标题等。
- 可从无结果状态执行“新建任务”“记一次谈话”或“快捷键帮助”中的少量高频动作。
- 面板高度和信息密度不明显膨胀。
- 新增动作可键盘到达并符合 combobox 交互。

**可能文件：**

- `src/renderer/src/components/CommandPalette.vue`
- 命令面板测试

**规模：** Small。

## Checkpoint：Phase 4

- 键盘和读屏语义测试通过。
- 支持的内容跳转逐项手动验证。
- `npm run verify` 通过。
- `npm run smoke` 通过。
- 提交：`feat(command-palette): 完善键盘语义与内容跳转`。

---

# Phase 5：高风险操作反馈与首页信息层级

## Task 5.1：弱化真实数据场景下的首页演示数据入口

**描述：** 新用户仍能方便生成演示数据，但已有真实数据的老师不会把该入口误认为普通日常功能。

**验收标准：**

- 无学生数据时入口清楚可见。
- 已有真实学生数据时，入口弱化为次要按钮、下拉菜单项或“数据维护”入口。
- 首次引导与命令面板仍能找到该操作。
- 演示数据存在时，警告横幅和清除入口仍明确可见。
- 不删除该调试/体验功能。

**可能文件：**

- `src/renderer/src/views/Home.vue`
- 首页测试
- 文案测试

**规模：** Small-Medium。

## Task 5.2：建立高风险操作反馈审计清单并修复缺口

**描述：** 审计生成/清除演示数据、备份导出、恢复、批量修改、导入、AI 写入等操作的反馈完整性。

**验收标准：**

- 操作前说明影响范围。
- 操作中有 busy 或等价进度反馈。
- 成功后说明修改条数或结果。
- 失败后说明可读原因和下一步。
- 用户取消不显示失败。
- 不可撤销操作有明确确认。
- 只修复审计中确认的缺口，不重构业务流程。

**可能文件：**

- `src/renderer/src/views/Home.vue`
- `src/renderer/src/views/Attendance.vue`
- `src/renderer/src/views/Talks.vue`
- 备份/恢复/导入相关组件（按审计结果）
- 相关测试

**规模：** Medium，按确认的缺口分小步完成。

## Task 5.3：批量操作结果反馈抽查与补齐

**描述：** 重点检查考勤、谈话等已有批量流程，确保用户知道选了多少、成功改了多少、失败了多少。

**验收标准：**

- 批量入口显示已选数量。
- 提交期间防重复。
- 成功后展示处理条数。
- 部分失败或全部失败时给出可读结果。
- 完成后选择状态和底部浮条行为明确。

**可能文件：**

- `src/renderer/src/views/Attendance.vue`
- `src/renderer/src/views/Talks.vue`
- `src/renderer/src/components/batch/*`
- 批量操作测试

**规模：** Medium。

## Checkpoint：Phase 5

- 高风险操作和批量操作测试通过。
- 首页在空数据、演示数据、真实数据三种状态下手动检查。
- `npm run verify` 通过。
- 提交：`fix(ux): 统一高风险操作反馈并弱化演示入口`。

---

# Phase 6：窄屏弹层、卡片反馈与深色模式视觉打磨

## Task 6.1：校准 768px 下的命令面板与 AI 抽屉尺寸

**描述：** 避免弹层贴边、遮挡过重或内部按钮溢出。

**验收标准：**

- 命令面板宽度在 768px 下保持合理左右留白。
- AI 抽屉打开后仍能理解和参考背景页面，内部头部按钮不溢出。
- 弹窗按钮可换行但不被裁切。
- 1024/1440 下保持现有桌面视觉。

**可能文件：**

- `src/renderer/src/components/CommandPalette.vue`
- `src/renderer/src/components/ai/AiDock.vue`
- 相关样式与测试

**规模：** Small-Medium。

## Task 6.2：检查并收束全局卡片 hover 动效

**描述：** 基于实际渲染确认哪些卡片是可点击的，哪些只是信息容器，避免高密度页面过度上浮。

**验收标准：**

- 可点击卡片保留明确 hover/press 反馈。
- 纯展示卡片不做不必要位移。
- 不通过通配规则误伤业务容器。
- 减少不必要的长期 `will-change`。
- 减弱动效偏好下仍符合现有规则。

**可能文件：**

- `src/renderer/src/styles/layout.css`
- 受影响卡片组件（尽量只改样式选择器）
- CSS/视觉守卫测试

**规模：** Medium，需先渲染取证。

## Task 6.3：深色模式与弱提示文本复核

**描述：** 检查新增 loading/error/空态/窄屏入口在浅色和深色主题下的边界、文字和状态色。

**验收标准：**

- 正文与辅助文字满足项目契约的对比度要求。
- 新增状态不只依赖颜色区分。
- 深色主题下边框、遮罩、骨架和错误态清晰。
- 所有新增颜色优先使用已有 token。

**可能文件：**

- `src/renderer/src/styles/tokens.css`
- 新增加载/错误组件
- 现有对比度测试

**规模：** Small-Medium。

## Checkpoint：Phase 6

- 768、769、1024、1440 宽度视觉检查通过。
- 浅色/深色主题检查通过。
- `npm run verify` 通过。
- `npm run smoke` 通过。
- 提交：`polish(ui): 优化窄屏弹层与卡片反馈`。

---

# Phase 7：大数据列表体验基线

## Task 7.1：建立核心列表数据量基线

**描述：** 使用 240 名学生、8 个班级的演示数据，审计学生、成绩、任务、考勤等页面在筛选、切换、滚动、空态下的表现。

**验收标准：**

- 记录每页数据规模、渲染方式、分页/虚拟滚动/加载更多策略。
- 标记明显卡顿、滚动位置丢失、筛选空态误导或批量反馈不足。
- 没有证据时不为统一而统一组件。

**可能文件：**

- 可新增 `docs` 或测试说明（若项目已有文档惯例则跟随）
- 后续相关视图与测试

**规模：** Small audit。

## Task 7.2：按证据补齐列表分页/限量/虚拟滚动

**描述：** 只对审计确认存在性能问题的页面做策略优化。

**验收标准：**

- 大数据量下页面切换、筛选和滚动可接受。
- 每页策略与数据形态匹配：表格分页、时间轴限量、卡片加载更多或虚拟滚动。
- 不破坏现有打印、导出、批量选择和空态。
- 新增性能/行为测试或可重复的验证脚本。

**可能文件：**

- `src/renderer/src/views/Students.vue`
- `src/renderer/src/views/Scores.vue`
- `src/renderer/src/views/Tasks.vue`
- `src/renderer/src/views/Attendance.vue`
- `src/renderer/src/components/table/*`
- 相关测试

**规模：** Large，按页面拆成独立小步；每步保持可构建。

## Task 7.3：统一筛选空态与结果计数基线

**描述：** 区分“库中本来为空”和“当前筛选没有结果”，并让用户能一键清除筛选。

**验收标准：**

- 核心列表空态明确说明是无数据还是筛选无结果。
- 筛选无结果时展示当前条件和清除筛选动作。
- 有数据时显示合理的结果总数或限量提示。
- 复用现有 `EmptyState`，不另造空态体系。

**可能文件：**

- 核心列表视图
- `src/renderer/src/components/feedback/EmptyState.vue`（仅在确有必要时扩展）
- 空态测试

**规模：** Medium。

## Checkpoint：Phase 7

- 240 人演示数据下手动检查通过。
- 列表相关测试和完整验证通过。
- `npm run verify` 通过。
- 提交：`perf(lists): 补齐大数据列表体验基线`。

---

# Phase 8：设置页按用户任务拆分

## Task 8.1：先补设置页特征测试

**描述：** 在拆分 137KB 单文件前，固定现有用户路径和视觉分组，防止重构丢功能。

**验收标准：**

- 覆盖身份编辑、班级学期、界面锁、模型、联网、备份、授权、更新、反馈等主要入口。
- 固定三个顶部分类与 URL query 行为。
- 固定保存、重置、危险操作、搜索入口的关键行为。
- 测试先于拆分提交。

**可能文件：**

- `tests/settings*` 相关测试

**规模：** Medium。

## Task 8.2：抽离身份与班级学期区块

**描述：** 将第一类常用设置中的身份、班级、学期表单抽成独立组件，保持外层数据流不变。

**验收标准：**

- 页面视觉、字段、默认值、保存行为不变。
- 设置页 URL 定位仍可用。
- 身份摘要折叠修复仍生效。
- 拆分后 `Settings.vue` 明显变薄。

**可能文件：**

- `src/renderer/src/components/settings/*`
- `src/renderer/src/views/Settings.vue`
- 设置页测试

**规模：** Medium。

## Task 8.3：抽离界面锁、模型与联网区块

**描述：** 按用户任务拆分常用设置中的安全和 AI/网络相关区块。

**验收标准：**

- 不改锁屏安全语义。
- 不改模型目录、sha256、联网授权或 OCR 白名单。
- 原有开关、状态说明和降级策略不变。
- 设置搜索仍能找到这些项。

**可能文件：**

- `src/renderer/src/components/settings/*`
- `src/renderer/src/views/Settings.vue`
- 设置页测试

**规模：** Medium-Large，必要时再拆两个提交。

## Task 8.4：抽离数据与备份区块

**描述：** 抽离导入、导出、恢复、备份、数据体检等区块。

**验收标准：**

- 备份、恢复、导入预演、撤销、错误提示行为不变。
- 数据体检入口和结果不变。
- 不改变存储 schema。
- 危险操作确认与反馈保持完整。

**可能文件：**

- `src/renderer/src/components/settings/*`
- `src/renderer/src/views/Settings.vue`
- 备份/恢复相关测试

**规模：** Medium。

## Task 8.5：抽离授权、更新、反馈与应用信息区块

**描述：** 将关于类内容从主设置页剥离。

**验收标准：**

- 授权状态、试用、升级入口不变。
- 更新检查和更新弹窗接线不变。
- 反馈入口和应用信息文案不变。
- 版本隐藏入口行为不变。

**可能文件：**

- `src/renderer/src/components/settings/*`
- `src/renderer/src/views/Settings.vue`
- 设置页测试

**规模：** Medium。

## Checkpoint：Phase 8

- 所有设置特征测试通过。
- 三个设置分类逐项手动检查。
- `npm run verify` 通过。
- 提交：`refactor(settings): 按用户任务拆分设置区块`。

---

# Phase 9：最终全量验收与收尾

## Task 9.1：全量回归

**验收标准：**

- `npm run verify` 通过。
- `npm run smoke` 通过。
- 工作区无无关产物。
- `git status --short` 只显示预期改动；提交后工作区干净。
- `dist/`、`release/`、`.tmp-probe/` 未被跟踪。

## Task 9.2：用户路径手动验收

**路径：**

- 首次引导与演示数据生成/清除。
- 768/769/1024/1440 宽度下导航、命令面板、AI 抽屉。
- 首页 → 学生档案 → 命令面板搜索学生。
- 谈话、任务、考勤、成绩、设置的常用路径。
- 浅色/深色主题。
- 键盘 Tab、Enter、Space、Esc 与焦点归还。
- 断网或模拟异步加载失败时的错误态。

## Task 9.3：最终总结

- 汇总每个提交和改动范围。
- 列出验证命令与结果。
- 明确未做事项：版本号、安装包、后端/云同步、授权/IPC/CSP/OCR 等边界。

## Final Checkpoint

- 所有计划任务勾选完成。
- 所有批次已提交。
- 完整测试、构建、bundle 检查、Electron 冒烟通过。
- 向用户汇报最终结果后结束。

## 6. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 窄屏状态影响桌面侧栏 | 高 | 桌面偏好与移动抽屉状态分离；769px 回归测试 |
| 焦点管理与 Element Plus 弹层冲突 | 中 | 优先利用组件 opened/closed 时机；补键盘测试和冒烟 |
| 异步 loading 组件破坏拆包收益 | 中 | 保持重依赖 v-if/动态 import；更新 bundle 守卫 |
| 命令面板 ARIA 改造影响高效键盘流 | 中 | 保持焦点在输入框，使用 activedescendant；先补现有行为测试 |
| 内容跳转牵涉过多页面 | 中 | 只接入已支持查询的页面，其余保持栏目跳转 |
| 高风险操作审计范围膨胀 | 中 | 只修确认的反馈缺口，不改业务数据语义 |
| 设置页拆分引入回归 | 高 | 先补特征测试，按区块小步抽离 |
| 视觉调整变主观 | 中 | 以 DESIGN.md、768/深色/动效契约和实际渲染证据为准 |

## 7. 开放问题

当前没有阻塞实施的问题。默认采用以下决策：

- “示例数据”与“演示数据”在用户可见文案中统一为“演示数据”。
- 生产 Electron 主目标为 768px 最小窗口；480px 仅保证浏览器预览不出现入口消失。
- 导航抽屉使用模态遮罩；AI 抽屉继续保持非模态“边看边问”。
- 设置页拆分只移动结构，不改变业务规则。

---

# Phase 10：第二轮体验优化（v2.5.2 · 方向 C 定稿）

> 状态：**已确认，按批次实施中**。用户已选择方向 C（完整版），并明确要求日历格子圆角化。

## 10.0 本阶段目标与范围

本阶段不做“换皮式重做”，而是围绕初次使用、空间稳定、日历秩序、AI 等待确定性和整体视觉降噪，完成一轮可发布的体验升级。

### 已确认的产品决策

1. **侧边栏只允许手动置顶改变位置**：保留“置顶”，去掉“最近访问”自动抽取；点击普通导航项不再移动侧栏。
2. **最近访问不删除能力**：仍记录在 Ctrl+K 命令面板和 Alt+数字快捷跳转中，只是不再插进侧边栏。
3. **演示数据有统一入口**：首页固定一个“演示数据”管理块，始终展示状态和“生成演示数据 / 清除演示数据”两个动作。
4. **首页顶部保持干净**：只保留一行标题式日期、一句问候和每日一句；不放演示数据按钮。
5. **例行清单项随演示数据清理**：清除演示数据时恢复默认“学期事项模板”；生成演示数据时也显式写入默认模板。
6. **日历走安静、圆角方案**：格子更圆润，边框更淡，事件块采用浅底深字和左侧类别色条；今天只保留一个标识。
7. **任务页采用方向 C 的结构升级**：宽屏改为“左侧日历 + 右侧议程”，例行清单改为“学期事项模板”。
8. **首次生成演示数据后提供演练清单**：让新用户知道该看学生画像、本周安排、预警、AI 问答和工作总结，并能一键清除演示数据。
9. **AI 慢时必须说明当前阶段**：区分本机数据查询、模型首次加载、模型思考生成、失败回退。
10. **全局动效降噪**：普通信息卡片不再 hover 上浮、按下缩放，减少“界面一直在动”的不适感。

### 明确不做

- 不升级版本号、不打安装包、不重新发布。
- 不引入云同步、账号体系或后端服务。
- 不改授权、模型目录、sha256、OCR 白名单、CSP 或 IPC 信任边界。
- 不把 AI、demo、OCR 等重依赖改回首屏静态包。
- 不把设置页大拆分、所有删除动作撤销、长文草稿、批量操作撤销纳入本阶段；这些另立后续计划。
- 不提交 `dist/`、`release/`、`release-rebuild/`、`.tmp-probe/` 等产物。

## 10.1 设计原则

1. **位置稳定优先于“智能排序”**：只有用户明确置顶才改变侧栏结构。
2. **一个状态只在一个地方主动管理**：演示数据由首页管理块承担，顶部欢迎区不再塞动作。
3. **颜色只表达含义**：红/橙用于风险、逾期、危机；普通统计使用中性色或品牌浅底。
4. **日历先保证扫读**：减少方格线、饱和色块和重复“今天”标签。
5. **慢操作必须给阶段反馈**：用户需要知道是在查本机数据、加载模型，还是已经开始生成。
6. **破坏性操作先留后路**：生成演示数据会整体替换当前库，Electron 环境下先自动写入一份安全备份。
7. **沿用现有设计令牌**：优先使用 `--r-*`、`--line-*`、`--accent-soft`、`--text-*`、语义色和 130/200ms 动效，不另造风格体系。

---

## 批次 A：侧边栏稳定与分组记忆

### Task A1：侧边栏排序改为“置顶 + 固定分组”

**改动说明：**

新增只给侧边栏使用的分组函数，例如：

- `groupMenusForSidebar(groups, settings)`：输出“置顶”组 + 原始固定分组。
- 现有 `flattenMenusByNavigationPreference(...)` 保持“置顶 + 最近访问 + 其余项”，继续服务命令面板和 Alt+数字。

这样能避免为了侧边栏去改命令面板的最近访问能力。

**验收标准：**

- 侧边栏点击 `/tasks`、`/students` 后，不会新增“最近访问”组，普通项也不会跳到顶部。
- 手动点星号后，该入口进入“置顶”组；取消星号后回到原分组。
- 置顶组顺序按置顶时间排列，同组剩余项保持 registry 的固定顺序。
- Ctrl+K 空查询仍显示“最近访问”。
- Alt+数字和快捷键帮助仍沿用现有动态快捷项，不在本批改变。
- 置顶项不重复显示在原分组中。

**可能文件：**

- `src/renderer/src/utils/navigationPrefs.js`
- `src/renderer/src/components/layout/AppSidebar.vue`
- `tests/navigationPrefs.test.js`
- `tests/sidebarGroups.test.js`
- `tests/commandPaletteEnhancement.test.js`
- `tests/shortcutNavigation.test.js`

### Task A2：分组折叠状态可记忆，并保证当前页面所在组可见

**改动说明：**

侧边栏分组折叠不再只是组件内临时 `Set`，改用已有的 `useViewState('appSidebar', { collapsedGroups: [] })` 持久化用户手动折叠的分组名。

**验收标准：**

- 用户手动折叠/展开分组后，切换页面和重启应用仍保持该偏好。
- 通过 Ctrl+K 或通知跳到某个折叠分组中的页面时，该分组自动展开，避免当前页在侧栏里不可见。
- 自动展开只发生在路由切换后，不在普通 hover 或点击时触发。
- 窄屏抽屉打开/关闭不污染桌面端折叠偏好。
- 折叠态侧栏（68px）行为不回退。

**可能文件：**

- `src/renderer/src/components/layout/AppSidebar.vue`
- `src/renderer/src/utils/useViewState.js`（仅当需要补小工具时）
- `tests/sidebarAria.test.js`
- `tests/responsiveNav.test.js`

**批次提交建议：**`fix(nav): 保持侧边栏位置稳定并记忆分组状态`

---

## 批次 B：演示数据沙箱、安全备份与全局标识

### Task B1：演示数据生成/清理纳入“学期事项模板”

**改动说明：**

- `generateDemoData(store)` 写入一份深拷贝的 `ROUTINE_SEED` 到 `settings.taskRoutines`。
- `clearDemoData(store)` 在确实删除到 `source: 'demo'` 记录后，删除 `settings.taskRoutines`，让界面通过 `routinesOf` 回到默认模板。
- 同时清理本阶段新增的 `settings.demoGuide` / `settings.demoWorkspace` 引导状态。
- 确认文案明确说明“学期事项模板会恢复默认”。

**验收标准：**

- 生成演示数据后，任务页显示默认 13 项学期事项模板。
- 点击“生成本学期日程”后，生成的日程带 `source: 'demo'`，清除演示数据时会一起删除。
- 清除演示数据后，学生、业务记录、演示生成日程和用户自定义过的模板状态回到干净口径，任务页重新显示默认模板。
- `demoState` 的集合划分、生成器和清理器测试同步更新。
- 若库里已经没有任何 `source: 'demo'` 记录，不额外改动用户当前模板。

**可能文件：**

- `src/renderer/src/utils/demoState.js`
- `src/renderer/src/utils/demo.js`
- `src/renderer/src/utils/taskRoutines.js`
- `tests/demo.test.js`
- `tests/demoState.test.js`
- `tests/taskRoutines.test.js`

### Task B2：生成演示数据前自动安全备份

**改动说明：**

抽出可测试的演示数据准备流程，例如 `utils/demoWorkspaceFlow.js`：

1. 用户确认“整体替换当前数据”。
2. Electron 环境下先调用 `autoBackupFlow(store)`，把当前库写入既有自动备份目录。
3. 空库时自动备份返回 `skipped`，正常继续。
4. 备份成功后再动态加载并执行 demo 生成器。
5. 备份失败时弹出第二次确认：告诉用户备份失败原因，让用户选择“仍要继续”或“取消”。
6. 浏览器预览环境不自动触发下载，只在确认文案中说明正式桌面版会自动备份。

**验收标准：**

- 有真实数据时，生成演示数据前会产生一份安全备份。
- 备份成功提示不打断流程，可在生成成功消息中说明“已先备份”。
- 备份失败不会静默继续，必须二次确认。
- 用户取消任一步确认时，不写入任何演示数据。
- demo 生成器仍保持点击时动态加载，不增加首屏包体。

**可能文件：**

- `src/renderer/src/utils/demoWorkspaceFlow.js`（新增）
- `src/renderer/src/views/Home.vue`
- `src/renderer/src/components/home/DemoWorkspaceCard.vue`（新增）
- `tests/demo.test.js`
- `tests/demoActionFeedback.test.js`
- 新增 `tests/demoWorkspaceFlow.test.js`

### Task B3：首页固定“演示数据”管理块

**改动说明：**

新增独立组件 `DemoWorkspaceCard.vue`，在首页固定展示，替换当前顶部条件按钮和黄色 warning 横幅。

**无演示数据状态：**

- 标题：`演示数据`
- 状态：`当前为正式工作区，没有演示数据。`
- 主按钮：`生成演示数据快速体验`
- 清除按钮禁用，并说明“当前没有可清除的演示数据”。

**有演示数据状态：**

- 状态：`当前包含演示数据，统计和问答可能包含演示记录。`
- 生成按钮仍可点，但确认框明确会整体替换当前库并先备份。
- 清除按钮启用。
- 提供“查看演练清单”的定位动作。

**验收标准：**

- 无论有没有学生数据，管理块都固定显示。
- 生成、清除过程中有 loading，防止重复点击。
- 成功、失败、取消均有明确反馈。
- 顶部欢迎区不再出现演示数据按钮或警告横幅。
- 首次引导、Ctrl+K 中的演示数据入口继续可用。

**可能文件：**

- `src/renderer/src/components/home/DemoWorkspaceCard.vue`
- `src/renderer/src/views/Home.vue`
- `tests/homeDemoEntry.test.js`（从旧的“只在空库显示”改写为固定管理块）
- `tests/demoWording.test.js`
- `tests/demoActionFeedback.test.js`

### Task B4：顶栏增加低调“演示”全局角标

**改动说明：**

当 `hasDemoData(store)` 为真时，在顶栏 TrialBadge 附近显示一枚小型 pill：`演示`。点击回到首页的演示数据管理块。

**验收标准：**

- 演示数据存在时，所有页面都能看到统一提示。
- 清除演示数据后角标立即消失。
- 角标使用浅黄/警告柔色，但不使用强警告红，不与通知铃铛争抢注意力。
- 有可读的 aria-label，例如“当前包含演示数据，前往管理”。
- 768px 窄屏下不挤压面包屑和通知按钮。

**可能文件：**

- `src/renderer/src/components/layout/AppHeader.vue`
- `src/renderer/src/styles/layout.css`
- `tests/appShellStatus.test.js`
- 新增或扩展 `tests/demoGlobalIndicator.test.js`

**批次提交建议：**`feat(demo): 统一演示数据管理并增加安全备份`

---

## 批次 C：首页轻量化与首次演练路径

### Task C1：首页顶部改为轻量标题区

**目标结构：**

```text
10月18日 · 周六
下午好，孔老师
每天进步一点点，先把最重要的一件事完成。
```

**改动说明：**

- 删除 76px 日期方块。
- 日期使用一行 18–20px、字重 600–700 的标题式文字。
- 问候作为第二行，名称为空时使用“今天也辛苦了”。
- 每日一句降为第三行辅助文字，作者使用更轻的灰色。
- 顶部区域不再使用重边框和卡片阴影，可保留轻量留白；演示按钮移出。

**验收标准：**

- 日期格式为 `M月D日 · 周X`，例如 `10月18日 · 周六`。
- 深浅色主题下层级清楚，不出现日期方块和按钮拥挤。
- 768px、1024px、1366px 下均不换行成多行碎片。
- 每日一句不抢占 KPI 和待办的视觉焦点。

**可能文件：**

- `src/renderer/src/views/Home.vue`
- `tests/brief.test.js`
- `tests/quotes.test.js`

### Task C2：首次空状态改成两条明确路径

**改动说明：**

无学生档案时，首页空状态明确提供：

1. `导入正式名单`：主路径，进入现有导入向导。
2. `先用演示数据快速体验`：滚动/定位到演示数据管理块。

保留“填学校与班级、下载模板、导入名单”的三步说明，但降低视觉权重，避免初次进入时只有三个同权重按钮。

**验收标准：**

- 新用户能一眼区分“正式使用”和“先体验”。
- 导入模板和导入向导行为不回退。
- 空库、正式有数据、演示数据三种首页状态互不混淆。

**可能文件：**

- `src/renderer/src/views/Home.vue`
- `src/renderer/src/components/home/DemoWorkspaceCard.vue`
- `tests/onboardingFlow.test.js`

### Task C3：生成演示数据后显示可关闭的演练清单

**改动说明：**

新增 `DemoTourChecklist.vue`，当演示数据存在时显示一组 2 分钟体验项：

1. 查看一名学生的完整画像。
2. 查看本周任务和学期安排。
3. 查看学业预警。
4. 问 AI：`本月哪些学生需要重点关注？`
5. 生成一份工作总结。
6. 看完后清除演示数据。

完成状态写入 `settings.demoGuide.steps`；点击条目时自动勾选并跳转。用户可手动关闭，关闭状态写入同一设置；清除演示数据时重置。

**AI 示例问题：**

- `/ai` 页面支持一次性读取 `?ask=...`，进入后自动发送一次，并用 `router.replace` 清掉查询参数。
- 仅在路由实际携带 `ask` 时触发，不在普通进入 AI 页时自动提问。

**验收标准：**

- 生成演示数据后清单出现；清除后消失。
- 点击每个条目都能到对应页面或打开对应面板，并记录完成状态。
- 已完成项可再次点击，不强制锁定。
- 窄屏时清单不遮挡 KPI 和待办。
- AI 未安装模型时，示例问题仍能得到现有规则/兜底回答，不报错。

**可能文件：**

- `src/renderer/src/components/home/DemoTourChecklist.vue`（新增）
- `src/renderer/src/views/Home.vue`
- `src/renderer/src/views/Ai.vue`
- `src/renderer/src/components/ai/AiChatPanel.vue`
- `tests/onboardingFlow.test.js`
- 新增 `tests/demoTourChecklist.test.js`

### Task C4：首页 KPI 与快捷入口降噪

**改动说明：**

- 逾期未办：只有数量大于 0 才使用危险色；为 0 时用中性色。
- 心理危机：只有数量大于 0 才使用危险色；为 0 时用中性色。
- 在办任务、重点学生、本月谈话使用品牌浅底或中性图标，不使用多色彩蛋式配色。
- KPI hover 只改变边框/背景，不上浮。
- 快捷操作保留 4 个，但视觉上区分主操作与普通操作。

**验收标准：**

- 普通统计不再看起来全是警报。
- 红/橙只出现在真实风险和逾期上。
- 数字、标签、副文案在浅色/深色下对比度达标。

**可能文件：**

- `src/renderer/src/utils/useDashboard.js`
- `src/renderer/src/views/Home.vue`
- `tests/useDashboard.test.js`
- `tests/themeContrast.test.js`

**批次提交建议：**`polish(home): 轻量化首页并补演示演练路径`

---

## 批次 D：AI 等待阶段反馈与重试

### Task D1：新增等待状态文案纯函数

**改动说明：**

新增 `utils/ai/waitingStatus.js`，统一计算等待气泡文案、状态和是否为慢响应：

输入：`{ busy, waitPhase, llmState, noModel, elapsedMs }`。

建议映射：

| 条件 | 文案 |
| --- | --- |
| `busy` 且本地规则阶段 | `正在查找本机数据…` |
| 模型阶段 + `llmState === 'loading'` | `本地模型正在首次加载，请稍等…` |
| 模型加载超过 15 秒 | `首次加载可能需要几十秒，请继续等待…` |
| 模型阶段 + `ready/generating` | `本地模型正在思考回复，请稍等…` |
| 模型失败但仍可回退规则答案 | `本地模型暂时不可用，正在改用本机数据回答…` |
| 未安装模型 | `正在查找本机数据…`，不误报模型加载 |

**验收标准：**

- 纯函数覆盖规则查询、模型加载、慢加载、生成、失败、无模型六类状态。
- 不把普通规则查询说成模型加载。
- 文案可被 `role="status"` / `aria-live="polite"` 播报。

**可能文件：**

- `src/renderer/src/utils/ai/waitingStatus.js`（新增）
- 新增 `tests/aiWaitingStatus.test.js`

### Task D2：chatSession 暴露本轮等待阶段

**改动说明：**

- 新增模块级 `waitPhase`，取值如 `idle | 'local-data' | 'model'`。
- `sendMessage` 开始并设置 busy 时进入 `local-data`。
- 确认真的进入模型兜底分支前置为 `model`；无模型短路时保持 `local-data`。
- finally 中恢复 `idle`。
- 保留现有 `llmState`、`generating`、`stopGenerating()` 语义。

**验收标准：**

- 规则答案等待期间显示本机数据查询。
- 模型加载/生成期间显示对应模型文案。
- 停止、取消、异常后等待状态和 busy 都能复位。
- 现有 AI 回归、停止生成、模型档位测试不回退。

**可能文件：**

- `src/renderer/src/utils/ai/chatSession.js`
- `tests/ai-regression.test.js`
- `tests/stopGeneration.test.js`
- `tests/modelQuery.test.js`

### Task D3：等待气泡显示文字、慢提示和重试出口

**改动说明：**

`AiChatPanel.vue` 的等待气泡从“只有三个点”改为“状态文字 + 克制三点动画”；15 秒后切换慢提示。

- 等待气泡使用 `role="status"` 和 `aria-live="polite"`。
- 保留现有“停止”按钮；模型加载和生成阶段都可停止。
- 若意外错误生成可重试消息，消息操作区显示“重试”，点击用原问题重新发送。
- 未安装模型时，等待结束后的现有模型设置出口继续保留。

**验收标准：**

- 用户能明确看到“正在加载/正在思考/正在查本机数据”。
- 慢加载时不只有动画，有文字解释。
- 失败后可重试，不要求用户重新输入原问题。
- 紧凑 AI 抽屉和整页 AI 面板均显示正常。

**可能文件：**

- `src/renderer/src/components/ai/AiChatPanel.vue`
- `src/renderer/src/utils/ai/chatSession.js`
- `tests/aiLayout.test.js`
- `tests/aiDockBus.test.js`
- 新增或扩展 AI 面板源码守卫测试

**批次提交建议：**`fix(ai): 补充模型加载与生成阶段等待反馈`

---

## 批次 E：圆角安静日历

### Task E1：日历网格返回可见事件与折叠数量

**改动说明：**

扩展 `calendarGrid.js` 的单元格数据：

- 保留 `events` 为完整事件数组，供当日详情和测试使用。
- 新增 `visibleEvents` 与 `hiddenCount`。
- 月视图每格最多显示 2 条，超过显示 `+N`。
- 周视图每格建议最多显示 4 条，超出也显示 `+N`，单元格内部不再把整页撑高。

**验收标准：**

- 月视图第 3 条及以后折叠为 `+N`。
- 周视图可显示更多，但同样有明确溢出提示。
- `+N` 点击等同点击该日期：宽屏选中日期，窄屏打开当日安排。
- 跨多日日程、逾期未完成备忘的现有口径不变。

**可能文件：**

- `src/renderer/src/utils/calendarGrid.js`
- `tests/calendarGrid.test.js`
- `tests/scheduleGrid.test.js`

### Task E2：日历视觉安静化与圆角化

**视觉方向：**

- 网格 gap 从 3px 增至 6–8px。
- 月视图格子圆角约 14px，周视图约 16px。
- 格子边框改为极淡 `var(--line-2)`，或使用浅底无重边框。
- 周末只使用非常浅的底色，不做强灰块。
- hover 仅轻微改变背景/边框，不 `translateY`，不加重阴影。
- 今天只保留圆形日期底；删除额外“今天”标签和顶部粗色条。
- 选中日期使用一圈低调品牌描边。
- 其他月份补白仍不可点。

**事件块配色：**

- 统一为浅底、深色文字、左侧 3px 类别色条。
- 假期/放假：危险柔底 + 危险文字。
- 考试：警告柔底 + 警告文字。
- 班会/学校活动：信息柔底 + 信息文字。
- 其他：中性柔底 + 中性文字。
- 备忘沿用左边框优先级色，完成后降低透明度并加删除线。
- 新增低调图例：`假期 / 考试 / 活动 / 备忘`。

**验收标准：**

- 添加多个日程后仍是有秩序的浅色列表，而不是多块高饱和色贴纸。
- 月视图、周视图、浅色、深色下文字均清晰。
- 今天只有一个视觉标识。
- 圆角和 gap 在 768px、1024px、1366px 下不显拥挤。

**可能文件：**

- `src/renderer/src/views/Tasks.vue`
- `src/renderer/src/styles/tokens.css`（仅当现有令牌不足以表达事件色时补充语义别名）
- `tests/tasksView.test.js`
- `tests/themeContrast.test.js`

**批次提交建议：**`polish(tasks): 圆角安静化日历视觉`

---

## 批次 F：日历 + 议程布局与学期事项模板

### Task F1：新增任务议程纯函数

**改动说明：**

新增 `utils/taskAgenda.js`，根据选中日期、日程、备忘录和分类筛选输出右侧议程：

- `selectedDay`：选中当天日程和当天到期/逾期备忘。
- `nextSevenDays`：选中日期之后 7 天内事项。
- `later`：7 天后的近期事项，可限量。
- `unscheduled`：未安排日期的日程。
- 每个事项保留可编辑所需的原记录 id、类别、时间、完成状态。

**验收标准：**

- 议程与日历使用同一批 `store.node` / `store.tasks`，口径一致。
- 分类筛选同时影响日历和议程。
- 跨日日程、无日期日程、逾期备忘分类正确。
- 纯函数覆盖空数据、全天/跨日、备忘逾期和筛选场景。

**可能文件：**

- `src/renderer/src/utils/taskAgenda.js`（新增）
- 新增 `tests/taskAgenda.test.js`

### Task F2：宽屏改成“左日历 + 右议程”

**布局：**

- ≥1024px：左列弹性日历，右列 340–360px 议程。
- <1024px：日历在上，议程在下。
- ≤768px：保留现有“点击日期弹出当日安排”的对话框；宽屏点击日期则只更新右侧议程，不弹窗。

**交互：**

- 默认选中今天。
- 点击“回到今天”同时重置日历光标和议程选中日期。
- 右侧议程顶部显示选中日期、事项数量和“在这天新建日程 / 新建备忘”。
- “未来 7 天”按日期分组。
- 全部日程放入同卡的“查看全部”折叠区域，避免页面默认状态过长。
- 每个议程项仍可编辑、删除，删除继续走现有 `useCrud` 撤销和日志能力。

**验收标准：**

- 日历和议程点击联动，弹窗仅在窄屏出现。
- 新增、编辑、删除日程/备忘后，日历与议程同时更新。
- 键盘 Tab 能选中日期格，Enter 打开日期详情或更新议程。
- 窄屏不丢失当日弹窗中的两个新建入口。
- 周/月视图切换、前后翻页、回到今天均不回退。

**可能文件：**

- `src/renderer/src/views/Tasks.vue`
- `src/renderer/src/utils/taskAgenda.js`
- `tests/tasksView.test.js`
- `tests/schedule.test.js`
- `tests/responsiveNav.test.js`

### Task F3：“例行清单”升级为“学期事项模板”

**文案与状态：**

- 卡片标题：`学期事项模板`
- 说明：`这些是每学期常见事项，可一键排进日历；修改模板不会影响已经生成的日程。`
- “新增一环”改为“新增一项”。
- 每项标记：`默认模板` 或 `自定义`。
- 根据当前学期日期和日历已有事项标记：`已排期`、`待排期`、`不在本学期`。
- 空状态仍提供“恢复默认模板”。

**验收标准：**

- 用户能理解这是“模板”，不是已经发生的清单记录。
- 已生成、未生成、不在本学期的状态清楚。
- 重复点击“生成本学期日程”仍跳过同名同日事项。
- 移除模板项继续提示“已经生成到日历里的日程不受影响”。
- 清除演示数据后模板恢复默认。

**可能文件：**

- `src/renderer/src/views/Tasks.vue`
- `src/renderer/src/utils/taskRoutines.js`
- `tests/taskRoutines.test.js`
- `tests/tasksView.test.js`

**批次提交建议：**`feat(tasks): 新增日历议程视图并重命名学期事项模板`

---

## 批次 G：全局动效与视觉一致性收口

### Task G1：移除普通卡片的默认位移和按压缩放

**改动说明：**

- 删除或收窄全局 `.app-main .el-card:hover { transform: translateY(...) }`。
- 删除普通卡片 `:active scale(...)` 的广选择器。
- 按钮保留轻量按压缩放；真正的卡片按钮只做背景/边框反馈。
- 首页 KPI、日历格、列表行不再 hover 上浮。
- 页面切换从大幅位移缩放置入淡入/小幅位移，建议最大位移不超过 6–8px。

**验收标准：**

- 鼠标划过普通信息卡时页面不再跳动。
- 只有按钮、开关、可执行菜单项保留明确按压反馈。
- 不影响抽屉、弹窗、下拉层现有层级和过渡。
- `prefers-reduced-motion` 下仍立即响应。

**可能文件：**

- `src/renderer/src/styles/layout.css`
- `src/renderer/src/styles/tokens.css`
- `src/renderer/src/views/Home.vue`
- `src/renderer/src/views/Tasks.vue`
- 新增或扩展 `tests/printAndTheme.test.js`、源码守卫测试

### Task G2：深浅色、窄屏和触控回归

**检查范围：**

- 768px、1024px、1366px、1440px。
- 浅色/深色主题。
- 首页、任务页、AI 整页、AI 抽屉、Ctrl+K。
- 顶栏“演示”角标、面包屑、通知铃铛在窄屏下不拥挤。
- 日历事件块、KPI、议程、模板状态的对比度。

**验收标准：**

- 无边框消失、文字低对比、状态色误用。
- 触控目标不小于既有 44px 规范。
- 弹层和抽屉滚动不穿透。
- 控制台无 Vue 组件解析错误或未注册图标错误。

**批次提交建议：**`polish(ui): 降低全局动效噪音并统一视觉反馈`

---

## 批次 H：完整验收与发布前检查

### H1：自动化门禁

每个批次结束均运行对应聚焦测试；批次 H 必须完整运行：

1. `npm run verify`
2. `npm run smoke`
3. 检查 `git status`，确认无 `dist/`、`release/`、`.tmp-probe/` 等产物。

### H2：人工场景走查

**全新用户：**

- 第一次进入无数据首页。
- 能清楚看到“正式导入”和“演示体验”两条路。
- 生成演示数据前自动备份路径可理解。
- 生成后演练清单出现。

**演示工作区：**

- 首页 KPI、任务、预警、谈话数据合理。
- 顶栏“演示”角标全程可见。
- 日历中有多项日程但不显乱。
- 学期事项模板状态清楚。
- AI 示例问题在无模型/有模型下都有可理解反馈。

**清除演示数据：**

- 学生、记录、演示日程、模板引导状态全部回到干净状态。
- 顶栏角标消失。
- 首页回到新用户状态。

**AI：**

- 规则查询：显示“正在查找本机数据…"。
- 首次模型加载：显示加载文案，15 秒后显示慢提示。
- 模型生成：显示思考文案，可停止。
- 模型失败：能回退或提供重试。

**任务页：**

- 周视图默认正常。
- 月视图 `+N` 正常。
- 宽屏议程联动，窄屏弹窗联动。
- 新建、编辑、删除、筛选、回到今天、生成模板日程均正常。

### H3：提交节奏

- A–G 各自通过测试和冒烟后单独提交。
- H 不把多个批次合并成大提交。
- 若测试失败且短时间无法安全修复，暂停并汇报，不绕开测试。

## 10.9 实施顺序总览

1. **A：侧边栏稳定与分组记忆**。
2. **B：演示数据沙箱、安全备份与全局标识**。
3. **C：首页轻量化与首次演练路径**。
4. **D：AI 等待阶段反馈与重试**。
5. **E：圆角安静日历**。
6. **F：日历 + 议程布局与学期事项模板**。
7. **G：全局动效与视觉一致性收口**。
8. **H：完整 verify / smoke / 人工走查与分批提交**。

## 10.10 确认口径

确认后即按 A→H 顺序逐批实施：

- 每批先补失败测试或源码守卫，再实现。
- 每批结束运行聚焦测试、完整 `npm run verify`，涉及外壳/弹层/AI/导航时运行 `npm run smoke`。
- 每批通过后单独提交，再继续下一批。
- 除非遇到数据语义、授权、模型/IPC 信任边界或真实产品歧义，否则全部批次完成后才停止。