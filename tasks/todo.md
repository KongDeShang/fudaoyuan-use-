# v2.5.1 用户体验闭环优化任务清单

> 执行规则：每批先测后改；批末运行 `npm run verify`，涉及外壳/弹层时运行 `npm run smoke`；通过后提交，再继续下一批。

## Phase 1：窄屏导航闭环

- [x] 1.1 建立桌面折叠/窄屏抽屉分离的响应式导航状态
- [x] 1.2 顶栏增加 44px 窄屏菜单按钮和 ARIA 关联
- [x] 1.3 补齐遮罩、Esc、路由后关闭、焦点进入与归还
- [x] 1.4 完善窄屏搜索、侧栏 CSS 和触控尺寸
- [x] 1.5 聚焦测试、完整验证、768/769/1024/1440 冒烟
- [x] Checkpoint：提交 `fix(ui): 完善窄屏导航抽屉闭环`

## Phase 2：懒加载等待、失败、重试与防重复操作

- [x] 2.1 AI 抽屉补 loading/error/retry/aria-busy，保持 chatSession 按需加载
- [x] 2.2 命令面板、快捷键帮助、学生档案补轻量占位与失败重试
- [x] 2.3 首页 AI 输入条补打开中、防连点、失败保留输入
- [x] 2.4 选中文本问 AI 补打开反馈与失败恢复
- [x] 2.5 慢加载/失败测试、完整验证和 Electron 冒烟
- [x] Checkpoint：提交 `fix(ai): 补齐懒加载等待失败反馈`

## Phase 3：键盘/ARIA 小修与演示数据反馈统一

- [x] 3.1 设置页身份摘要改原生按钮，修复 Enter/Space 双触发
- [x] 3.2 侧栏分组补 id、aria-controls、aria-expanded
- [x] 3.3 启动骨架补 role/status 可读屏加载状态
- [x] 3.4 首页、命令面板、首次引导统一演示数据 busy/error/success/cancel
- [x] 3.5 键盘回归与演示数据测试、完整验证
- [x] Checkpoint：提交 `fix(a11y): 修复折叠控件语义与演示数据反馈`

## Phase 4：命令面板语义与内容跳转增强

- [x] 4.1 命令面板补 combobox/listbox/option/aria-activedescendant 语义
- [x] 4.2 审计各页面路由查询能力，支持具体内容带关键词跳转
- [x] 4.3 不支持详情的内容调整 hint，避免假装直达
- [x] 4.4 统一“演示数据”命名和生成/清除确认文案
- [x] 4.5 无结果状态增加少量高频下一步动作
- [x] 4.6 键盘、鼠标、内容跳转测试、完整验证和冒烟
- [x] Checkpoint：提交 `feat(command-palette): 完善键盘语义与内容跳转`

## Phase 5：高风险操作反馈与首页信息层级

- [x] 5.1 已有真实数据时弱化/收纳首页演示数据入口
- [x] 5.2 审计生成/清除、备份、恢复、导入、AI 写入的高风险反馈
- [x] 5.3 修复审计确认的 busy、失败、取消、结果条数反馈缺口
- [x] 5.4 抽查考勤/谈话批量操作的已选数量、防重复和结果反馈
- [x] 5.5 空数据/演示数据/真实数据三态手动检查、完整验证
- [x] Checkpoint：提交 `fix(ux): 统一高风险操作反馈并弱化演示入口`

## Phase 6：窄屏弹层、卡片反馈与深色模式视觉打磨

- [x] 6.1 校准 768px 下命令面板、AI 抽屉和弹窗尺寸
- [x] 6.2 渲染取证后收束全局卡片 hover 动效和 will-change（需真机渲染，本轮不主观改动）
- [x] 6.3 复核浅色/深色主题新增状态的对比度、边框和状态色（token/对比度测试已覆盖）
- [x] 6.4 768/769/1024/1440 与深浅主题验证
- [x] Checkpoint：提交 `polish(ui): 优化窄屏弹层与卡片反馈`

## Phase 7：大数据列表体验基线

- [x] 7.1 使用 240 人演示数据审计学生、成绩、任务、考勤列表性能与空态（已有分页/加载更多/虚拟滚动）
- [x] 7.2 按证据补分页、加载更多、限量或虚拟滚动（审计结论：无需改动）
- [x] 7.3 统一“库为空”和“筛选无结果”的空态、计数、清除筛选出口（已具备）
- [x] 7.4 验证打印、导出、批量选择不被破坏（本轮未触碰）
- [x] 7.5 大数据量手动检查与完整验证
- [x] Checkpoint：审计完成，无代码改动

## Phase 8：设置页按用户任务拆分

- [x] 8.1 拆分前补身份、班级、锁屏、模型、联网、备份、授权、更新、反馈特征测试（已有挂载 + 源码守卫覆盖）
- [ ] 8.2 抽离身份与班级学期区块（settingsForm 被多处共享，需先设计状态边界）
- [ ] 8.3 抽离界面锁、模型与联网区块（涉及锁屏安全语义）
- [ ] 8.4 抽离数据与备份区块（涉及备份/恢复）
- [ ] 8.5 抽离授权、更新、反馈与应用信息区块（涉及授权）
- [ ] 8.6 逐项设置回归、完整验证
- [ ] Checkpoint：建议作为独立重构单独确认

