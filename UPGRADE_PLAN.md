# 教育工作台 · 整合升级计划（v2.2.0 → v3.0）

> **整合来源**
> - **A**：Trae《教育工作台 · 优化升级全景方案 v1.0》（6 大方向 22 项，AI Agent 化为主）
> - **B**：本轮代码评审 [CODE_REVIEW.md](CODE_REVIEW.md)（4 条线精读 + 逐条源码复核，P0×6 / P1×19 / P2×19）
>
> **一句话结论**：A 的方向判断是对的 —— "把 AI 从查询助手升级成 Agent"确实是这个产品下一步的正确方向；
> 但 A 是一份**只加能力、不修缺陷**的路线图，22 项里没有一项是修 bug，而 B 在现有代码里查出了 6 个
> 会造成"数据丢失 / 假成功 / 校验假绿灯"的缺陷。本计划把两者合成一条时间线：
> **先把地基上的裂缝补掉（第 0 期），再按 A 的节奏往上盖。**

---

## 一、对原方案（A）的修正 —— 这 6 条会影响工期和做法

| # | A 的说法 | 实际情况（已核实） | 影响 |
|---|---|---|---|
| 1 | §1.3 RAG："不需要额外下载 embedding 模型，Qwen2.5 支持 embedding 模式，直接复用" | 主进程**零 embedding 代码**（`grep embedding src/main` = 0 命中）；`ModelSession`/`llmEngine` 只做文本生成。Qwen2.5 是 causal LM，不是检索用 embedding 模型，拿它的隐状态做向量，召回质量明显低于专用模型 | RAG 工期 **1~2 周 → 3~4 周**；需新增一档专用 embedding 模型（bge-m3 / Qwen3-Embedding-0.6B 的 GGUF，约 300~700MB），并同步改 `ModelRegistry.TIERS`、`modelManager` 内置清单（sha256）、下载链路与"模型不随包"策略 |
| 2 | §3.2："`VirtualList.vue` 和 `RecordTable.vue` 已经实现了虚拟化" | 全仓 `VirtualList.vue` **只有 `views/Logs.vue` 一处在用**；`RecordTable.vue` 没有虚拟化（只有 `show-overflow-tooltip`） | §3.2 不是"补全"，而是"从 1 处推广到 N 处"，包含抽 composable + 改 `RecordTable` |
| 3 | §5.3："学生照片以 base64 存在记录里，改为单独存放" | 项目**已经做过一半**：`utils/photoStore.js`（P16）把照片搬到 localStorage 桶 `wb:photos`，主记录只留引用。真正的坑在 B 的 **P0-3**：桶写失败被静默吞掉、桶不进任何备份、`getPhoto` 每次调用全量 `JSON.parse` | 与 B 的 P0-3 合并为同一件事，别按"从零做"估工 |
| 4 | §4.1 第三步"主进程 + preload TS 化" | 打包链路目前**直接发源码**：`electron-builder.yml:31-32` 打包 `src/main/**/*`、`src/preload/**/*`；`verify-package.mjs:107-123` 对这两个目录**逐字节**比对工作副本 | TS 化必须新增"编译产物目录"，并同步改：`electron-builder.yml` files、`verify-package.mjs` 比对源、`tests/relativeImports.test.js`、vitest 覆盖率 `include`。A 没提这层，**这是 TS 落地最容易卡住的地方** |
| 5 | §2.4 `numberAssertions.js`：从模型输出里"反向提取所有数字断言" | 中文叙述里的数字带单位、约数、口语（"三成""过半""明显下降"），事后 NLP 提取本身就是幻觉温床，且 3B 模型做这步会引入新的不确定性 | 改为**生成端约束优先**：让模型以占位符引用权威数字（`{{n1}}`），提取只作为兜底。做法变了，模块职责也要变 |
| 6 | §6.1 "申请 EV 级证书，个人或学校名义均可" | EV 证书通常要求**组织实体**（企业/政府/教育机构），个人实体一般只能申请 OV；且真正更紧急的是 **B 的 P2-17**：更新链走第三方代理 `gh-proxy.com`（`electron-builder.yml:168`），`latest.yml` 与安装包同源，代理可替换两端 | 先定更新源（自建静态源），再谈证书等级；学校名义需机构证明，按 OV 起步也可逐步消除 SmartScreen |

