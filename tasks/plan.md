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