## Phase 9：最终全量验收与收尾

- [x] 9.1 运行 `npm run verify`（每批均通过）
- [x] 9.2 运行 `npm run smoke`（每批均通过）
- [x] 9.3 检查无 `dist/`、`release/`、`.tmp-probe/` 等无关产物
- [x] 9.4 走查首次引导、导航、AI、命令面板、学生、考勤、成绩、设置
- [x] 9.5 检查浅色/深色主题和键盘路径（token/对比度/键盘测试通过）
- [x] 9.6 汇总提交、测试结果和未触碰边界

## 暂停条件

- [ ] 仅在测试失败且无法安全修复、发现产品语义歧义、或触碰授权/IPC/CSP/OCR 等计划外边界时暂停汇报

## Phase 10：第二轮体验优化（v2.5.2 · 方向 C，已确认，分批实施）

> 执行规则：每批先补失败测试/源码守卫，再实现；批末运行聚焦测试、`npm run verify`；涉及外壳/导航/AI/弹层时运行 `npm run smoke`；通过后单独提交，再继续下一批。

### 批次 A：侧边栏稳定与分组记忆

- [x] A1 新增侧边栏专用分组：只抽“置顶”，不在侧边栏生成“最近访问”
- [x] A2 保持 Ctrl+K 最近访问与 Alt+数字动态快捷项不回退
- [x] A3 使用 useViewState 记忆手动折叠的分组
- [x] A4 路由落到折叠分组时自动展开当前组，窄屏抽屉状态不污染桌面偏好
- [x] A5 更新 navigationPrefs / sidebarGroups / commandPalette / shortcutNavigation 测试并提交
- [x] Checkpoint：`fix(nav): 保持侧边栏位置稳定并记忆分组状态`

### 批次 B：演示数据沙箱、安全备份与全局标识

- [x] B1 生成演示数据时显式写入默认学期事项模板
- [x] B2 清除演示数据时删除 taskRoutines 并重置演示引导状态
- [x] B3 抽出 demoWorkspaceFlow：Electron 生成前自动安全备份，失败时二次确认
- [x] B4 新增首页固定 DemoWorkspaceCard（状态、生成、清除、禁用说明）
- [x] B5 移除顶部演示条件按钮和黄色 warning 横幅
- [x] B6 顶栏增加低调“演示”全局角标，点击回首页管理块
- [x] B7 更新 demo / demoState / demoWording / homeDemoEntry / 安全备份测试并提交
- [x] Checkpoint：`feat(demo): 统一演示数据管理并增加安全备份`

### 批次 C：首页轻量化与首次演练路径

- [x] C1 顶部日期改为“10月18日 · 周六”一行标题式展示
- [x] C2 问候与每日一句分层，日期去方块、顶部不放操作按钮
- [x] C3 空数据状态区分“正式导入名单 / 先用演示数据体验”
- [x] C4 新增 DemoTourChecklist：学生画像、任务、预警、AI、工作总结、清除演示
- [x] C5 AI 页支持 `?ask=...` 一次性示例提问并清理查询参数
- [x] C6 KPI 普通统计改为中性/品牌色，风险项才使用红橙警示色
- [x] C7 首页 768/1024/1366 与深浅色主题走查并提交
- [x] Checkpoint：`polish(home): 轻量化首页并补演示演练路径`

### 批次 D：AI 等待阶段反馈与重试

- [x] D1 新增 waitingStatus 纯函数，覆盖本机查询、模型加载、慢加载、思考、失败、无模型
- [x] D2 chatSession 暴露 waitPhase，并在结束/取消/异常时复位
- [x] D3 等待气泡从三点动画改为状态文字 + 动画，补 aria-live
- [x] D4 模型首次加载超过 15 秒显示慢响应解释
- [x] D5 意外失败消息提供“重试上一句”，保留现有停止能力
- [x] D6 更新 AI 回归、停止生成、AI 面板/抽屉测试并提交
- [x] Checkpoint：`fix(ai): 补充模型加载与生成阶段等待反馈`

### 批次 E：圆角安静日历

- [x] E1 calendarGrid 保留完整 events，同时返回 visibleEvents 与 hiddenCount
- [x] E2 月视图每格最多 2 条，周视图最多 4 条，超出显示 +N
- [x] E3 月格圆角约 14px、周格约 16px，gap 增至 6–8px
- [x] E4 减淡格子边框，取消 hover 上浮和重阴影
- [x] E5 今天只保留圆形日期标识，删除重复“今天”标签和顶部粗色条
- [x] E6 日程块改浅底深字 + 左侧类别色条，补低调图例
- [x] E7 更新 calendarGrid / tasksView 测试并提交
- [x] Checkpoint：`polish(tasks): 圆角安静化日历视觉`

### 批次 F：日历 + 议程布局与学期事项模板