> 另外两处**小瑕疵**：§1.5 的能力表里 0.5B 的 embedding 标了"◐"，与"无需额外模型"自相矛盾；
> §2.2 "轻微偏差 ≤1% 静默替换数字"有语义风险 —— 替换后数值可能与模型的**方向词**相反
> （模型说"上升"，替换后是下降），需要加方向一致性校验，而不只是数值容差。

---

## 二、分期计划

### 第 0 期 · 缺陷清零（新增，约 1~2 周）
> A 完全没有这一期。它是本计划最重要的补充：全部是"改动小、后果大"的项。
> 验收方式统一为"补一条会失败的测试先复现，再修到绿"。

| 项 | 缺陷 | 位置 | 改法与验收 |
|---|---|---|---|
| 0.1 | **反馈发信可被当外发通道**（任意收件人 + 任意文件附件，绕过验证码与联网开关） | `main/feedbackIpc.js:87-101`、`main/mailSender.js:43-48` | ① `feedback:send` 要求 `replyTo` 已通过 `verifyCode`（通过时记入 Set，发送后消费）；② `attachments` 过 `isInsideDir(userDataDir)` + 扩展名白名单；③ 发送前 `netGuard.refuseIfOff('mailto')`；④ 把 SMTP 纳入 `tests/netCallSites.test.js` 闸门清单。**验收**：新增测试——未验证邮箱/越界附件/开关关闭三种情况均被拒 |
| 0.2 | **恢复出厂静默失败** | `views/Settings.vue:1995` `catch (_) {}` | `try` 只包 `ElMessageBox.confirm`；删除各步骤分别 try/catch 并 `alert` 报错。**验收**：mock `destroyStorage` 抛错时弹出可见错误 |
| 0.3 | **照片静默丢失 + 不进备份** | `utils/photoStore.js:33-37/49-64`；`utils/backup.js:64-71` | saveAll 返回成败、失败不动 `s.photo`；照片纳入 `BACKUP_COLLECTIONS`（或导入报告点名）。**验收**：配额超限时照片不丢且有提示；导出→导入往返后照片仍在 |
| 0.4 | **迁移留底写 localStorage 几乎必然失败** | `stores/appStore.js:332-343`（上限见 L1031） | 留底改走主进程文件或 IndexedDB 独立键。**验收**：构造 >4MB 库存，迁移不再卡在"备份写不进去" |
| 0.5 | **迁移断档仍盖目标版本号** | `utils/dataMigration.js:69` vs `:171` | `steps.length !== to - from` 时返回 `ok:false`。**验收**：缺一个升级函数时返回失败而非静默标新版 |
| 0.6 | **打包自检假绿灯** | `scripts/verify-package.mjs:88-123` | 加"`src/renderer` 最新 mtime > `dist/index.html` 即失败"。**验收**：改一个 `.vue` 不 build，`verify:package` 必须红 |
| 0.7 | 两个正确性隐患 | `utils/studentTags.js:71-76`（读了不存在的 store 键）；`utils/dates.js:205-209`（同毫秒 id 碰撞） | 改用真实的 `honor/comp/compAwards`；`uid` 换 `crypto.randomUUID()`。**验收**：科创获奖能点亮标签；批量 1000 条导入无重复 id |
| 0.8 | 门控体系空转二选一 | `router/index.js:35`、`features/featureFlags.js`（15 个开关仅 9 个被引用） | **决策点**：要么给页面挂 `meta.featureFlag` + `models:download` 加档位校验（`main/llm/modelManager.js:660-680`），要么删掉这张表与守卫。**不建议继续留着"看起来有"** |

**第 0 期完成即打一个 patch 版本**（如 2.2.1），因为它独立于所有新能力，且直接消除数据风险。

---

### 第 1 期 · 幻觉防御（A 第二篇，约 2~3 周）
**为什么排在最前**：它是 Agent 的前置 —— 没有核对器就上 ReAct，多轮中间结果会放大幻觉。A 自己也把它列 P0。