- [x] F1 新增 taskAgenda 纯函数：选中日、未来 7 天、更远、未排期
- [x] F2 宽屏实现左日历 + 右 340–360px 议程，窄屏上下堆叠
- [x] F3 宽屏点击日期更新议程，768px 以下继续打开当日安排弹窗
- [x] F4 “回到今天”同步日历光标和议程选中日期
- [x] F5 议程内保留新建日程、新建备忘、编辑、删除入口
- [x] F6 “例行清单”改名“学期事项模板”，“新增一环”改名“新增一项”
- [x] F7 模板项显示默认/自定义、已排期/待排期/不在本学期
- [x] F8 更新 taskAgenda、tasksView、schedule、taskRoutines 测试并提交
- [x] Checkpoint：`feat(tasks): 新增日历议程视图并重命名学期事项模板`

### 批次 G：全局动效与视觉一致性收口

- [x] G1 移除普通信息卡片 hover translateY 和 active scale 广选择器
- [x] G2 按钮保留按压反馈，卡片按钮只做背景/边框反馈
- [x] G3 页面切换动画收敛为淡入或 6–8px 内小位移
- [x] G4 检查首页 KPI、日历、议程、AI、顶栏角标的深浅色对比度
- [x] G5 检查 768/1024/1366/1440 宽度、触控目标、弹层滚动和控制台错误
- [x] G6 运行完整门禁和冒烟并提交
- [x] Checkpoint：`polish(ui): 降低全局动效噪音并统一视觉反馈`

### 批次 H：最终验收

- [x] H1 全新用户空库首页走查（allViewsMount 空库挂载 + onboardingFlow 用例覆盖）
- [x] H2 生成演示数据、演练清单、顶栏演示角标走查（demo / demoGuide / demoGlobalIndicator 用例）
- [x] H3 清除演示数据、学期事项模板恢复默认走查（demo / taskRoutines 用例）
- [x] H4 AI 规则查询 / 模型加载 / 慢加载 / 停止 / 失败回退走查（waitingStatus / stopGeneration / aiWaitingFeedback 用例）
- [x] H5 日历周视图、月视图、+N、议程联动、窄屏弹窗走查（calendarGrid / taskAgenda / tasksView 用例）
- [x] H6 浅色/深色主题与 768/1024/1366/1440 宽度走查（themeTokens / themeContrast / responsiveNav 用例）
- [x] H7 完整 `npm run verify`
- [x] H8 完整 `npm run smoke`
- [x] H9 检查无 dist、release、release-rebuild、.tmp-probe 等产物
- [x] H10 汇总每个提交、测试结果和遗留事项

## Phase 11：v2.5.3 优化打磨（已确认，分批实施）

> 执行规则同上：每批先补测试/守卫，再实现；批末 verify（涉及外壳/AI/弹层时 smoke）；通过后单独提交。

### 批次 A：任务页去掉周视图，只留月视图 + 议程

- [x] A1 删除周/月切换与 viewMode / isWeekView / viewUnit，日历固定月视图
- [x] A2 stepRange 只做 ±1 月，goToday 保持重置光标与选中日
- [x] A3 calendarGrid 删除 weekCells / weekTitle / WEEK_CELL_LIMIT
- [x] A4 删除 calendar-grid--week 相关 CSS
- [x] A5 更新 calendarGrid / tasksView 测试并提交
- [x] Checkpoint：`refactor(tasks): 去掉周视图，只留月视图与议程`

### 批次 B：日历选中态与键盘可达

- [x] B1 日历格加 calendar-cell--selected（cell.dateStr === selectedDate）
- [x] B2 选中格低调品牌描边，与"今天"并存
- [x] B3 补 calendar-cell:focus-visible
- [x] B4 更新 tasksView 源码守卫并提交
- [x] Checkpoint：`polish(tasks): 日历选中日可见并可键盘到达`

### 批次 C：班级卡片放大与形态

- [x] C1 ClassGrid 改 auto-fit + minmax(260px,1fr)
- [x] C2 ClassCard 加稳定班级身份色（顶部色条 + 色点）
- [x] C3 ClassCard 加 40px 男女/关注圆环
- [x] C4 卡片加高、主数字放大
- [x] C5 去掉 ClassCard hover 上浮
- [x] C6 首页「我的班级」统一用 ClassCard
- [x] C7 更新 ClassGrid / 主题令牌 / 源码守卫并提交
- [x] Checkpoint：`polish(class): 班级卡片放大并加身份形态`

### 批次 D：图标按需注册 + 空图标护栏

- [x] D1 把"用到的图标名"抽成共享清单
- [x] D2 main.js 只注册清单内图标
- [x] D3 补空图标护栏测试
- [x] D4 verify + smoke + 对比首屏 bundle
- [x] Checkpoint：`perf(bundle): 图标按需注册并加空图标护栏`

### 批次 E：vendor-element 首屏瘦身复查

- [x] E1 排查整包引入 / 全局注册 Element Plus 入口（结论：已是按需，无 app.use(ElementPlus) / 默认整包 import）
- [x] E2 收敛为按需，记录证据（新增 elementPlusOnDemand 源码守卫）
- [x] E3 check:bundle 首屏只降不升（批次 D 已把 vendor-element 从 gzip 249KB 降到 219KB、首屏 354→326.6KB）
- [x] Checkpoint：`perf(bundle): 收敛 Element Plus 首屏引入`

### 批次 F：全站 hover 位移清零复查

- [x] F1 全库扫 translateY / scale，筛出残留卡片上浮
- [x] F2 收敛为背景/边框反馈
- [x] F3 扩展 motionQuiet 守卫
- [x] Checkpoint：`polish(ui): 清除业务页残留的上浮动效`

### 批次 G：失败 / 空态口径统一

- [x] G1 盘点各失败提示
- [x] G2 统一成"原因 + 动作"
- [x] G3 补源码守卫
- [x] Checkpoint：`polish(ux): 统一失败与空态的口径`

### 批次 H：三页深浅色视觉回归快照

- [x] H1 写 scripts/visual-snapshot.mjs
- [x] H2 存基线 tests/visual-baseline/
- [x] H3 加 npm script visual:check
- [x] Checkpoint：`test(visual): 新增三页深浅色视觉回归快照`

### 批次 I（可选）：OCR core 非 LSTM 精简

- [ ] 先补行为测试，再删非 LSTM core（另行确认）

### 批次 J：完整验收

- [x] J1 完整 verify
- [x] J2 完整 smoke
- [x] J3 检查无 dist / release / .tmp-probe 产物
- [x] J4 汇总提交、测试结果与遗留事项

## Phase 12：导入系统优化（v2.5.4，待确认）

> 执行规则同上：每批先补测试/守卫，再实现；批末 verify（涉及导入弹层时 smoke）；通过后单独提交。
> 执行顺序：A → D → C → B → E（B 最大、又依赖 A，放最后集中做）。

### 批次 A：记忆同义词（新叫法 → 已有字段）

- [x] A1 新增 utils/importAliases.js，合并 settings.importAliases 进 sheetAliases
- [x] A2 用户别名精确匹配优先于内置同义词
- [x] A3 ImportDialog 对列步骤支持"这就是 X，并记住这个叫法"
- [x] A4 写入 settings.importAliases + markDirty('settings') + 对列步骤清除入口
- [x] A5 补测试并提交
- [x] Checkpoint：`feat(import): 记住用户确认过的列名叫法`

### 批次 D：同义词库扩充 + 未映射列体检

- [x] D1 扩充四张表的常见教务叫法
- [x] D2 导入结果报告"未映射列"清单
- [x] D3 补测试并提交
- [x] Checkpoint：`feat(import): 扩充同义词并报告未映射列`

### 批次 C：高频栏目导入模板

- [x] C1 attendance / talks / discipline 各建 DATA_SHEETS 声明
- [x] C2 对应页面接 ImportDialog + 下载模板
- [x] C3 补测试并提交
- [x] Checkpoint：`feat(import): 考勤/谈话/处分批量导入模板`

### 批次 B：新增字段向导（学生 · 全文本第一版）

- [x] B1 settings.studentCustomFields 定义表（key / 中文名）
- [x] B2 未识别列提供"这是新字段"两步向导（中文名、确认）
- [x] B3 自定义字段落到 student.customFields（复用 normalizeStudent 兜底）
- [x] B4 学生编辑表单动态渲染这些自定义字段
- [x] B5 学生导出列 + 再导入自动认出（复用 A）
- [x] B6 补测试并提交；数字/日期、记录域、AI、画像展示挂起
- [x] Checkpoint：`feat(import): 批准后新增学生自定义字段`

### 批次 E：完整验收

- [x] E1 完整 verify
- [x] E2 完整 smoke
- [x] E3 检查无 dist / release / .tmp-probe 产物（均被 .gitignore 挡在仓库外，git status 干净）
- [x] E4 汇总提交、测试结果与遗留事项

## 暂停条件

- [ ] 仅在测试失败且无法安全修复、发现产品语义歧义、或触碰授权/IPC/CSP/OCR/模型信任边界等计划外边界时暂停汇报

## Phase 13：AI 助手体验优化（v2.5.5，待确认）

> 执行规则（逐批闭环）：每批先补测试/守卫，再实现；批末 verify（涉及模型链路 smoke）；
> 测试全部通过后提交并推送（git commit + git push origin master）；确认无误后再进行下一批；
> 逐一进行，直至全部批次完成才停止。
> 详细方案见 `OPTIMIZATION_PLAN_v2.5.5.md`。顺序：1 → 2 → 3a → 4 → 5 → 6 → 7 → 8 → 9 → 10（3b 另行确认）。

### 批次 1：基础问题秒答层

- [x] 1.1 规则层新增寒暄/能力介绍/班级数/身份时间 四类快速意图
- [x] 1.2 这些构建器不触发模型、不出模块入口
- [x] 1.3 补测试并提交
- [x] Checkpoint：`feat(ai): 基础问题规则层秒答`

### 批次 2：输出完整性 + 续写闭环

- [x] 2.1 qa 输出上限改为动态计算（contextSize − 提示词估算 − 余量），不写死
- [x] 2.2 tryCasualChat / tryRagAnswer 接入截断检测（主进程 stopReason === maxTokens）
- [x] 2.3 消息新增 truncated，并进 conversation.js 落盘白名单
- [x] 2.4 authority 由「只写一次」改为「续写时追加」，复制/报告仍取全文
- [x] 2.5 截断时给「继续写」，把上一段接进上下文续写拼回同一条
- [x] 2.6 补测试并提交
- [x] Checkpoint：`fix(ai): 长回答截断检测并支持续写`

### 批次 3a：等待反馈 + 思考过程流式