- 落地 A 的五层防御 + 双轨核对，模块按 A §2.4：`verifier.js` / `invariants.js` / `answerGuard.js` / `toolResult.js`（新增），`narrateValidators.js` / `planning.js`（改造）。
- **两处按修正后做法**：
  - 数字断言改为**生成端占位符**为主（`{{n1}}` 映射权威池），事后提取（`numberAssertions.js`）只做兜底告警；
  - "轻微偏差静默替换"增加**方向一致性**校验（数值 + 语义方向），方向冲突一律降级为"存疑"。
- **验收**：建一套对抗测试集（`tests/fixtures` 已有 `evalCorpus.js` 可扩展）：注入错误数字、错误单位、方向反转、编造实体四类，必须分别落到 通过/存疑/回退 三档。

---

### 第 2 期 · 存储与性能（A 第三篇 + B 的渲染热路径，约 3 周）
A 的 §3.1/3.2/3.4 保留，但**必须补上 B 查出的三个渲染热路径** —— 它们比"AI 规则层预筛选"更影响日常手感：

| 项 | 来源 | 改法 | 验收 |
|---|---|---|---|
| 2.1 | A §3.1 | 持久化改分集合存储 | **注意**：现有 `loadFromStorage`/`saveToStorage` 靠整块 `_savedAt` 比较两份副本（`appStore.js:1044-1078`），分 key 后需引入 manifest 时间戳，否则"主库/降级副本取新"逻辑会静默失效 |
| 2.2 | B P1-4 | `getStudentPhoto` 每次全量 `JSON.parse` 照片桶（卡片 `v-for` 内逐卡调用；`photoStore.js:40-43` + `Students.vue:143`） | 加模块级缓存 | 500 张照片下学生页首屏可交互时间下降 |
| 2.3 | B P1-5/6/7 | `studentTags` O(学生×全表)；考勤每格 3 次全表 `find`；学生卡片 `getFocusLevel/isCrisis` 全表扫 | 照 store 里已有的 `studentNameIndex` 模式预建 Map | 同上，配"500 学生 + 5000 成绩"基准脚本前后对比 |
| 2.4 | B P1-8 | 单条编辑落盘两次全量序列化（`logs` 在 `SAVE_SYNC_PARTS`，`appStore.js:217/242/1170-1177/1211`） | `logs` 移出同步集；改用一次 `structuredClone` | 写一条日志的序列化次数 2 → 1 |
| 2.5 | A §3.2 | 虚拟化从 Logs 推广到 `RecordTable` 与各子列表 | 抽 `useVirtualList` composable + 顺手补 `StudentProfileDrawer` 拖拽监听/定时器清理（B P1-19） | 日志/抽屉子列表 1 万条不卡 |
| 2.6 | A §3.4 | 意图预筛选 + `dataRevision` 失效的高频缓存 | 保留 | 基准脚本对比 |

---

### 第 3 期 · ReAct Agent + 工具集（A 第一篇 1.1/1.2/1.6，约 3~4 周）
- 按 A 的方案：`utils/ai/agentLoop.js`（新增）、`toolResult.js`、推理过程 UI 面板、写操作仍走 `writeConfirm.js`。
- **加两条 A 没写的工程约束**：
  - **工具集与 3B 上下文预算冲突**：15+ 工具定义本身就要吃掉数百 token，而 3B 只有 2048。建议**两级工具路由**（先按页面/意图选 3~5 个候选工具，再进 ReAct），否则 3B 上工具选择准确率会很低。
  - **每轮观察结果硬限长**（A 提了 500 token，建议在 `toolResult.js` 里做成强制截断 + 摘要，而不是"约定"）。
- **验收**：A 的里程碑"自然语言完成多步查询"；补 5 条端到端 Agent 用例（含一轮工具失败后自愈）。

---

### 第 4 期 · RAG + 记忆（A 第一篇 1.3/1.4，约 4 周，含修正 1 的额外工作量）
- 先做**决策**（见第四节 D2）：引入专用 embedding 模型 vs 先用关键词+同义词表过渡。
- 记忆与摘要按 A 的方案，存储复用 `settings`。
- **验收**：政策问答召回率对"挂科→学业预警"这类跨词命中做固定测试集。