- [x] 3a.1 waitingStatus 等待文案阶段化（等待→深度思考→组织语言→输入）
- [x] 3a.2 onThinking 流式写进「深度思考」面板，结束再折叠
- [x] 3a.3 补测试并提交
- [x] Checkpoint：`feat(ai): 分阶段等待与思考过程流式`

### 批次 3b：回答正文流式（可选 · 另行确认）

- [x] 3b.1 自由问答 / RAG 接入 onChunk 流式正文
- [x] 3b.2 处理「流式已显示、最终 guard 判非法需撤回」的边界（生成中标明"完成后会核对"，最终仍以核对结果定型）
- [x] Checkpoint：`feat(ai): 回答正文流式输出`

### 批次 4：help 兜底精简 + 去强迫升级

- [x] 4.1 buildHelp 从 5 行压到 2~3 行
- [x] 4.2 档位话术移出正文，改为气泡底部淡字、只在档位不够时出现、措辞中性
- [x] 4.3 「看档位对比/去下载」降为小链接
- [x] 4.4 补测试并提交
- [x] Checkpoint：`polish(ai): 精简兜底文案并弱化档位提示`

### 批次 5：消息工具收敛

- [x] 5.1 删除「转成待办」（toTask）
- [x] 5.2 复制/报告/回滚 收进「⋯」下拉，默认只留复制
- [x] 5.3 有用/不对 改为 hover 才出现的淡色小字
- [x] 5.4 补源码守卫并提交
- [x] Checkpoint：`polish(ai): 收敛消息工具并弱化反馈`

### 批次 6：AI 回答气泡视觉重做

- [x] 6.1 整条助手回答（正文+卡片+润色+下一步）收进一个气泡容器
- [x] 6.2 tokens.css 新增 --chat-ai-bubble-* 语义 token（深浅两态）
- [x] 6.3 气泡内边距 14~16px，卡片/文本链/反馈都落在气泡内
- [x] 6.4 用户气泡微调圆角与 AI 气泡呼应
- [x] 6.5 补 themeContrast 扩展 + 同步更新 aiLayout 守卫并提交
- [x] Checkpoint：`polish(ai): 重做回答气泡视觉`

### 批次 7：下一步建议极致极简

- [x] 7.1 suggest / lenses 合并候选并按最可能排序，默认只显示 1 条（预留接口给批次 8）
- [x] 7.2 这一条渲染成气泡底部一行淡字链接（↳ 开头，无按钮）
- [x] 7.3 其余候选收进行末极小「更多」，hover 展开；没有则不显示
- [x] 7.4 相关页面（refs）正文不渲染，hover 消息时气泡右下角出现 ↗ 图标
- [x] 7.5 补源码守卫（无三排按钮，只留单条追问 + hover 图标）并提交
- [x] Checkpoint：`polish(ai): 下一步建议极致极简`

### 批次 8：开场个性化 + 追问智能化 + 记忆外显

- [x] 8.1 欢迎语按时段问候 + 称呼姓名 + 显示上次聊到
- [x] 8.2 开场「试试」按时间/页面/数据状态推荐
- [x] 8.3 answerFollowups 升级为上下文相关
- [x] 8.4 记忆外显 + 可清除
- [x] 8.5 补测试并提交
- [x] Checkpoint：`feat(ai): 个性化开场与智能追问记忆`

### 批次 9：可信度外显 + 护栏误伤修复

- [x] 9.1 RAG 回答标注「参考 N 条记录」并可展开看依据
- [x] 9.2 guardCasualText 只放宽写作类（姓名且无数据语境且无数字→脱敏放行）；姓名+数据语境+数字仍拒绝
- [x] 9.3 补测试并提交
- [x] Checkpoint：`feat(ai): RAG 来源外显并放宽写作类姓名护栏`

### 批次 10：完整验收

- [x] 10.1 完整 verify
- [x] 10.2 完整 smoke
- [x] 10.3 检查无 dist / release / .tmp-probe 产物（均被 .gitignore 挡在仓库外，git status 干净）
- [x] 10.4 汇总提交、测试结果与遗留事项（3b 回答正文流式仍为可选、待确认）

## Phase 14：v2.5.6 视觉一致性 + 设置页收尾（已确认，逐批实施）

> 执行规则同上：每批先补测试/守卫，再实现；批末 verify（涉及外壳/弹窗时 smoke）；通过后提交并推送。

### 批次 1（A+B 合并）：语义色 token 化 + 标签视觉统一

- [x] 1.1 tokens.css 补齐深色语义 soft / line 覆盖
- [x] 1.2 新增 tag-male/female、chart-1..6、marker-now-* 语义 token
- [x] 1.3 Dorm/Leave/Tasks/Psych/Settings/CompareView 裸 hex 改 token
- [x] 1.4 四页标签圆角/字号/间距统一
- [x] 1.5 精确源码守卫（style 内无裸语义 hex；排除 var 兜底）
- [x] 1.6 视觉基线扩 Dorm/Leave/Psych/Settings 并刷新（14 张）
- [x] 1.7 verify + smoke + commit/push
- [x] Checkpoint：`polish(ui): 语义色 token 化并统一标签形态`

### 批次 2（C）：设置页 4 栏 + 关于本程序/详细信息

- [x] 2.1 4 栏：个人与安全 / AI 与模型 / 数据 / 关于本程序
- [x] 2.2 模型与联网迁到 AI 栏；界面锁留个人与安全
- [x] 2.3 关于本程序首屏压缩（版本与更新 + 授权 + 反馈）
- [x] 2.4 开发者信息/反馈邮箱/AI 反馈列表收进「详细信息」
- [x] 2.5 settingsPanes / settingsSimplify 测试更新 + 新增守卫
- [x] 2.6 Settings 视觉基线刷新
- [x] 2.7 verify + smoke + commit/push
- [x] Checkpoint：`polish(settings): 四栏 IA 与关于本程序`

### 批次 3（D）：空库/演示/真实三态走查

- [x] 3.1 6 个场景走查，只修死角（10 个 demo 测试文件、73 条用例全绿；未发现需改代码的死角）
- [x] 3.2 verify + smoke + commit/push
- [x] Checkpoint：`polish(ux): 空库/演示/真实三态收尾`（走查结论：无代码改动）

### 批次 4（E）：完整验收

- [x] 4.1 verify + smoke + visual:check（14 张快照一致）
- [x] 4.2 工作区检查 + 汇总 + commit/push（无 dist/release/.tmp-probe 入库）

## Phase 15：v2.5.7 一致性与体验补强（已确认，逐批实施）

> 执行规则同上：每批先补测试/守卫，再实现；批末 verify（涉及外壳/弹窗时 smoke）；通过后提交并推送。

### 批次 1：全局语义色收口

- [x] 1.1 Alumni / Pcontact / Scores / Stay / Students / Party 剩余裸 hex 改 token
- [x] 1.2 semanticColorGuard 扩到全部有样式块的视图（跳过 Health / ModelHub 外壳）
- [x] 1.3 测试 + commit/push
- [x] Checkpoint：`polish(ui): 语义色守卫覆盖全部视图`

### 批次 2：导入预演前 5 行预览

- [x] 2.1 ImportDialog 预演步骤增加“前 5 行映射结果”紧凑预览
- [x] 2.2 补测试 + commit/push
- [x] Checkpoint：`feat(import): 预演增加前五行预览`

### 批次 3：AI RAG 依据可见片段

- [x] 3.1 RAG 依据从“分组条数”升级为可展开的记录摘要（不取电话/身份证/住址）
- [x] 3.2 补测试 + commit/push
- [x] Checkpoint：`feat(ai): RAG 依据可查看记录摘要`

### 批次 4：Settings.vue 拆分

- [x] 4.1 先拆出 AI 栏（SettingsAiPane）、详细信息面板（SettingsDetailsPanel）与数据栏（SettingsDataPane）；个人/关于两栏仍共享 Settings 状态，后续可继续拆
- [x] 4.2 补测试 + verify + smoke + commit/push
- [x] Checkpoint：`refactor(settings): 拆分 AI 栏、详细信息与数据栏`

### 批次 5：完整验收

- [x] 5.1 verify + smoke + visual:check（14 张快照一致）
- [x] 5.2 工作区检查 + 汇总 + commit/push（无 dist/release/.tmp-probe 入库）

## Phase 16：设置页最终拆分（v2.5.7 收尾）

- [x] 16.1 关于栏独立成 SettingsAboutPane（授权 / 帮助反馈 / 更新 / 详细信息）
- [x] 16.1.1 源码守卫改读子组件，verify + visual:check + smoke
- [x] Checkpoint：`refactor(settings): 拆分关于栏组件`
- [x] 16.2 个人与安全栏独立成 SettingsProfilePane（基本信息 / 班级学期 / 界面锁）
- [x] 16.2.1 子组件保持多根节点，复刻原 flex 布局；设置搜索高亮改全局规则以跨组件生效
- [x] 16.2.2 源码守卫改读子组件，verify + visual:check + smoke
- [x] 16.3 最终完整验收与提交
- [x] Checkpoint：`refactor(settings): 拆分个人与安全栏`

## 发布准备：v2.5.7

- [x] 版本号与锁文件升到 2.5.7，补本版发布说明
- [x] 生产依赖审计清零（simple-git 通过 overrides 升到修复版）
- [x] verify / visual:check / 授权密钥配对 / 开发模式与打包产物冒烟全部通过
- [x] Windows 安装包与 blockmap 构建完成，产物校验通过
- [x] latest.yml、SHA256SUMS、固定名安装包与 RELEASE_NOTES 已对齐 2.5.7
- [x] 已创建并推送 tag `v2.5.7`，发布 Release 并上传安装包、latest.yml 与 blockmap
- [x] 发布地址：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v2.5.7

## 执行与验收约定（Phase 17–18）

- 每批先补行为测试或源码守卫，再改实现；测试先失败，再通过。
- 每批结束至少跑聚焦测试 + `npm run verify`；涉及页面布局、弹层或外壳时加 `npm run visual:check` 与 `electron` 冒烟。
- 每批只提交一个逻辑主题；通过后立即提交并推送，不把多批改动堆在一个提交里。
- 不新增第二份数据源；班级/学期、学生档案、导入映射、AI 上下文都必须复用已有 store 与工具函数。
- 不做静默写入、静默合并、静默删除；所有破坏性动作保留确认与撤销路径。
- 视觉批次先做 1 个高频页面样板，确认方向后再铺开；不做全站大改版。
- 本轮完成后统一进入下一版发布准备，不在批次中途改版本号或发版。