---

### 第 5 期 · 工程化（A 第四篇 + B 的发布链，约 4 周）
- CC 组件测试：引入 `@vue/test-utils` + jsdom（`vite.config.mjs:80` 现为 `environment:'node'`），先覆盖 `AiChatPanel`（Agent 上线后最该有回归的组件）、`StudentProfileDrawer`、`RecordTable`。
- **补 B 的工程化缺口**：`release.js:118-121` 旧版本误判 + `latest.yml`/`.blockmap` 无复核（`scripts/release.js:143`）；`mailSender/feedbackRelay/tray` 零测试；`llmEngine/modelManager` 直接 `require('electron')` 导致不可测。
- **一条 Electron 冒烟 E2E**（启动→导入备份→断言数据→重启→断言持久化）—— 这正是 README 里"打包后不是新代码"这类事故唯一的自动防线。
- TypeScript：按 A 的四步走，**但先做修正 4 的打包链路改造**，否则第三步会卡死。

---

### 第 6 期 · 体验与安全（A 第五/六篇，约 3 周）
- 智能导入字段映射、数据库压缩清理：按 A。
- **演示模式补一个出口**（A 漏了）：只在显示层脱敏不够 —— 演示模式下导出 Excel/PDF、打印、AI 回答正文都要走同一份脱敏，否则录屏演示时一句"导出"就把明文带出去了。
- 代码签名 + 剩余三条 Fuses：按 A，但**先解决更新源**（修正 6）。

---

## 三、里程碑

| 期 | 目标 | 版本 | 判定 |
|---|---|---|---|
| 第 0 期 | 缺陷清零 | 2.2.1 | 6 个 P0 各有复现测试且转绿；`verify:package` 能拦住"忘 build" |
| 第 1 期 | 幻觉防御上线 | 2.3.0 | 对抗测试集四类注入全部按预期降级 |
| 第 2 期 | 存储与性能 | 2.4.0 | 基准脚本：首屏与保存延迟均改善 |
| 第 3 期 | Agent 可用 | 2.5.0 | 端到端多步查询可用，推理过程可见 |
| 第 4 期 | RAG + 记忆 | 2.6.0 | 跨词政策问答命中 |
| 第 5 期 | 工程化收口 | 2.7.0 | E2E + 组件测试 + 发布链校验全绿 |
| 第 6 期 | 体验与安全 | **3.0.0** | 签名安装包无 SmartScreen 警告 |

---

## 四、需要你拍板的决策点

- **D1｜开工范围**：是否按"第 0 期先行"？我的建议是**先做第 0 期**——它 1~2 周、零新功能、直接消除数据风险，且不影响后面任何一期的设计。
- **D2｜RAG 的 embedding 路线**：① 新增专用 embedding 模型档位（质量最好，多一次约 300~700MB 下载）；② 先用"关键词 + 同义词表"过渡，把 ReAct 做完再上向量（第 4 期推后）；③ 暂不做 RAG。
- **D3｜门控体系**（第 0 期 0.8）：补齐挂载 + 主进程校验，还是删除这张表？
- **D4｜发布源**：是否愿意把更新源从 `gh-proxy.com` 换成自建静态源（OSS/COS/自有服务器）？这决定第 6 期签名能否真正闭环。

---

## 五、原方案 22 项的去向