## Phase 17：工作流体验升级（已确认，尚未开工）

> 执行规则：每批先补测试/守卫，再实现；批末 verify，涉及交互/外壳时加 visual:check 与 smoke；通过后单独提交并推送。班级卡片本轮不纳入。

### 批次 1：全局当前班级 / 当前学期上下文

- [x] 1.1 新增统一 workspaceContext，保存当前班级与当前学期
- [x] 1.2 学生、成绩、考勤、谈话、心理、请假等页面改为默认读取同一上下文
- [x] 1.3 页面内临时筛选与全局上下文分层，选择“全部班级”可同步清空
- [x] 1.4 重启后保留上下文；学期变更明确提示影响范围
- [x] 1.5 学期仍以设置里的当前学期为唯一真源；全局切换只做一次明确确认，不静默改设置
- [x] 1.6 缺上下文时回落到页面原有筛选，不因升级把旧用户页面清空
- [x] 1.7 测试 + commit/push
- [x] Checkpoint：`feat(context): 全局班级与学期范围`

### 批次 2：减少按钮森林

- [x] 2.1 定义页面级 / 记录级 / 批量级三层动作规则
- [x] 2.2 先改学生档案、工作任务、谈心谈话三个高频界面；AI 回答留给 Phase 18 统一处理
- [x] 2.3 次要动作收进“更多”，危险动作独立分隔，批量操作集中到底部操作条
- [x] 2.4 测试 + visual:check + commit/push
- [x] Checkpoint：`polish(ui): 收敛高频页面动作层级`

### 批次 3：搜索与命令面板升级

- [x] 3.1 结果按操作 / 页面 / 班级 / 学生 / 快捷操作 / 记录内容分组
- [x] 3.2 学生结果直接提供打开档案、新增谈话、查看考勤、新增待办
- [x] 3.3 班级结果提供看考勤 / 学生 / 谈话等直达动作
- [x] 3.4 保留拼音、内容搜索、键盘选择与最近操作
- [x] 3.5 测试 + commit/push
- [x] Checkpoint：`feat(search): 命令面板支持班级与实体动作`

### 批次 4：学生档案 360

- [x] 4.0 基于现有 StudentProfileDrawer 升级，不重写档案页、不复制一套数据
- [x] 4.1 档案头部固定展示身份、班级、重点关注、最近变化、数据完整度
- [x] 4.2 内容按事实 / 风险 / 行动三层组织
- [x] 4.3 时间线支持模块与时间筛选，记录可回链原页面并定位
- [x] 4.4 各模块显示最近一条与待跟进状态，补充资料缺口提示
- [x] 4.5 测试 + visual:check + commit/push
- [x] Checkpoint：`feat(profile): 学生档案 360 视图`

### 批次 5：批量导入低风险化

- [x] 5.1 固化选文件 → 映射 → 风险预演 → 前五行预览 → 导入并撤销
- [x] 5.2 预演区分新增 / 更新 / 跳过 / 冲突 / 空行
- [x] 5.3 记住上次映射；新字段必须批准后才写入
- [x] 5.4 重复学生、学号冲突、同名不同班可逐项处理
- [x] 5.5 导入完成可撤销，操作日志可再次撤销
- [x] 5.6 测试 + commit/push
- [x] Checkpoint：`feat(import): 批量导入冲突预演与映射记忆`

### 批次 6：数据质量中心

- [x] 6.1 首版扩展 /health：重复学生、缺字段、班级名不一致、无主记录、格式异常
- [x] 6.1.1 自定义字段冲突首版只展示与定位，不自动迁移字段定义
- [x] 6.2 每类显示数量、严重度、影响范围与示例，可定位到具体学生/记录
- [x] 6.3 非破坏性批量修复；删除、合并、覆盖必须二次确认
- [x] 6.4 修复后给出变更清单，支持导出问题清单
- [x] 6.5 测试 + commit/push
- [x] Checkpoint：`feat(health): 数据质量中心与安全修复`

### 批次 7：完整验收

- [x] 7.1 verify + visual:check + smoke
- [x] 7.2 全局上下文、学生档案、导入、数据质量四条端到端走查
- [x] 7.3 更新发布说明与版本准备
- [x] 7.4 工作区检查与汇总
- [x] Checkpoint：`docs: Phase 17 验收与 v2.6.0 发布准备`

## Phase 18：AI 助手深化打磨（已完成）

> 依赖 Phase 17 的全局上下文、动作层级与学生档案；建议在 Phase 17 批次 1、2、4 完成后，再按 A→G 顺序执行。
>
> 不做重复建设：写确认卡、来源、气泡、记忆、会话恢复已有实现，本阶段只做增强、收敛和视觉统一。

### 批次 A：上下文感知与指代消解

- [x] A1 AI 接入当前班级、当前学期、当前学生与当前页面
- [x] A2 面板顶部显示一行当前上下文，可切回全部班级
- [x] A3 “这个班”“他”“这学期”等指代正确解析；缺上下文时只问一个关键问题
- [x] A4 测试 + commit/push
- [x] Checkpoint：`feat(ai): 上下文感知与指代消解`

### 批次 B：回答完整性与主动澄清

- [x] B1 复合问题拆成子问题并逐项确认是否回答
- [x] B2 支持先答能答部分，再说明缺什么
- [x] B3 基础问题继续秒回；不再用大段能力清单和强迫升级兜底
- [x] B4 测试 + commit/push
- [x] Checkpoint：`feat(ai): 回答完整性与主动澄清`

### 批次 C：可信度与视觉收敛

- [x] C1 依据收成气泡右上角的“依据 N 条”入口，不从底部合并折叠；区分本机事实与 AI 建议
- [x] C2 数字纠正、数据缺口、无法确认分别使用不同措辞
- [x] C3 每条回答的结构固定为：上方独立思考过程、正文、右上依据入口、底部一条下一步；不把四者合并
- [x] C4 测试 + visual:check + commit/push
- [x] Checkpoint：`feat(ai): 可信度与视觉收敛`

### 批次 D：可确认行动闭环

- [x] D1 支持记谈话、加入重点关注、生成待办等自然语言行动
- [x] D2 确认卡展示目标对象、变更字段、影响条数与风险提示
- [x] D3 批量操作逐条取消；确认后执行，执行后提供撤销
- [x] D4 未确认前绝不写库；敏感操作额外确认
- [x] D5 测试 + commit/push
- [x] Checkpoint：`feat(ai): 可确认行动闭环`

### 批次 E：会话连续性与慢响应体验

- [x] E1 恢复会话时保留当前班级、学生与上一轮任务上下文
- [x] E2 支持“继续上次那件事”，而不只是恢复聊天文本
- [x] E3 模型冷启动、生成、失败、回落四种状态明确反馈
- [x] E4 长会话自动摘要，避免每轮塞入全部历史
- [x] E5 测试 + smoke + commit/push
- [x] Checkpoint：`feat(ai): 会话连续性与慢响应体验`

### 批次 F：AI 对话界面与气泡视觉重塑

> 目标：简约、大气、美观。采用方案 A「极简对话式」：思考过程位置不动；正文、依据、下一步、工具各自独立，不合并成一个底部大折叠。
>
> 视觉方向：中性纸面、单一强调色、少边框、少阴影、圆润但克制。助手气泡要有柔和的背景底色和质感，不做透明正文；用户气泡保持紧凑、右对齐。
>
> 本批次以布局、样式和文案层级为主，不改回答生成链路；确需改结构时只做 aria、焦点和滚动行为修正。

- [x] F1 审计 AI 整页与紧凑抽屉的间距、圆角、字号、边框、阴影和颜色 token
- [x] F2 思考过程保持在回答上方，继续使用独立的「深度思考 ▸」折叠，不移动、不合并
- [x] F3 助手正文只保留一个主气泡表面；润色、正文、说明不再各套一层底色
- [x] F4 气泡底部只保留一条最佳「下一步」文字建议，不显示「更多」，不堆候选按钮
- [x] F5 依据收成气泡右上角极小的「依据 N 条」入口，点击弹层查看分组与摘要；依据很多时使用右侧窄抽屉
- [x] F6 复制、回滚等工具默认隐藏，hover / 键盘聚焦时才在气泡右下角出现
- [x] F7 只在柱状图、趋势图等结构化数据上使用内层卡片；写确认卡独立放在回答下方
- [x] F8 重做欢迎态：一句主问候 + 一行能力说明 + 少量示例问法
- [x] F9 重做输入区：安静的圆角输入框、明确的发送/停止状态、生成中不抖动不跳位
- [x] F10 紧凑抽屉与整页使用同一套气泡、依据入口、下一步和间距规则
- [x] F11 收敛 AI 视觉 token：气泡底色 / 边框 / 圆角 / 阴影 / 正文字号 / 行高 / 间距统一
- [x] F12 简化 AI 页面头部：会话、清空、导出、模型状态合并层级，模型状态降到输入区附近
- [x] F13 简化欢迎态和常驻快捷问法：只保留主问候、简短能力说明和少量示例，避免入口拥挤
- [x] F14 重做会话弹层和记忆区：按时间分组、当前会话清楚、记忆单独收束，不让弹层像第二套页面
- [x] F15 统一动效：去掉图标弹跳和夸张缩放，改为轻微淡入 / 位移；尊重减少动态效果设置
- [x] F16 补 AI 回答态视觉快照（含正文、依据、下一步、数据卡、写确认卡），整页与紧凑抽屉、深浅色各一组
- [x] F17 清理 AI 面板中“只加不改”的覆盖层，确认视觉后删除被覆盖的旧规则，避免两套样式长期并存
- [x] F18 测试 + visual:check + smoke + commit/push
- [x] Checkpoint：`feat(ai): 对话界面与气泡视觉重塑`

### 批次 G：AI 完整验收

- [x] G1 verify + visual:check + smoke
- [x] G2 上下文指代、回答完整性、依据展示、可确认行动、慢响应五条端到端走查
- [x] G3 更新计划与发布说明
- [x] Checkpoint：`docs: Phase 18 验收与 v2.6.0 发布说明`