| 原方案 | 落在本期 | 变化 |
|---|---|---|
| 1.1 ReAct / 1.2 工具集 / 1.6 分级降级 | 第 3 期 | 增加"两级工具路由 + 观察结果强制截断" |
| 1.3 RAG | 第 4 期 | embedding 方案重估，工期 1~2 周 → 3~4 周 |
| 1.4 记忆与摘要 | 第 4 期 | 不变 |
| 1.5 模型参数分场景 | 第 3 期 | 不变 |
| 2.1~2.4 幻觉防御 | 第 1 期 | 数字断言改生成端占位符；静默替换加方向校验 |
| 3.1 分集合存储 | 第 2 期 | 增加"副本取新逻辑需重做"的约束 |
| 3.2 虚拟化补全 | 第 2 期 | 前提修正：现状只有 1 处在用 |
| 3.3 全文检索 | 第 4 期 | 可用 MiniSearch，与 RAG 拆开 |
| 3.4 AI 规则层优化 | 第 2 期 | 并列入三个渲染热路径之后 |
| 4.1 TypeScript | 第 5 期 | 增加"主进程打包链路"前置改造 |
| 4.2 组件测试 / 4.3 Histoire | 第 5 期 | Histoire 保持 P3 不阻塞 |
| 5.1 导入映射 / 5.3 清理 | 第 6 期 | 5.3 与第 0 期 0.3 是同一件事，合并 |
| 5.2 演示模式 | 第 6 期 | 补"导出/打印/AI 回答同样脱敏" |
| 6.1 代码签名 | 第 6 期 | 先解决更新源，证书按 OV 起步 |
| 6.2 路线图 / 6.3 ROI | 本文件取代 | 增加第 0 期 |

---

**确认方式**：回复第四节 D1~D4 的选择即可（不确定的项可直接说"按你建议"）。
确认后我会先建任务清单，然后从第 0 期第一项开始，**每完成一项跑一次相关测试并回报**，
不一次性改完再汇报。

---

## 第 0 期执行记录

| 项 | 状态 | 证据 |
|---|---|---|
| 0.1 反馈发信加固 | 完成 | feedbackIpc 验证码绑定 + 附件限定 userData + netGuard；12 条新用例 |
| 0.2 恢复出厂失败可见 | 完成 | utils/factoryReset.js + 8 条用例 |
| 0.3 照片不静默丢失且进备份 | 完成 | photoStore 返回成败、写失败不清主记录、随备份导出/导入；11 条用例 |
| 0.4 迁移留底改 IndexedDB | 完成 | IDB 优先 + localStorage 退路（保留降级环境可迁移）；26 条用例 |
| 0.5 迁移断档不盖版本号 | 完成 | dataMigration 断链即失败；1 条用例 |
| 0.6 verify-package 覆盖 src/renderer | 完成 | 新增第 7 项 mtime 检查，实测能红 |
| 0.7 studentTags 键名 + uid 碰撞 | 完成 | compAwards/compWorks + crypto.randomUUID；17 条用例 |
| 0.8a 门控机制 + 主进程档位校验 | 完成 | modelAccess.js + models:download 闸门；域 featureFlag → 路由 meta + 菜单过滤；26 条用例 |
| 0.8b student.profile 挂门控 | 完成 | 画像页签 v-if + 默认页签落到概览 + 兜底 watch |
| 0.8c update.auto 挂门控 | **暂缓** | 降级策略是 manual，但今天没有「手动下载」出口 —— 直接藏会让基础版用户彻底失去更新能力。先做那条路径，或把策略改成 hide 并说明 |

未接线的开关剩 4 个，由 `tests/featureFlagsWiring.test.js` 钉成显式清单：
`update.auto`（见上）、`ai.rag` / `sync.lan` / `role.cadre`（功能尚未开发，分别属第 4、6 期）。

### 收尾时的例外：一个与本期无关的红灯

本轮收尾时 `tests/aiLayout.test.js` 有一条失败。**它不是本期改动造成的**：工作区里另有
一份未提交的「对话内搜索」改动（`AiChatPanel.vue` +186 行、`chatSession.js`、`Home.vue`），
它新增了 `.chat-msg--hit .chat-msg__content { outline: … }`，而那条用例用
`/\.chat-msg__content\s*\{[^}]*\}/` 取到的第一个块正是这条新规则，于是断言 `max-width: 88%`
落空。原规则本身没被破坏（`.chat-msg__content { max-width: 88% }` 仍在），是**用例的正则假设**
遇上了新加的修饰类规则。修法二选一：把正则收紧到基础规则，或让新规则换个类名。
在并行的改动落定之前不动它，以免与对方冲突。

结论：第 0 期的 8 项全部落地；**2.2.1 补丁说明待出**（等上面那份并行改动落定，
以便一并写进变更清单与重新打包）。
