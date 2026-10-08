# 矿山智工 · 网站版 —— 项目拆解 + 可一次性复刻的 DuMate 提示词

> 目标文件：D:\徐工\网站版\矿山智工-网站版.html（21,046,421 字节 / 1001 行，最大单行 14,504,142 字符）
> 真源工程：D:\徐工（src/ 是一套 Vue3 源码，web/ 是网站版构建层）
> 本文件分四节：1 拆解报告（给人看）｜2 整段复制给 DuMate 的提示词｜3 验收清单｜4 做不到的部分如实说明

## 怎么用（三步）

1. **一起上传的素材**（不传的话只能做出"形似"）：原工程的 8 张设备照片（D:\徐工\src\renderer\public\equipment-photos\*.jpg）、3 份手册（D:\徐工\src\renderer\public\manuals\ 下的 sq10sk3q-manual / xca60e-spec / qy25k5d-spec 各一对 .pdf + .json）、锁屏背景（D:\徐工\src\renderer\src\assets\lock-bg.jpg）。如果有条件，把 15 张页面截图（D:\徐工\web\probe\shots\*.png）也一起传，并排对照比任何文字都管用。
2. **粘贴**：把第 2 节代码块里的内容整段复制给 DuMate，一次性发送。
3. **验收**：用第 3 节的断言清单逐条对照；第 4 节列了提示词无法覆盖的部分（原始图片、PDF、库的字节级差异）。

---

# 1. 拆解报告

## 1.1 它是什么

「矿山智工 · 设备健康智能体」——矿山工程机械设备全生命周期运维工作台：

~~~
台账 → 健康体检 → 告警 → 工单 → 复诊 → 备件 → 经验沉淀
~~~

三条贯穿全项目的铁律（也是它区别于"套壳 AI 应用"的地方）：

1. **规则算数字，模型只说人话。** 健康分、停机损失、排期、闭环率全部由确定性规则引擎算出；模型只被允许把「已经核实的结论」改写成口语。模型的输出还要过两道闸：数字必须是原结论数字的子集（verifyNumbersSubset），且必须真的在复述结论（verifyNarrationShape）。不合规就把叙述整条丢掉、回退规则原文，并在界面上如实写「本次叙述未通过数字一致性校验，已回退」。
2. **写入必确认。** 任何写库动作（建单 / 改状态 / 记维保 / 扣库存 / 写知识库）先出一张「理解卡」，用户点「确认写入」才落库；写错可撤销（撤销栈 20 条、跨会话保留、带变更检测）。
3. **数字可溯源。** 健康分是四个因子相加，每个因子同时输出「扣分 / 计算式 / 数据来源」三件套。

## 1.2 形态与体积构成

| 组成 | 事实 |
|---|---|
| 产物 | 单个 HTML 文件，双击（file://）即可运行；不需要服务器、不需要安装 |
| 体积 | 21.05 MB，其中：主 bundle 单行 14.5 MB（Vue+Element Plus+ECharts+driver.js+pdf.js+SheetJS+应用代码） |
| 内联图片 | 8 张设备实拍 JPG（推土机/破碎机/钻机/挖掘机/平地机/装载机/矿卡/压路机，共 7.83 MB base64）+ 锁屏背景 lock-bg.jpg（1.09 MB） |
| 内联手册 | 3 份真实 PDF（base64）+ 逐页文字层 JSON：SQ10SK3Q 随车起重机操作维护手册（2.30 MB / 36 页）、XCA60E 全地面起重机技术规格书（1.27 MB / 32 页）、QY25K5D 汽车起重机技术规格书（1.27 MB / 18 页），共 86 页 |
| 内联其它 | sql.js 的 sql-wasm.wasm（base64）、pdf.js worker（data:text/javascript;base64 1.61 MB）、Element Plus 全量 CSS（单行 1.63 MB）、favicon（data:image/svg+xml） |
| 随附文件 | 启动（推荐）.cmd、start.mjs、serve.mjs、cloud-proxy.mjs、cloud.config.example.json、使用说明.md |
| 数据落地 | sql.js(SQLite WASM) 持久化到 IndexedDB，IndexedDB 不可用时退 localStorage；首次启动自动播种演示数据并导入随包手册 |

## 1.3 技术栈与版本（取自 D:\徐工\package.json）

| 领域 | 依赖与版本 |
|---|---|
| 框架 | vue 3.5.42、vue-router 4.6.4（createWebHashHistory）、pinia 4.0.3 |
| UI | element-plus 2.14.5（中文 locale zh-cn）、@element-plus/icons-vue 2.3.2（白名单注册 69 个图标） |
| 图表 | echarts 6.1.0、vue-echarts 8.3.0 |
| 文档 | pdfjs-dist 6.3.289（看原文 + 文字层）、mammoth 1.12.3（Word 解析）、xlsx 0.20.3（SheetJS，Excel 解析） |
| 本地库 | sql.js 1.14.2（SQLite WASM） |
| 交互 | driver.js 1.8.0（引导演示）、gsap 3.15.0（动效） |
| 构建 | vite 8.2.2、@vitejs/plugin-vue 6.0.8、unplugin-auto-import 21.1.0、unplugin-vue-components 32.1.0 |
| 桌面版 | electron 44.3.0、node-llama-cpp 3.21.0（随包 Qwen2.5-0.5B，仅桌面版） |

## 1.4 源码工程结构（网站版直接复用，只读不改）

~~~
src/
  main/          index.js(CSP/窗口) llmEngine.js modelManager.js ModelRegistry.js ModelSession.js userDataReset.js
  preload/       index.js（llm 桥：status/load/generate/cancel/listModels/switchModel/onProgress/onDone）
  renderer/
    index.html   （桌面版入口）
    public/      favicon.svg、theme-init.js、equipment-photos/（8 张）、manuals/（3×PDF + 3×JSON）
    src/
      App.vue     侧栏 + 顶栏 + 错误边界 + 引导演示 + 演示工具条
      main.js     启动装配：样式层叠、域注册、图标白名单、锁屏门禁、空转自动锁、错误边界
      router/     哈希路由
      domains/    registry.js（侧栏 5 组 15 项 + 15 条路由 + 兜底重定向看板）
      views/      15 个页面（Dashboard/Equipment/DeviceRecords/AlertCenter/MaintenanceCalendar/
                  WorkOrder/RecheckManage/AIAssistant/ModelHub/KnowledgeBase/Documents/
                  FaultCases/PartsInventory/Logs/Settings）
      components/ ChatMessage、EquipmentPassport、ExcelImportPanel、InsightCard、StatCards、
                  TrendChart、GlobalSearch、QuickQuestions、LockScreen/LockSetup/LockShell、
                  ModelWizard、DemoControlBar、AnimatedNumber、BrandMark
      stores/     appStore.js(65KB 业务中枢) nlActions.js persistence.js partsDomain.js
                  documentDomain.js settingsDomain.js
      utils/      health.js alertRules.js insights.js fleetData.js equipmentCatalog.js knowledgeBase.js
                  nlCommand.js llmClient.js narrate.js masterPersona.js database.js backup.js
                  factoryReset.js appLock.js printDoc.js healthReport.js reportGenerator.js
                  demoRoutes/ docService/ …
      styles/     tokens.css(30KB 设计令牌) healthReport.css driverTheme.css lockTheme.css
web/            网站版构建层（不动 src/）
  index.html     网站版外壳：CSP + 内联 favicon + 首帧主题脚本 + 启动闪屏
  vite.config.mjs  root=web、publicDir=false、单一 chunk、assetsInlineLimit=Infinity
  plugins/       patch-source.mjs 改口 / redirect.mjs 换页 / inline-assets.mjs 内联资源 / single-file.mjs 单文件
  boot/          main.js(入口，先装桥再跑真源码) bridge.js(浏览器桥+fetch shim) cloud-llm.js(云端叙述层) onboarding.js(首启提示条)
  shims/         docFileStore.js equipmentPhoto.js
  ui/            AiPipeline.vue（把「本地模型」页整页替换成「AI 运行链路」）
  proxy/         start.mjs serve.mjs cloud-proxy.mjs
  deliverable/   使用说明.md
  probe/         48KB 验收探针 + 15 张页面截图
  build.mjs pack.mjs
~~~

## 1.5 网站版是怎么从同一套源码产出的

1. **入口顺序是硬约束**：web/boot/main.js 先副作用 import bridge.js、onboarding.js，再 import 真源码 src/renderer/src/main.js。理由写在源码注释里：storage/docFileStore/backup/modelsClient/database 会在模块顶层判环境，桥装晚了就会安静地走错分支。
2. **桥只提供两个键**：window.electronAPI = { app.readWasm, llm(getter) } + isElectron:false。刻意不提供 db / backup / models，于是这些模块自动落到浏览器分支。
3. **fetch 被 patch**：把随包资源（manuals/*.json、manuals/*.pdf、sql-wasm.wasm）做成内存表，命中直接合成 Response，于是 file:// 与 http:// 两种打开方式都能读手册。
4. **llm 是 getter**：未配置云端时返回 undefined → llmAvailable()=false → 叙述层走它本来就写好的回退分支；保存配置后当场生效、不用刷新。
5. **构建期文本改口**：patch-source.mjs 用「原文 → 新文 + 命中次数断言」替换 16 处，源文件保持不动；任何一处没命中就构建失败。
6. **单文件**：codeSplitting:false + assetsInlineLimit:Infinity + modulePreload:false（Vite 8/Rolldown 下 inlineDynamicImports 已废弃）+ 自定义插件把 script/style/资源内联进一个 HTML，产物改名「矿山智工-网站版.html」。
7. **pack.mjs 出交付目录**：构建产物 + 3 个零依赖 .mjs + 生成 .cmd（UTF-8 无 BOM、第一行 @echo off、第二行 chcp 65001、cd /d "%~dp0"、title 矿山智工 · 网站版；找不到 Node 时提示"也可以直接双击 HTML"）+ cloud.config.example.json + 使用说明.md；收尾两条断言：交付 HTML 与构建产物 sha256 必须一致（防"改了没重新打包"）；样例配置里不许出现真 Key。
8. **三个模块重定向**（web/plugins/redirect.mjs，先解析成绝对路径再查表，并断言导出面，上游改名即构建失败）：views/ModelHub.vue → web/ui/AiPipeline.vue（整页换成 AI 运行链路）；utils/equipmentPhoto.js → web/shims/equipmentPhoto.js（8 张照片改 data URI，未知类别回退挖掘机图）；utils/docFileStore.js → web/shims/docFileStore.js（改读内联资源表，随包手册 filePath 记 'inline-manual:<slug>' 稳定伪路径，不用 blob: URL；打开 PDF 时才 base64→Blob 开新窗，不用 data: 顶级导航；手册字节存自己的 IndexedDB kuangshan-docs / 表 files）。
9. **web/index.html 相对桌面版入口的增量**：标题改「矿山智工 · 设备健康智能体（网站版）」；CSP 从主进程注入改为 meta 内联（见下）；favicon 外链改内联 data URL（深蓝渐变圆角方块 + 信号青折线）；首帧主题脚本从外链改内联（读 ks:theme / ks:color 写 data-theme / data-color）；启动闪屏配色换成深空航蓝（#eef2f8 / 字 #1b2434，深色 #0b1220 / #dbe4f3；logo 渐变 #0b3a82→#1457b3；进度条 #0bb4c4）；入口脚本指向 ./boot/main.js。
10. **单文件插件的三个坑（照抄即可）**：① 把脚本/样式内联进 HTML 时，内容里的 </script 与 <!-- 必须转义（各插入一个反斜杠），否则宿主标签提前闭合直接白屏；② codeSplitting:false 下 Vite 注入的 __VITE_PRELOAD__ 标识符不会被定义，必须在 renderChunk 里全部替换成 void 0，否则 15 个懒加载路由页页报 ReferenceError（build.modulePreload:false 拦不住）；③ Rolldown 的 generateBundle 里删除产物文件不生效，要在 writeBundle 阶段再清一遍目录，最后断言"目录里只剩那一个 HTML"。

## 1.6 网站版相对桌面版的改口清单（来自 web/plugins/patch-source.mjs，共 28 条替换，下表按同族合并）

> 机制：构建期纯文本 from→to 替换，每条默认断言"命中恰好 1 次"，上游源码改一个字就构建失败；buildEnd 再断言所有被改口文件确实进过产物；file 用路径后缀匹配（不是 basename，避免误伤入口 main.js）。

| 文件 | 位置 | 桌面版 → 网站版 |
|---|---|---|
| App.vue | 侧栏底部 | 「离线运行中 · 数据在本机」→「数据层本地 · 调度层云端」 |
| App.vue | 顶栏标签① | 本地模型 / 本地模型加载中 → 调度层云端 / 云端链路连接中 |
| App.vue | 顶栏标签② | 离线 → 数据层本地 |
| App.vue | 顶栏提示 | 纯离线：全部能力由内置规则引擎完成，数据不出本机 → 数据层本地：台账、工单、手册都留在浏览器本地，不随叙述层上云 |
| App.vue | 三档运行模式提示 | 本地模型就绪 / 本地模型加载中 / 离线模式 → 云端叙述层已连接 / 正在连接云端叙述层… / 规则模式：未接入云端模型 |
| Settings.vue | 关于·运行方式 | 全离线 · 不联网、不调用任何云端大模型 API → 数据层本地 · 调度层云端（未接入时全程离线） |
| Settings.vue | 恢复出厂说明 | 随包的本地模型与示例手册不会被删除 → 随包的示例手册不会被删除 |
| registry.js | 侧栏菜单 | { path:'/model-hub', label:'本地模型', badge:'本地' } → { label:'AI 运行链路', badge:'云端' } |
| AIAssistant.vue | 6 处 | 模型润色说明、纯离线模式标签/提示、叙述块标题「本地模型解读 → 云端模型解读」、脚注「本地模型生成 · 数据未出本机 → 云端模型生成 · 数字仍由本机规则引擎核算」、降级话术「本地模型暂不可用 → 云端模型暂不可用」、「数据未出本机 → 结论仍由本机规则引擎给出」、流式占位「本地模型解读生成中… → 云端模型解读生成中…」 |
| LockScreen.vue | 副标题 / 脚注 | 本机离线运行 → 数据在本机；数据全部保存在本机 · 不联网 · 不上传 → 台账与工单保存在本机 · 不随叙述层上传 |
| demoRoutes/ai-line.js | 副标题 + 首步 + 模型档位那步 | 本地模型 → 云端叙述；target 由 .tier-card 改为 .cfg-card（那一页已换成接口配置卡） |
| demoRoutes/main.js | 副标题 + 开场白 + 「本地模型」那步 + 收尾 | 末段 本地模型 → 云端叙述；那步标题「断网可用，数据不出本机」→「数字本地算，措辞可上云」；收尾删掉「模型」 |
| meHandler（masterPersona.js） | 老师傅开场白 | 不联网 → 台账与工单不出本机 |
| AIAssistant.vue | 开场白 | 全程不联网 → 台账与工单不出本机 |
| Dashboard.vue | 首屏信息带第三格 | 数据本地不出网 → 台账不出本机 |

**不改的地方也是口径**：AlertCenter 的「规则引擎实时扫描 · 数据不出本机」、ExcelImportPanel 的「全部在本地完成，未联网」句句属实，保留；ModelWizard 的离线话术在网站版永不渲染（它要求 electronAPI.models 存在），也不改。

判据只有一条线：**说"数字/台账/工单在本机算、在本机存"的留着；说"这个软件不联网"的必须改。**

## 1.7 页面与路由（15 条，哈希路由）

侧栏 5 组 15 项，顺序与角标固定：

~~~
设备健康｜数据看板 /dashboard ｜设备台账 /equipment ｜设备病历 /medical-records〔体检〕
运维执行｜告警中心 /alert-center〔告警〕｜维保日历 /maintenance-calendar ｜工单管理 /workorder ｜复诊管理 /recheck〔闭环〕
AI 智能 ｜AI 助手 /ai-assistant ｜AI 运行链路 /model-hub〔云端〕｜维修规程库 /knowledge-base〔规程〕｜手册资料库 /documents〔文档〕
数据资产｜故障案例库 /fault-cases〔TOP〕｜备件库存 /parts-inventory〔联动〕｜操作日志 /logs
系统    ｜系统设置 /settings
~~~

兜底路由 /:pathMatch(.*)* → /dashboard（不白屏）。页面切换用 out-in 过渡。

## 1.8 数据与规则（一句话版）

- 11 张表：equipment / work_orders / maintenance_records / health_snapshots / knowledge_base / documents / fault_cases / parts_inventory / parts_transactions / operation_logs / meta。
- 健康分：100 − 四因子扣分（维保及时性上限 45、机龄上限 45、故障状态 30、数据完整度每缺一项 5）；A≥85 / B≥70 / C≥55 / D<55；超期>30 强制升 C、>45 强制升 D、故障状态强制升 D。
- 告警 8 条规则（3 条 critical / 4 条 warning / 1 条 info），带排序权重与标题模板。
- 工单状态机 5 态、完成时 6 件副作用（写病历 / 恢复状态+健康快照 / 排复诊 / 记日志 / AI 提炼知识草稿 / 沉淀故障案例）。
- 复诊：维修 +7 天、保养 +30 天、巡检不复诊；未通过则硬写 repair 重开单。
- 备件：只有维保记录填了 parts_used 才扣减；缺料判据 库存 ≤ 安全库存；采购建议 = 安全库存×2 − 现库存。
- 检索打分：手册名 +12、分类 +4、关键词 +3/+2、同义词 +2/+1、精选条目命中≥2 关键词 +6、正文相关度封顶 +8 —— 保证「写过规程的问题，规程必排在手册原文之前」。
- 演示数据：种子 20260912、mulberry32，60 台设备 / 69 张工单 / 352 条维保记录 / 290 条健康快照 / 17 项备件 / 18 张故障案例；实测分布：超期 17 台、重度超期 3 台、恶化中 3 台，等级 A28/B16/C8/D8。

## 1.9 内联资源清单（要"一模一样"，这些必须由原始素材提供）

| 资源 | 文件 | 大小 | 网站版处理 |
|---|---|---|---|
| 8 张设备实拍 | excavator / mining-truck / drill-rig / loader / crusher / roller / grader / bulldozer .jpg | 0.55~0.79 MB/张 | 由 equipmentPhoto shim 映射「类别 → data URI」，未知类别回退 excavator |
| 锁屏背景 | assets/lock-bg.jpg | 856 KB | 转 data URI 进 CSS |
| 手册 ×3 | manuals/sq10sk3q-manual、xca60e-spec、qy25k5d-spec（.pdf + .json） | 2.30 / 1.27 / 1.27 MB | PDF base64 + 文字层 JSON 内联，fetch shim 命中内存表 |
| SQLite wasm | sql-wasm.wasm | ~1.2 MB | base64，bridge 里 readWasm() 返回字节 |
| pdf.js worker | — | 1.61 MB | data:text/javascript;base64 |
| favicon | favicon.svg | 480 B | 内联成 data:image/svg+xml |

## 1.10 交付目录

~~~
矿山智工-网站版.html     应用本体，双击即用（21 MB）
启动（推荐）.cmd         起本地服务(8787) + 云端代理(8788) 并打开浏览器
start.mjs serve.mjs cloud-proxy.mjs   零依赖 Node 脚本
cloud.config.example.json             代理配置样例（baseUrl/apiKey/model/port/timeoutMs）
使用说明.md                           三种打开方式 / 接入云端 / 降级说明 / 与桌面版差异 / 排错表 / 文件清单
~~~

---

# 2. 复制给 DuMate 的提示词（整段复制下面这个代码块里的内容）

~~~~text
你现在要交付一个可以双击打开的单文件网页应用：「矿山智工 · 设备健康智能体（网站版）」。
这是一套矿山工程机械全生命周期运维工作台，页面、文案、配色、数据、规则都要与下面的规格逐条一致。
请一次性做完，不要停下来问我"要不要继续"；遇到规格没写到的地方，按同一条设计线自行决定，并在交付说明里列出来。

==============================
零、三条铁律（违反任何一条就算没做完）
==============================
1. 数字全部由确定性规则引擎算出。任何模型不许算数、不许估算、不许新增数字；模型只允许把「已经核实的结论」改写成人话。
2. 只有"把结论说成人话"这一步可以接云端。未配置云端接口时：零外呼、零请求，全部功能可用。
3. 任何写库动作（建单 / 改状态 / 记维保 / 扣库存 / 写知识库）必须先出「理解卡」让用户点确认，确认后才落库；写错可撤销（撤销栈 20 条、跨会话保留、带变更检测）。

==============================
一、交付物（一个都不能少）
==============================
1. 矿山智工-网站版.html —— 单文件、双击（file://）即可运行。不许依赖任何外部 CDN、字体、图标、接口；所有脚本、样式、图片、字体、手册都必须内联。
2. 启动（推荐）.cmd —— 双击后：chcp 65001 → 检测 Node（没有就打印中文提示并 pause）→ node start.mjs。
3. start.mjs / serve.mjs / cloud-proxy.mjs —— 零依赖 Node 脚本（只用 Node 内置模块）：
   - serve.mjs：默认 8787 端口提供页面（--port 可改、--html 可指定别处路径）；
   - cloud-proxy.mjs：默认 8788 端口转发 /chat/completions，补 CORS 头；读同目录 cloud.config.json（baseUrl/apiKey/model/port/timeoutMs），Key 可交给它代持；
   - start.mjs：两个都起并自动打开浏览器（--no-open 则不打开）。
4. cloud.config.example.json —— 只放占位值，绝不出现真 Key：
   { "baseUrl": "https://你的网关地址/v1", "apiKey": "sk-在这里填你的密钥", "model": "你的模型名", "port": 8788, "timeoutMs": 120000 }
5. 使用说明.md —— 必须写全：三种打开方式（直接双击 / 双击 .cmd / 自己起服务）、接入云端的三项配置与「由代理代持 Key」的用法、没有 Key / 断网 / 接口挂了的降级行为、与桌面版的差异表（数据存哪、叙述层、断网时、界面锁、手册 PDF）、单文件 HTML 的固有代价（CSP 放开 script-src 'unsafe-inline' 与 connect-src *）、排错表、文件清单。
6. 源码工程 —— 用 Vite 把上面的 HTML 构建出来（见第十一节）。

==============================
二、技术栈（版本尽量对齐，差异要写在交付说明里）
==============================
Vue 3.5 + vue-router 4（createWebHashHistory 哈希路由）+ Pinia；
Element Plus 2.14（中文 locale zh-cn）+ @element-plus/icons-vue（白名单注册，不要全量遍历）；
ECharts 6 + vue-echarts（图表）；driver.js（引导演示）；pdfjs-dist 6（手册原文 + 逐页文字层）；
xlsx(SheetJS) 0.20.3（Excel 解析）；mammoth（Word 解析）；sql.js 1.14（SQLite WASM）作本地数据库；
gsap 做动效；Vite 8 + @vitejs/plugin-vue + unplugin-auto-import + unplugin-vue-components。

==============================
三、视觉总纲（最重要的一节，先记死）
==============================
这是一套克制的工业蓝工具界面，不是营销页。主色是很深的「深空航蓝」#0b3a82；只有左侧边栏是深色，其余全浅色；靠留白 + 细边框 + 一层很轻的阴影分层。

三条禁令，违反一条就算没改完：
1. 不许出现 Element Plus 默认蓝 #409eff 及其派生色（我会在代码里搜 #409eff，必须搜不到）。
2. 不许霓虹光晕、玻璃拟态（backdrop-filter 毛玻璃）、大圆角渐变按钮、发光描边。
3. 不许把整页做成深色。只有侧栏深色，顶栏白色，内容区 #eef2f8。

骨架三个数必须准：
- 侧边栏固定宽 230px，背景 linear-gradient(180deg, #0b3a82 0%, #072057 100%)，上面叠一层 24×24 装饰网格（横竖各一层 1px 线，线色 rgba(11,58,130,0.045)）；
- 顶栏高 56px，白底，下边框 1px #dde4ef，左右内边距 24px；
- 内容区底色 #eef2f8。

设计令牌（写进 :root，组件只许引用变量，不许散落硬编码颜色）：
~~~css
:root{
  /* 字体与字级 */
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  --fs-h1:24px; --fs-h2:18px; --fs-h3:16px; --fs-body:15px; --fs-sm:13.5px; --fs-xs:12.5px; --fs-2xs:11.5px;
  --lh-tight:1.3; --lh-body:1.66; --weight-md:500; --weight-sb:600; --weight-bd:700;
  /* 主色·深空航蓝 */
  --accent:#0b3a82; --accent-hover:#0a328f; --accent-active:#082a78; --accent-soft:#e8effb;
  --accent-line:#c7d6ef; --accent-dark:#072057; --accent-contrast:#ffffff; --accent-mid:#3d5f9c;
  /* 信号青 */
  --signal:#0bb4c4; --signal-hover:#0aa2b1; --signal-soft:#e3f7f9; --signal-line:#a6e3e9; --signal-bright:#7de8f2;
  /* 琥珀（超期）/ 翠绿（健康）/ 危险 */
  --amber:#e0a020; --amber-soft:#fdf3dc; --amber-line:#f1d99a;
  --emerald:#12a06b; --emerald-soft:#e7f7f0; --emerald-line:#aee7cf;
  --danger:#e0413e; --danger-soft:#fdecec; --danger-line:#f6c9c8;
  /* 中性墨色 */
  --ink:#0a1326; --ink-2:#2a3852; --ink-3:#5a6779; --ink-4:#8a95a7; --ink-on-accent:#ffffff;
  /* 文字四档 */
  --text-1:#0a1326; --text-2:#3d4b63; --text-3:#57647a; --text-mute:#67738a;
  /* 状态色·文字版（彩色文字一律用这组，绝不拿上面的面色当字色） */
  --success-ink:#0b7a51; --warn-ink:#8a5d0a; --danger-ink:#b33431; --signal-ink:#0a7079;
  /* 深色底上的文字 */
  --on-dark-1:#e8eefb; --on-dark-2:#a7b5cf; --on-dark-3:#8899b4;
  --danger-on-dark:#ec7d7b; --emerald-on-dark:#4db68d; --amber-on-dark:#e8b64f;
  /* 表面 */
  --bg:#eef2f8; --bg-sunken:#e6ecf5; --card:#ffffff; --card-2:#fafcff;
  --line:#dde4ef; --line-2:#ebf0f7; --line-strong:#c8d2e2;
  --chrome-bg:#ffffff; --chrome-bg-2:#fafcff; --chrome-border:#dde4ef;
  --chrome-ink:#0a1326; --chrome-ink-2:#2a3852; --chrome-ink-3:#8a95a7;
  --chrome-hover:#eef3fc; --chrome-sub:#e6ecf5;
  --grid-color:rgba(11,58,130,0.045);
  /* 唯一的渐变（只用于首屏信息条） */
  --grad-strip:linear-gradient(120deg,#0b3a82 0%,#1457b3 70%,#1c6bd4 100%);
  --accent-glass:rgba(11,58,130,0.05); --accent-glass-strong:rgba(11,58,130,0.14); --accent-shadow:rgba(11,58,130,0.12);
  /* 圆角 / 阴影 / 动效 / 间距 */
  --r-lg:18px; --r:13px; --r-sm:10px; --r-xs:7px; --r-pill:999px;
  --sh-xs:0 1px 2px rgba(16,24,40,.04);
  --sh-sm:0 1px 2px rgba(16,24,40,.04),0 4px 12px rgba(16,24,40,.06);
  --sh-md:0 6px 14px -3px rgba(16,24,40,.08),0 14px 32px -8px rgba(16,24,40,.10);
  --sh-kpi:0 1px 3px rgba(16,24,40,.04),0 8px 22px -8px rgba(16,24,40,.08);
  --sh-focus:0 0 0 3px rgba(11,58,130,.26);
  --ease-out:cubic-bezier(.16,1,.3,1); --dur-fast:130ms; --dur:200ms;
  --sp-1:4px; --sp-2:8px; --sp-3:12px; --sp-4:16px; --sp-5:20px; --sp-6:24px; --sp-8:32px; --sp-10:40px;
  /* 健康等级色（产品门面，照抄）：做徽标底时配白字，做卡片上的彩色分数时同色 */
  --level-a:var(--success-ink); --level-b:var(--accent-mid); --level-c:var(--warn-ink); --level-d:var(--danger-ink);
  /* Element Plus 变量覆写（节选，全部照此口径改） */
  --el-color-primary:#0b3a82; --el-color-primary-light-3:#3d5f9c; --el-color-primary-light-5:#6d86b8;
  --el-color-primary-light-7:#9db0d3; --el-color-primary-light-8:#b9c6e2; --el-color-primary-light-9:#e8effb; --el-color-primary-dark-2:#082a78;
  --el-color-success:#12a06b; --el-color-warning:#e0a020; --el-color-danger:#e0413e; --el-color-info:#8a95a7;
  --el-text-color-primary:#0a1326; --el-text-color-regular:#2a3852; --el-text-color-secondary:#5a6779; --el-text-color-placeholder:#67738a;
  --el-border-color:#dde4ef; --el-border-color-light:#ebf0f7; --el-bg-color:#ffffff; --el-bg-color-page:#eef2f8;
  --el-border-radius-base:10px; --el-border-radius-small:8px; --el-border-radius-round:999px;
  --el-table-header-bg-color:var(--chrome-sub); --el-table-header-text-color:var(--ink-2); --el-table-row-hover-bg-color:var(--chrome-hover);
}
~~~
另外单独一个 :root 放健康等级色：--level-a/b/c/d 分别取 --success-ink/--accent-mid/--warn-ink/--danger-ink，--level-text-a/b/c/d 浅色下同值；再做工具类 .lv-a/.lv-b/.lv-c/.lv-d，各给 --lv 与 --lv-text：徽标底用 --lv + 白字，卡片上的彩色分数与圆环用 --lv-text（深色下 --level-text-* 换成 #4db68d/#6d8fd0/#e8b64f/#ec7d7b）。
色彩主题变体（html[data-color]）：blue 为默认不写属性；工程绿 green --accent #1a6b3c / hover #1b7542 / active #166034 / soft #e8f5ee / line #b8dfc8 / dark #0f4d2b / mid #3d8a5c，--signal #2ecc71 / #27ae60 / #eafaf1 / #a3e4be / ink #1a7a42；矿石橙 orange --accent #a0522d / #b05a32 / #904a28 / #fdf0e8 / #f0c8ad / #7a3e22 / mid #b87050，--signal #f39c12 / #e08e0e / #fef9ec / #f7d78e / ink #a06a0c；警示红 red --accent #8b1a1a / #9c2020 / #7a1616 / #fdecec / #f0b8b8 / #6a1212 / mid #a84040，--signal #e74c3c / #d44336 / #fdf0ef / #f0a0a0 / ink #a03030。每套都覆写 --grad-strip、--grid-color、--sh-focus、--accent-glass(-strong)、--accent-shadow 与 Element Plus primary 系列，并且各自还有一份 data-theme="dark" 的叠加值（例如橙色深色 --accent #d08060、--signal #f0b050）。
深色主题：html[data-theme="dark"] 同时给 html 加 class="dark"。要点：--ink/--text-1 取 --on-dark-1、--ink-2/--text-2 取 --on-dark-2、--text-3 #8fa0bb、--ink-4 #64748f、--text-mute #8a99b4；--success-ink/--warn-ink/--danger-ink 分别换成 --emerald-on-dark/--amber-on-dark/--danger-on-dark，--signal-ink 换成 --signal-bright；--accent #6fa3e8 / hover #7fb0ec / active #5f97e0 / soft #1a2a4d / line #3a5f96 / mid #6d8fd0，--signal #5ad8e6；软底 --signal-soft #0d2730 / line #1e5660、--amber-soft #2a2410 / line #5c4a1e、--emerald-soft #0d2b1e / line #1f5c41、--danger-soft #33181a / line #6e3030；表面 --bg #0d1526、--bg-sunken #0a1120、--card #151f33、--card-2 #19253c、--line #26334d、--line-2 #1c2740、--line-strong #34435f、--chrome-bg #121b30、--chrome-bg-2 #16213a、--chrome-border #26334d、--chrome-hover #1d2b47、--chrome-sub #1a2744；装饰 --grid-color rgba(125,232,242,.05)、--grad-strip linear-gradient(120deg,#1457b3 0%,#1c6bd4 60%,#2567c4 100%)；阴影改纯黑（xs .28 / sm .3+.34 / md .4+.46）；--sh-focus 0 0 0 3px rgba(28,107,212,.45)；Element Plus 暗色 css-vars 一并加载，并把 primary solid 底压回 #1c6bd4（hover #2a7ae0 / active #1457b3）、success/warning/danger/info 的 solid 底分别用 #0b7a51/#0a5d0a?（按 --warn-ink 系列 #8a5d0a）/ #b33431 / #5f6d88，成功后 .el-tag--dark 的底/边/字用 #0d2b1e/#1f5c41/#4db68d、#2a2410/#5c4a1e/#e8b64f、#33181a/#6e3030/#ec7d7b、#232c40/#3d485d/#8a99b4，单选/复选/开关选中色 #1c6bd4，侧栏渐变改 linear-gradient(180deg,#1c6bd4 0%,#0a1326 100%)。
首帧必须先按 localStorage 的 ks:theme / ks:color 写好 data-theme 与 data-color（写在 index.html 的同步脚本里），避免深色用户闪一帧白。

==============================
四、侧边栏与顶栏（照抄）
==============================
Logo 块：左边 36×36 圆角方块，底色 rgba(11,180,196,0.16)、描边 1px rgba(11,180,196,0.35)、图标色 #7de8f2；右边两行——主标题「矿山智工」17px/700/字间距 2px/白色，副标题「设备健康智能体」10.5px/白 66%。
下面是搜索框（占位「搜索功能…」）与「常用」分组（可钉住，星标切换）。
五个分组、十五项，顺序、名称、角标必须一致：
- 设备健康：数据看板 / 设备台账 / 设备病历〔体检〕
- 运维执行：告警中心〔告警〕/ 维保日历 / 工单管理 / 复诊管理〔闭环〕
- AI 智能：AI 助手 / AI 运行链路〔云端〕/ 维修规程库〔规程〕/ 手册资料库〔文档〕
- 数据资产：故障案例库〔TOP〕/ 备件库存〔联动〕/ 操作日志
- 系统：系统设置
导航项：内边距 6px 14px、外边距 1px 8px、圆角 9px、字号 13.5px、文字白色 72%、图标 16px；左侧 border-left 3px solid transparent 预留竖条位置；transition 只列 transform/background/color/box-shadow，各 0.22s var(--ease-out)。
选中态除底色外再加一段入场动画 navActiveIn 0.34s cubic-bezier(.16,1,.3,1)：从 opacity .72 / translateX(-5px) / scale(.985) 到 1 / 0 / 1。
角标 .nav-badge：底色 var(--signal-ink)（不要用 rgba(11,180,196,.85)，那样白字只有 2.5:1），圆角 999px、字号 10px、高 17px。
其它骨架细节：侧栏 Logo 块 padding 18px 16px、下边框 1px rgba(255,255,255,.08)；导航搜索框 margin 12px 12px 4px、padding 6px 10px、圆角 9px、底 rgba(255,255,255,.08)、边 1px rgba(255,255,255,.1)，聚焦时边框 rgba(11,180,196,.5)；侧栏底部 padding 14px 16px、上边框 1px rgba(255,255,255,.08)，版本号/署名 10.5px 白 58%；「重置演示数据」「撤销上一步录入」的选择器要写足三层（.aside-footer .el-button.reset-btn），否则会被 .el-button.is-link 覆盖成看不见；侧栏状态点 .dot-green 6×6px 圆、色 var(--emerald)、外发光 3px rgba(18,160,107,.25)、2s 呼吸。
内容区 .app-main padding 20px；页面切换过渡 .fade-slide 0.25s ease（进入 opacity 0 / translateY(12px)，离开 opacity 0 / translateY(-12px)）。
窄屏响应式（≤1024px）：侧栏收到 64px 只留图标，隐藏 Logo 文字/副标题/搜索/分组标题/导航文字与角标/底部元信息，导航项居中；顶栏内边距 0 16px；内容区 12px。
落盘失败时侧栏存储行变警示色（#ff9a9a）并加 600 字重。
悬停：底色 rgba(255,255,255,0.1)、文字纯白、整体右移 3px、阴影 0 4px 14px rgba(0,0,0,0.12)、图标放大 1.12 倍并左转 3 度。
选中：底色 rgba(11,180,196,0.14)、文字纯白且 600 字重、**左侧一条 3px 青色竖条（#0bb4c4）——这条竖条是整套 UI 最强的识别特征，务必保留。**
组标题：10.5px / 600 / 字间距 1.5px / 白色 60%。
侧栏底部自上而下：当前身份行（启用应用锁时才渲染）、「● 数据层本地 · 调度层云端」（点在前，12px，#7de8f2）、存储行、「撤销上一步录入」（有可撤销项时）、「重置演示数据」、版本号 v{版本}、署名「石家庄铁道大学 · 孔德尚」。

顶栏：左＝面包屑「首页 / 当前页名」+ 全局搜索框（占位「搜索设备、工单、维保记录...」，按「设备」「工单」「维保记录」三组出下拉结果）；右＝「引导演示」按钮（小号、primary、plain、带下拉箭头，菜单里是可切换的演示路线）+ 两个状态标签——「调度层云端」（未接入时显示「规则模式」/连接中显示「云端链路连接中」）与「数据层本地」。
顶栏标签的悬停说明必须是：「数据层本地：台账、工单、手册都留在浏览器本地，不随叙述层上云」「云端叙述层已连接：数字仍由本地规则引擎算，只有措辞上云」「规则模式：未接入云端模型，AI 用内置规则引擎作答，全部离线」。

组件规范：
- 卡片：白底、圆角 13px、边框 1px #dde4ef、阴影 xs 档、卡头与卡体之间 1px #ebf0f7 分隔。
- 表格：表头底色 #e6ecf5、表头文字 #2a3852、行悬停 #eef3fc、单元格上下内边距 8px（默认太松，一屏看不全）；数字列一律 font-variant-numeric: tabular-nums；空单元格显示灰色「—」，不留白。
- 按钮圆角 10px；标签小号圆角，文字用「状态色·文字版」那组。
- 图表用 ECharts：主色 #0b3a82、对比色 #0bb4c4、警示 #e0a020、健康 #12a06b；背景透明、网格线极淡；不要 3D、不要发光。
- 滚动条宽 8px，滑块 #c8d2e2 胶囊，悬停 #8a95a7，轨道透明。
- 动效缓动用 cubic-bezier(.16,1,.3,1)，时长 130ms / 200ms。
- 数字用「滚动上涨」动画（可复用的 AnimatedNumber 组件）。
- 全局：body 字号 var(--fs-body)、行高 1.5；侧栏那层装饰网格用 background-size 24px 24px；滚动条宽 8px、滑块 var(--line-strong) 胶囊、轨道透明；键盘焦点环 :where(a,button,[role=button],[tabindex],summary):focus-visible 用 outline 2px solid var(--accent)、offset 2px，侧栏内改 --signal；prefers-reduced-motion 下动效全收。
- 表格：数字列 tabular-nums；.el-table 单元格上下内边距 8px；空单元格用 ::after 显示灰色「—」（content '—'，色 var(--text-mute)），不留白。
- 对比度修正（容易漏）：在 .el-tag / .el-button / .el-link / .el-message / .el-alert / .el-badge 内部把 --el-color-success/warning/danger/info 重定为 --success-ink / --warn-ink / --danger-ink / --text-3（彩色文字永远用这组"文字版"色，绝不拿面积色当字色）。这条依赖 tokens.css 引入晚于 Element Plus 样式，改引入顺序就失效。

==============================
五、十五个页面（逐页规格）
==============================
【1 数据看板 /dashboard】本页没有任何表格，全部是卡片与清单。
首屏一条蓝色渐变信息带（全站唯一用渐变处），内含三段（图标+主标题+副文案）：「预计停机损失 ¥… 万/日」（副文案「D 级设备逐台现算」）、「N 台需立即处置」（副文案「N 台维保超期」）、「台账不出本机」（副文案「规则引擎实时计算」）；信息带最右是「AI 一键周报」按钮。
往下依次：三张洞察卡（每张顶部 3px 彩色条，配大号百分比、一条趋势细线、一句建议：设备可用率 / 维保执行率 / 故障集中度）；预警摘要条（橙底，「N 条严重预警 · N 条注意 · N 条提示 | …」，右侧「查看全部」）；「健康等级分布」（分段比例条 + 图例「A 级 N 台 · N%」四段）；「重点关注设备」（四张实拍照片卡，左上角「X 级」角标、右上状态标、设备名、健康分、损失文案，按健康分升序、只留 D 级与超期 45 天以上，卡上写明"为什么是它"）；一行两列（4 张统计卡 2×2 + 「设备状态分布」环形图）；三列行一（「今日待办」/「维保执行趋势」/「维保超期提醒」）；整行「高频故障 TOP」（横向条形排行，点一行展开原始记录原文，可「收起」）；三列行二（「复诊闭环率」圆环 / 「健康恶化预警」/ 「在管设备品牌分布」）；最后整行「最近操作」时间线。

【2 设备台账 /equipment】卡片头「设备台账」+ 搜索框（占位「搜索设备名称、型号...」）+「新增设备」按钮；下面「健康度概览」横条，四个环形，文案「优 A / 良 B / 预警 C / 严重 D」。
主区是设备卡片网格，不是表格。每张卡：照片（左上角「X 级 · Y 分」角标、右上状态标）→ 设备名 + 类别标签 → 型号 · 位置 → 健康分进度条 → 「上次维保：…」+ 维保状态标签 → 一行四个链接按钮「详情 / 记录维保 / 体检 / 编辑」。
点卡片进整页详情视图（不是抽屉、不是弹窗）：头部「返回列表」+「{设备名} — 设备画像」+ 等级标签 + 「设备身份证」「生成体检报告」两个按钮；左栏四张卡（基本信息 / 健康度四因子〔副标题「每项均标注计算式，可追溯」〕/ 健康分趋势 / 关联工单），右栏一张「维保时间轴」卡（右上「新增维保记录」）。
「体检报告」是 880px 宽的抽屉，工具栏写「设备体检报告 · 本地离线生成 · 每个数字可溯源」，右侧三个按钮「打印 / 导出 PDF」「一键生成维保工单」「关闭」。

【3 设备病历 /medical-records】顶部「选择设备」下拉（占位「搜索设备名称 / 型号」），选中后展开设备概览（照片 + 等级徽标 + 四因子横条 + 右侧大号分数 + 迷你折线）。下面一条 5 格统计条：「历史体检」「最近体检」「首次体检」「历史最高分」「历史最低分」。主体两栏：左栏「体检报告（{设备名}）」（右上「重新生成」「打印 / 导出 PDF」）；右栏「健康病历（历史快照）」——本页唯一的表格，列依次「体检日期」「健康分」「等级」「与上次变化」「备注」。

【4 告警中心 /alert-center】顶部四格：「未处置告警」「高危（D 级 / 超期 45 天+ / 极高频故障）」「已处置率」，第四格是操作块（「重置处置记录」按钮 + 小字「规则引擎实时扫描 · 数据不出本机」）。主卡标题「告警时间线（按风险从高到低）」，右侧标签「每条告警可一键生成工单 → 进入运维闭环」。
它是一列清单，不是表格。每条：左侧一道色条（危险红 / 警示橙）→ 圆形图标 → 设备缩略图 → 主信息（类型标签、设备名、型号、数值、建议文案）→ 右侧按钮组。行内按钮按条件出现：「去补货」「去复诊」「生成工单」「标记已处理」（链接按钮）、「忽略」。

【5 维保日历 /maintenance-calendar】卡片头「维保日历」，右侧「上一月 / {年}月{月}月 / 下一月」三个控件 + 「今天」按钮。图例五项：「已超期」「今日到期」「即将到期」「计划维保」「无维保记录」。42 格月历，星期头「日 一 二 三 四 五 六」；每格最多排 3 条设备标签，超出显示「+N 更多」；今日那格圆形高亮。点日期后下方出现第二张卡「{日期} 维保计划」（右上角标签「N 条记录」），每行给设备名、类型标签、上次维保、周期、到期日、剩余或超期天数，右侧「紧急建单」（已超期）/「发起建单」。

【6 工单管理 /workorder】卡片头「工单管理」，右侧状态筛选按钮：「全部 (n)」「待派单 (n)」「已派单 (n)」「处理中 (n)」「已完成 (n)」，再右「新建工单」。
表格列：「工单号」「标题」「关联设备」「类型」「优先级」「状态」「复诊」「来源」「创建时间」「操作」；「复诊」列是徽标「待复诊 / 已复诊」，空值「—」；「操作」列按钮按状态出现：「详情」「派单」「开始处理」「完成」「删除」。
点「详情」开抽屉「工单 #N 详情」：标题 → 标签组 → 生命周期链路「报修 → 派单 → 维修 → 复检 → 归档」→ 字段表（关联设备 / 问题描述 / 创建时间 / 完成时间 / 复诊）→ 三个分区「关联设备状态」（健康分圆环 + 是否超期徽标）、「该设备最近维保记录」（时间线）、「AI 相关知识推荐」（带「相关度 N%」和「引用到工单备注」按钮）。抽屉底部「关闭」「标记已复诊」「复诊未通过」等。另有「派单」「新建工单」两个对话框。

【7 复诊管理 /recheck】顶部四张统计卡：「应复诊任务」「已完成复诊」「待复诊」「复诊闭环率」。主卡标题「复诊任务（诊断 → 治疗 → 复查闭环）」，标签「工单完成时自动生成 · 维修 +7 天 / 保养 +30 天」。表格列「设备」「复诊内容」「复诊日期」「是否到期」「操作」；「是否到期」徽标「已到期 / 未到期」；操作列三个按钮「标记已复诊」「未通过」「无需复诊」。

【8 AI 助手 /ai-assistant】顶部两个标签页：「AI 智能问答」「Excel 智能解析」。
问答页左右分栏：左栏可收起的「AI 输入」面板，含「语音录入工单」（带「演示样例」标签，按钮「填入示例转写」）与「拍照识别巡检单」（带「演示样例」标签，按钮「选择图片（填入示例结果）」）；右栏对话卡「AI 智能问答」，右上角依次「收起输入」「导出对话」「清空对话」「模型润色」开关，加两个标签。
消息气泡：用户消息靠右（头像用主色），助手靠左（头像用翠绿）。助手气泡内部顺序：可折叠的「智工分析过程」块（右侧「展开 ▾」）→ 正文 → 理解卡「我理解你要做这些操作」（右上状态标签「需先确认设备」/「待确认」；内含歧义候选按钮「「{原话}」匹配到多台设备，请确认是哪一台：」、逐项明细〔故障现象 / 维保内容 / 目标工单 / 状态改为 / 写入知识库 / 日期 / 识别依据 / 原话〕、「确认后将同时发生：」列表、底部「确认写入」「取消」两个按钮；歧义未消时确认按钮必须禁用并提示「存在歧义或预检未通过，请先处理上方提示」）。
叙述块：桌面版叫「本地模型解读 · 数据未出本机」，网站版必须改成「**云端模型解读**」与「**云端模型生成 · 数字仍由本机规则引擎核算**」；流式占位「云端模型解读生成中…」。降级时在回答顶部如实显示一行提示条（虚线框 + 淡蓝底）：「本次叙述未通过数字一致性校验，已回退 · 结论仍由本机规则引擎给出」/「本次叙述未通过形状检查（模型没有复述结论），已回退为内置结论 · 结论仍由本机规则引擎给出」/「云端模型暂不可用，本次由内置规则叙述 · 结论仍由本机规则引擎给出」。
输入框占位「试试问：6号钻机上次保养是什么时候？/ 哪些设备维保已超期？」，右侧「提问」按钮；下方一排「快捷提问：」标签 + 「更多问题 ▾」。开场白结尾写「所有数字均由本机规则引擎实时计算，台账与工单不出本机。」

【9 AI 运行链路 /model-hub】这一页在桌面版叫「本地模型」，网站版整页替换成「AI 运行链路」，内容照下面做：
抬头 hero（左侧状态点 + 标题「AI 运行链路」+ 标签「云端已连接 / 规则模式」，下面一行 cloud.reason，再下面三个徽标「数据层本地」「数字本地算」「措辞可上云」；右侧按钮「去 AI 助手问一句」）。
状态行：规则引擎：就绪 · 检索：N 份手册 / N 条切片 · 叙述层：云端已连接 / 规则模式（未配置）。
运行链路卡：「前两段算数字，第三段给出处，第四段只管措辞」——四段卡片 + 箭头：①规则引擎 ②检索 ③手册原文 ④云端叙述；底部注释「换的只是最后一段。前三段在浏览器里跑——健康分、停机损失、手册页码全部来自规则与检索，可逐项复算；云端模型拿到的只是已经核实过的结论，它没有数据库，也不参与任何计算。」
下半屏左右两栏：左栏「云端接口」配置卡（字段：启用云端叙述层开关、接口地址、模型名、API Key、Key 由代理代持开关、温度滑块 0~1 步长 0.05、最长回复 tokens 默认 256，按钮「测试连接」「保存配置」「清空」，测试结果行显示「已连通 · N ms · 回包 xx」或错误文案）；右栏自测说明（护栏：数字必须是原结论数字的子集）。
配置存 localStorage 键 ks:cloud-llm，结构 { enabled:true, baseUrl:'', model:'', apiKey:'', keyless:false, temperature:0.2, maxTokens:256 }。

【10 维修规程库 /knowledge-base】顶部大标题「本地维保规程库」，副标题「共 N 条可溯源规程 · N 个分类 · 全部存储在本机」。右侧一排：「全部」「已确认」「AI 草稿」三个切换 + 「重置为默认」+「新增条目」。下面一条现场演示提示条。表格列「条目标题」「分类」「关键词」「来源」「频次」「操作」；「条目标题」内含「AI 草稿」/「已确认」状态标签；操作列「查看」，AI 草稿另有「确认采纳」「删除」。点行开只读详情抽屉（字段：关键词 / 来源 / 典型现象 / 可能原因 / 处置步骤）。另有新增/编辑对话框（表单项：标题 / 分类 / 关键词 / 典型现象 / 可能原因 / 处置步骤 / 来源）。

【11 手册资料库 /documents】顶部三张统计卡「手册资料」「可问答（已提取文字层）」「累计页数」。表格卡标题「手册资料库 · 随时查看 + 随时提问」，右上「添加手册（PDF）」。列「标题」「机型」「可问答」「大小」「添加时间」「操作」；「可问答」显示「可问答（N 页）」或「仅查看」；操作列「查看原文」+ 删除。空数据文案：「还没有手册。添加一份徐工机型使用/维修手册 PDF，即可随时查看原文、随时向 AI 提问（回答带页码出处）」。查看原文用 pdf.js 渲染并支持翻页。

【12 故障案例库 /fault-cases】顶部三张统计卡「自动分类样本（本地真实记录）」「系统分类」「TOP1 系统」。区块一「最新自动沉淀案例（维修工单完工自动归档）」：卡片网格，每张显示分类标签、设备名、日期，三行「症状」「原因」「处理」，底部「来源工单 #N」。区块二「高频故障案例库（数据沉淀 → 反哺）」：横向排行条，点一行展开「{系统名} 共 N 条原文」，展开区小表格列「来源」「设备」「故障描述（原文）」「日期」。

【13 备件库存 /parts-inventory】顶部四格「库存件数」「备件种类」「缺料预警（≤安全库存）」+ 操作块（「新增备件」「采购建议单」）。「缺料预警（已联动告警中心）」卡片网格，每张显示备件名、库存 / 安全库存、进度条、「立即入库」。两张表格：「备件台账（维保/维修领用自动扣减）」列「备件名称」「类别」「库存」「状态」「单价」「操作」，状态徽标「缺料 / 充足」，操作「入库」「出库」「流水」；「最近出入库流水」列「时间」「备件」「方向」「数量」「来源」。四个对话框：入库/出库、新增备件、采购建议单（内含表格 备件 / 现有库存 / 安全库存 / 建议采购量 / 预计金额，底部「合计建议采购 N 件，预计 ¥…」）、出入库流水。

【14 操作日志 /logs】单张卡「操作日志（全量留痕）」，右上筛选下拉（占位「全部来源」）+ 标签「共 N 条」。主体时间线，每条含时间戳、来源标签、内容文字，最右侧操作人（人像图标 + 姓名，没署名时「未署名」）。空数据文案「暂无操作记录」。日志保留最近 500 条。

【15 系统设置 /settings】自上而下七张卡：「外观 · 主题」（浅色/深色/跟随系统 + 四种色彩主题 默认蓝/工程绿/矿石橙/警示红）、「应用锁（本机界面锁）」（启用开关、账号列表、PIN、空闲自动锁时长、立即锁定）、「AI 助手 · 老师傅模式与排查经验」（老师傅模式开关，默认关）、「系统设置 · 演示参数（可审计口径）」、「数据备份与迁移（一键换机）」（网页版导出/导入 .mbak 文件）、「恢复到出厂设置」、「关于本软件」。关于卡的字段行：软件名称 / 当前版本 / 开发者「孔德尚」/ 所在单位「石家庄铁道大学」/ 运行方式「数据层本地 · 调度层云端：台账、工单、手册留在浏览器本地；未接入云端模型时全程离线」/ 许可。恢复出厂说明里写「随包的示例手册不会被删除（它属于内置内容，不是你的数据）」。

==============================
五之补、锁屏、体检报告、引导浮层（另外三份样式与一处门禁）
==============================
锁屏（与首启设锁共用一套，全部选择器挂在 .lock-screen 下）：底色 #1a1712（防止背景图解码前闪白），背景图用随包的 lock-bg.jpg（原图 2730×1536，裁掉底部 116 行去掉水印后为 2730×1420，center/cover），上面叠一层 105deg 的 rgba(20,16,12,.06→.28) 暗角。卡片靠右（padding-right clamp(20px,4vw,64px)），宽 300px、max-width 80vw、内边距 28px 26px 26px、圆角 18px、backdrop-filter blur(20px) saturate(1.35)、底色 rgba(24,22,18,.82)。令牌前缀 --lk-：--lk-accent #f0a94e、--lk-accent-strong #e8962f、--lk-ink #f6f1e8、--lk-muted rgba(246,241,232,.68)、--lk-dim rgba(246,241,232,.62)、--lk-field rgba(255,255,255,.10)、--lk-field-border rgba(255,255,255,.40)、--lk-danger #ff8a7a、--lk-card rgba(24,22,18,.82)、--lk-card-border rgba(255,255,255,.16)；输入框高 42px、主按钮 44px/14.5px/字间距 2px、次按钮 40px；≤720px 改居中、卡片占满。这套 --lk-* 刻意不跟随浅/深主题。
体检报告样式：独立一份全局样式（不能用 scoped，因为报告 HTML 是运行时拼接后 v-html 渲染 + window.print()）。.health-report 13px/1.7 白底；h1 22px/字间距 2px；h2 15px 带 3px 主色左竖条；页头下边框 2px 主色；右侧等级徽标 92×92px 圆 + 3px 边框、分数 30px/800；元信息三列 grid；结论块左侧 4px 色条；因子两列；进度条高 6px；趋势图高 110px；停机损失数字 32px/800 危险色；「紧急」小标 10px 白字压危险色。打印时：隐藏 body 其余内容、抽屉改 static、@page { size: A4; margin: 20mm 15mm }，并避免卡片被分页切断（关键块 break-inside: avoid）；深色主题下报告区强制回到浅色（纸张观感）。
引导浮层（driver.js）：driver.css 是运行时动态引入的，覆盖样式必须写重复类名提优先级（.driver-popover.driver-popover、.driver-popover .driver-popover-title）。卡片：底 var(--card)、字 var(--text-1)、圆角 var(--r)、阴影 var(--sh-md)、边框 1px var(--line)、内边距 16px 18px、最大宽 320px；标题 15px/600；正文 13px/1.65 var(--text-2)；进度 12px tabular-nums var(--text-3)；页脚按钮边 var(--line-strong)、圆角 var(--r-xs)、内边距 5px 12px。箭头只覆盖当前那一侧（border-width 6px，按 side-left/right/top/bottom 分别给 --card 色），写 border-color 会变成方块。
应用锁门禁：未解锁时业务数据一律不装载（数据库、store、路由、模型预热全部不发生）——这是结构保证，不是靠 v-if 挡；空闲自动锁默认 30 分钟，到点先落盘再 location.reload()；PIN 用哈希存储；顶栏/侧栏/日志三处的"操作人"必须是同一个口径。

==============================
六、数据层（11 张表，字段照抄）
==============================
本地数据库用 sql.js(SQLite WASM)，落盘到 IndexedDB（失败退 localStorage）。表与关键字段：
1. equipment：id、name、model、category、location、purchase_date、status(running/idle/maintenance/fault)、maintenance_cycle_days(默认 90)、last_maintenance_date、aliases、notes、created_at、updated_at。
2. work_orders：id（演示数据从 1001 起）、equipment_id、equipment_name、title、description、type(maintenance/repair/inspection)、priority(urgent/high/normal/low)、status(pending/assigned/processing/completed/cancelled)、source(manual/voice/ocr/excel/alert/recheck)、assigned_to、created_at、completed_at、recheck_date、recheck_status(pending/done/not_needed)、archived_at。
3. maintenance_records：id、equipment_id、type(定期保养/故障维修/部件更换/巡检)、description、parts_used（顿号分隔的件名）、cost(默认 0)、technician、date、next_due_date、created_at。
4. health_snapshots：id、equipment_id、date、score、level、factors_json。
5. knowledge_base：id、title、category、keywords、symptoms、causes、steps、source、caveat、created_at、status(confirmed/ai_draft)、frequency、avg_repair_hours。
6. documents：id、title、doc_type、model、category、file_name、file_path、file_size、pages、status、chunk_total、chunks_json、note、added_at。
7. fault_cases：id、equipment_name、category、symptom、cause、solution、parts_used、source_order_id、repair_hours、created_at。
8. parts_inventory：id、name、category、stock、safety_stock、unit_price、unit(默认 件)、updated_at。
9. parts_transactions：id、part_id、type(in/out)、quantity、ref_type、ref_id、note、created_at。
10. operation_logs：time、content、source、type、tag_type、actor（保留最近 500 条）。
11. meta：键值对，至少含 seed_version(20260912)、schema_version(scene-v1)、bundled_docs_seeded、theme_pref。

存储后端：数据库本体是 sql.js 里的 SQLite，变更后把整库 export() 成字节流交给存储层。网站版存 IndexedDB：库名 kuangshan-zhigong、object store kv、键 database、值 base64（indexedDB.open(name, 1)）；IndexedDB 不可用时退 localStorage 键 kuangshan-zhigong:database（同样 base64）。启动时要记录真实落地后端并显示在侧栏存储行（'indexeddb' / 'localstorage'）。数据库损坏（有内容但解析失败）要给出可读提示而不是白屏。随包手册的字节另有自己的 IndexedDB 库 kuangshan-docs / 表 files。
SQLite meta 关键键：schema_version='1'、seed_version='3'、bundled_docs_seeded（首次导入随包手册后写时间戳）、app_settings（JSON { dailyOutputLoss, riskFactor{A,B,C,D}, bounds{A,B,C}, llmEnabled:true }）、alert_done（告警处置记录 JSON map，键是 ruleId:equipmentId）、theme_pref。
localStorage 键（网站版）：ks:theme（浅/深/跟随系统镜像）、ks:color（色彩主题镜像）、ks:cloud-llm（云端配置）、ks:narration-enabled（润色开关，'0' 关闭）、ks:master-mode（老师傅模式）、ks:cloud-hint-dismissed（首启提示条不再提示）、ks:undo-stack（撤销栈，上限 512KB）、ai_chat_messages（对话记录）、ks:app-lock（应用锁）、ks:lock-setup-seen、ks:tour-seen、ks:wizard-dismissed、ks:troubleshoot-maps、mining-nav-pinned。

==============================
七、规则引擎（逐条实现，数字必须可复算）
==============================
【7.1 健康评分】总分 = 100 − Σ四因子扣分，夹取 [0,100]，四舍五入取整。分级 A≥85、B≥70、C≥55、D<55。每个因子必须同时输出「扣分 / 计算式 / 数据来源」。
因子① 维保及时性（上限 45）：周期 cycle = maintenance_cycle_days，非有限或 ≤0 回退 90；since = 今天 − last_maintenance_date。无维保记录 → 扣 30，计算式「无维保记录 → 扣 30 分（本因子计 70 分）」，来源「维保记录表（空）」。已超期（since > cycle）→ overdue = since − cycle，扣 min(45, overdue×2)，计算式「距上次维保 {since} 天 − 周期 {cycle} 天 = 超期 {overdue} 天，每超期 1 天扣 2 分 → 扣 {原始} 分」（触顶追加「，单因子上限 45 分，实际扣 {实际} 分」）。未超期：since > cycle×0.8 → 扣 10（计算式写明天数比较），否则 0。
因子② 设备机龄（上限 45）：age =（今天 − purchase_date）/ 365.25 天。购置日期缺失 → 扣 0 并标记 missing；日期在未来 → 扣 0 并标记 anomaly（提示去台账修正）；正常：age > 5 时扣 min(45, round((age−5)×5))，否则 0。
因子③ 故障状态（无上限）：status = fault → 扣 30；否则 0。
因子④ 数据完整度（无上限）：购置日期 / 上次维保日期 / 设备型号三项，每缺一项扣 5，计算式列出缺失字段。
强制升级（只能升不能降，A<B<C<D）：overdueDays > 30 且 <C → 升 C（原因「维保超期 {n} 天（> 30 天），等级上调至 C」）；> 45 且 <D → 升 D；status = fault 且 <D → 升 D。
输出对象：健康分、等级、等级中文、等级说明、风险系数、超期天数、原始等级、升级原因列表、四因子、结论。
等级元数据 RISK_LEVELS（label / desc / color 面积色 / ink 字色 / factor 风险系数）：A「优」/「状态良好，按计划执行即可」/#12a06b / #0b7a51 / 0.1；B「良」/「需关注，建议本周期内安排」/#3d5f9c / #3d5f9c / 0.3；C「预警」/「建议尽快安排处置」/#e0a020 / #8a5d0a / 0.5；D「严重」/「需立即处置，存在停机风险」/#e0413e / #b33431 / 0.7。
风险系数 getRiskFactor = 设置页覆盖值 ?? RISK_LEVELS[level].factor；超期 >30 天再加 0.2；结果夹取到 [0.1, 0.9] 并保留两位。
结论文案模板：D 且超期 >45 →「{name} 健康分 {score} 分（严重）：维保已超期 {d} 天，存在停机风险，建议立即安排保养并纳入本周计划。」；D 且有故障因子 →「…设备当前处于故障状态，建议立即安排检修，检修完成后 7 天内复诊确认。」；D 兜底 →「…多项指标不达标，建议立即安排专项检查。」；C 超期 →「…维保已超期 {d} 天，建议尽快安排保养。」；C 兜底 →「…存在影响健康度的因子，建议本周期内安排检查。」；B 机龄扣分 →「…主要扣分为设备机龄，建议加强关键件巡检频次。」；B 兜底 →「…整体状态可接受，按计划维保即可。」；A →「…各项指标正常，按计划执行即可。」
趋势 evaluateTrend（按日期升序、只取分数有效的点；点数 <3 → insufficient，文案「已积累 N 期数据，至少需要 3 期才能判断趋势」/「暂无健康分快照，完成一次工单或录入维保后开始积累」）：连续下降 ≥3 期 → worsening；末期减首期 ≤ −8 → worsening；≥ +5 → improving；极差 <5 → stable；否则 fluctuating。五种趋势文案：改善中 / 稳定 / 波动 / 恶化中 / 数据积累中。迷你折线默认 320×80、内边距 5 个点，纵轴按 [min−5, max+5] 自适应（夹在 0~100），点数 <2 不画。
评分阈值可在系统设置页改（meta 'app_settings' 的 bounds，默认 {A:85,B:70,C:55}）。

【7.2 停机损失】日产出损失 DAILY_OUTPUT_LOSS（元/日，缺类回退「其他」）：挖掘机 80000、矿卡 120000、钻机 60000、破碎机 90000、装载机 35000、推土机 45000、压路机 30000、平地机 32000、其他 30000（起重机与叉车按「其他」档）。
预设场景 PRESET_SCENARIOS：openPit「露天铁矿 · 高负载」负载系数 1.6、风险系数 {A:0.1,B:0.35,C:0.6,D:0.85}；aggregate「砂石骨料 · 中负载」1.0、{0.1,0.3,0.5,0.7}；construction「基建施工 · 低负载」0.55、{0.08,0.25,0.45,0.65}。
停机天数 getDowntimeDays = min(20, max(3, round(超期天数 × 0.3)) + (状态是 fault ? 5 : 0))，DOWNTIME_CAP_DAYS = 20。
单台损失 estimatedLoss = round(风险系数 × 日产出损失 × 停机天数)；看板信息带逐台现算再汇总，显示「¥… 万/日」。

【7.3 告警 8 条】等级 critical/warning/info，排序权重 critical 0 / warning 1 / info 2。
1 维保超期30天 / warning / 超期>30 且 ≤45 /「{设备} 维保超期 {n} 天，已进入预警区间」/「建议 3 日内安排 {设备} 的维保作业」；
2 维保严重超期 / critical / 超期>45 /「{设备} 维保超期 {n} 天，已达强制升级线」/「立即安排 {设备} 停机检修，防止带病运行」；
3 健康D级 / critical / 等级=D /「{设备} 健康等级 D 级，综合评分 {score}，存在重大隐患」/「建议对 {设备} 进行全面体检，评估是否需要停机维修」；
4 健康C级 / warning / 等级=C /「{设备} 健康等级 C 级，综合评分 {score}，需关注」/「建议排查 {设备} 近期维保记录，确认是否有潜在故障」；
5 健康趋势恶化 / warning / 在"连续下降"名单里 /「{设备} 连续多个周期健康评分下降，趋势恶化」/「排查 {设备} 是否存在隐性故障或老化加速」；
6 高频故障 / warning / 该设备维修工单数 ≥3 /「{设备} 累计维修 {n} 次，属高频故障」/「建议对 {设备} 进行根因分析（RCA），评估是否需要大修或更换」；
7 极高频故障 / critical / 维修工单数 ≥5 /「{设备} 累计维修 {n} 次，严重影响产线」/「建议评估 {设备} 是否需要停用更换，并上报管理层」；
8 闲置设备 / info / 状态=idle /「{设备} 当前闲置状态，建议评估是否有调度价值」/「检查 {设备} 是否可调拨至其他作业面，避免资源浪费」。
统计口径（6/7）：工单 type=repair 且 status≠cancelled，按 equipment_id 计数。
展示映射（标题/权重）：维保严重超期 danger 900「{n} 维保严重超期，立即安排停机检修」；健康D级 danger 1000「{n} 健康分低（D 级），需立即排查处置」；极高频故障 danger 950「{n} 累计维修 ≥5 次，评估停用更换」；高频故障 warning 600「{n} 累计维修 ≥3 次，安排根因分析（RCA）」；维保超期30天 warning 500「{n} 维保超期，安排保养」；健康C级 warning 350「{n} 健康 C 级，安排排查」；健康趋势恶化 warning 300「{n} 健康分持续下降，安排体检评估」；闲置设备 warning 100（无标题）。
告警转工单默认值：维保类 → maintenance；健康/故障类 → repair。
每条告警输出 {ruleId, ruleName, severity, equipmentId, equipmentName, reason, suggestion, at}。扫描上下文：worseningIds 来自"连续下降"名单；维修次数 faultCounts 由 work_orders 中 type='repair' 且 status≠'cancelled' 按 equipment_id 累计；超期天数只能从超期清单取（设备健康列表里没有这一列）。
告警中心行模型：key = ruleId + ':' + equipmentId（这条 key 就是"处置记录"的持久化标识，存在 meta 表的 alert_done 里，不放 localStorage）；level = critical → danger，其余按展示映射（info 视觉上归入 warning）；行内数值文案 = reason 去掉开头的设备名前缀。排序权重 sortWeight = (critical ? 1000 : 0) + 各规则权重。汇总 getAlertSummary 返回 {critical, warning, info, total, topSuggestions}（按 ruleId 去重取前 3 条建议）。

【7.4 工单状态机与完成副作用】白名单（不在表里的流转一律拒绝，同状态视为无操作）：
pending → assigned | processing | completed
assigned → processing | completed | pending
processing → completed | assigned
completed → processing（唯一回退路径，供撤销用；回退不清 archived_at，再次完成不重复归档）
非法流转话术「「{当前状态中文}」不能直接变更为「{目标状态中文}」」。
派单对象固定五个：维修一班（动力）、维修二班（液压）、电控组、结构组、外协服务队。
工单详情顶部固定渲染生命周期串：报修 → 派单 → 维修 → 复检 → 归档。
完成时按序做 6 件事：
① 写病历：追加维保记录（date=今天、type 映射 repair→故障维修 / inspection→巡检 / 其余→定期保养、description=工单标题（空则"工单归档"）、technician=派单人、parts_used=空串）；同步设备（记录日期晚于 last_maintenance_date 则更新它；设备状态是 maintenance 则改 running）。注意 parts_used 为空，所以完成工单本身不扣备件。
② 恢复设备状态并落健康快照：状态 fault → maintenance；追加健康快照（equipment_id、date、score、level、factors_json）。
③ 排复诊：repair +7 天、maintenance +30 天、inspection 不复诊（recheck_date=null、recheck_status=not_needed）。
④ 记日志「工单 #{id}「{title}」已完成，已归档至{设备名}设备病历[，{间隔} 天后复诊]」，来源「工单」，类型 success。
⑤ AI 知识提炼（见 7.7），有草稿则追记「AI 自动提炼：从{设备名}的工单记录中发现 {n} 条高频故障模式，已生成知识草案」，来源「AI」。
⑥ 故障案例自动沉淀（见 7.7），有则记「故障案例自动沉淀：「{title}」已归档为结构化案例，可在故障案例库查看」，来源「AI」，类型 success。
界面提示「工单 #{id} 已完成，病历已归档[, 已生成 {日期} 的复诊任务]」。
删除确认「确定删除工单 #{id}「{标题}」？删除后无法恢复。」；删除被拒「删除失败：工单不存在，或已完成归档（病历不可删）」。

【7.5 复诊】复诊状态 pending/done/not_needed。「仍异常」由人点「未通过」判定，无自动算法。清单筛 recheck_date 非空且 recheck_status=pending，按日期升序；recheck_date ≤ 今天显示「已到期」。统计：应复诊 = done+pending 条数，已完成 = done，待复诊 = 应复诊 − 已完成，复诊闭环率 = round(已完成/应复诊×100)%（无数据显示「—」）。
复诊未通过 → 先结掉原单（done），再开新单：标题「{设备名} 复诊未通过，重新处理：{原工单标题}」、type 硬写 repair、priority high、source recheck、描述「复诊确认原工单 #{原id}「{原title}」的处置效果未达标，需重新派单处理。」，记日志「复诊未通过：{设备名}「{title}」→ 已重新开出工单 #{新id}」（warning）。

【7.6 备件】只在维保记录 parts_used 非空时扣库存（工单完成不扣）。件名按 [,，、;；/] 切分，逐个：精确匹配 → 别名匹配 → 唯一包含匹配；找不到的进"未匹配"清单不扣但报出；库存 ≤0 进"缺料"清单不扣；命中一件扣 1 并写 out 流水，备注「维保/维修领用（{来源} #{id}）」。别名表：刹车摩擦片/闸片/制动片→刹车片；液压油密封圈→液压油管密封圈；液压油/液压油46→液压油46号；锂基脂/润滑脂→耐水极压锂基脂。库存调整 新库存=max(0, 现库存+增减量)，增减量≠0 才写流水。缺料预警筛 库存 ≤ 安全库存 按库存升序；采购建议量 = max(0, 安全库存×2 − 现库存)、金额 = round(量×单价)、预警条宽度 = min(100, round(库存/max(1,安全库存×2)×100))%。撤销回滚 = 库存 +1 并删掉当初那条出库流水（不补入库流水）。

【7.7 故障沉淀（两条独立机制）】
机制一 故障三元组检索：从提问切 2 字滑窗匹配知识条目 symptoms，至少命中 2 个不同滑窗才入选，打分 = 6 + 命中滑窗数，降序取前 3。
机制二 高频故障自动提炼：同一设备 + 同一故障系统，完成工单 ≥3 次才生成。前置：设备工单数 <3 跳过、分组 <3 跳过、系统为「其他」跳过。故障系统关键词归类到 液压系统/动力系统/制动系统/行走机构/电气系统/钻机系统/破碎设备/传动系统 八类。草稿字段：title「{设备类别} {系统}高频故障（{设备名}）」、category=系统、keywords=[设备类别, 系统去"系统"二字, 设备型号, 高频, 反复]、symptoms「该设备近期反复出现{系统}类故障，共 {n} 次工单记录。最近一次：{最近工单标题}」、causes=[累计 {n} 次同类故障，存在系统性问题可能] + 每条高频件「高频更换部件：{件名}（{次数}次）」（按 parts_used 频次降序取前 3）、steps 四条固定话术（全面排查定位根因；高频更换件及其上游关联部件；历史平均维修耗时约 {h} 小时；建议缩短该系统巡检周期）、source「AI 自动提炼（基于 {n} 条工单记录）」、status=ai_draft、frequency=分组工单数、avg_repair_hours=平均完成耗时（只取 0<小时<720 取整）。查重：同设备同系统已有 ai_draft 且标题含类别与系统名时只更新 frequency。采纳：status 改 confirmed，日志「知识库采纳 AI 草稿「{title}」，已正式纳入」。
故障案例卡：只处理 status=completed 且 type=repair 且标题非空的工单，按完成时间倒序。字段：equipment_name、category、symptom=工单标题原文、cause=命中的知识条目标题（按"工单标题包含条目关键词"匹配）、solution=命中条目的第一步（无则用工单描述）、parts_used=空、source_order_id、repair_hours（命中条目的平均维修小时或空）。

【7.8 维保日历】到期日 = 上次维保日期 + 维保周期；超期设备统一汇总在"今天"那格并标注「（已超期 {n} 天）」。五级配色：nodata 虚线圈 / overdue 红 / today 主色 / upcoming（≤7 天）琥珀 / normal 其余。计划类型标签：周期 ≤30 天 → 月度保养，否则 → 定期保养。行内动作：超期给「紧急建单」，其余「发起建单」。

【7.9 看板三张洞察卡】统一输出 {图标, 标签, 数值, 等级(ok/warn/danger), 建议, 明细}，数值保留 1 位小数加百分号。
① 设备可用率 = 运行中台数/总台数×100%：≥90 ok「设备运行状态良好，保持当前维保节奏」；≥80 warn「可用率有下降趋势，建议关注故障设备的维修进度」；否则 danger「可用率低于 80%，建议排查停机设备原因并优先恢复」。明细「{运行中}/{总台数} 台运行中」。
② 维保执行率 = max(0,(总台数−超期台数)/总台数×100%)：≥85 ok、≥70 warn、否则 danger（文案：维保计划执行正常… / 部分设备维保积压… / 维保积压严重…）。明细「{未超期}/{总台数} 台维保未超期」。
③ 故障集中度 = TOP3 系统故障次数/故障总次数×100%：<40 ok「故障分布均匀，无异常集中现象」；<60 warn「TOP3 系统故障占比偏高，建议针对性排查」；否则 danger「故障高度集中于少数系统，建议对 TOP3 做根因分析」。明细「TOP3 占 {top3}/{总数} 次 · {系统名并列}」。
故障归类：只统计 type=repair 的 title+description，以及维保记录里 type=故障维修 的 description；一条记录计 1 次；五类 液压系统/动力系统/电气系统/底盘行走/其他，按"关键词更长优先、同长取位置靠前"匹配。

【7.10 检索打分（规程库与手册问答共用）】归一化：小写 + 删空格与中英文标点；同义词扩展：查询命中某组任一词就把该组全部词加入扩展集。逐条累加：手册名命中 +12（不叠加）；分类命中 +4；关键词直接命中 +3（词长≥2）/ +2（单字）；同义词命中 +2/+1；精选规程且直接命中 ≥2 个关键词 +6；手册切片正文相关度 0~8（检索词=查询 2 字滑窗剔除手册名/标题/关键词 + 中文词译出的英文用词；每切片累加 (1−已处理数/总切片数)×min(1+ln(词频),3)，最后 min(round(总和×2),8) 封顶 8）。过滤 0 分 → 降序 → 取前 3。设计不变量：正文分封顶 8，而精选条目命中 ≥2 关键词稳拿 10，所以"写过规程的问题，规程必排在手册原文之前"；用户点了手册机型代号时 +12 又让手册优先。
手册切片与知识条目同构：title「《{手册名}》· 第 {N} 页」、category「手册原文」、keywords=[手册名, 机型]、symptoms「手册原文片段（{手册名} 第 {N} 页）」、steps=[该页正文]、source「本地手册 · {手册名}」、caveat「本条为手册原文节选，完整内容请打开手册核对」。引用格式由 title 直接拼出；单份手册文字层最多入库 300 页，被截断要在界面写明；手册里查不到就如实说查不到，禁止用通用工程知识冒充。

==============================
七之补、口述建单：NL 解析（AI 助手左栏"语音录入工单"那一整条链路）
==============================
意图（七类）与中文标签：report_fault 新建维修工单 / complete_order 标记工单完成 / add_maintenance 记录维保 / set_status 修改设备状态 / do_recheck 标记复诊完成 / add_knowledge 写入知识库 / query 查询（不写入）。
判定优先级 = [do_recheck, complete_order, add_knowledge, add_maintenance, set_status, report_fault]，越靠前越先判定，report_fault 兜底。
文本归一化：全角字符（\uFF01-\uFF5E）统一减 0xFEE0 转半角；标点换空格；压缩空白；转小写。噪声词表 = 麻烦|帮我|请帮我|请|呗|一下子|一下|那个|这台|那台|这辆|那辆|我的|咱们的|的话|以后|然后|顺便|另外|吧|啊|呀|呢|嗯|哦（不含数字、不含单独的「的」）。判定用的清洗形式保留「了/坏/停」，另一个更狠的清洗形式再去掉「了」。
查询闸门（必须优先于故障兜底，否则会把提问当成报修、凭空建单）：先看写库口令白名单 /(报|记录一下|登记|帮我记|建单|安排|创建)/，对"清洗后形式"和"原话"各测一次，命中任一就不算查询；否则命中任一疑问句式，或原话以 ? / ？ 结尾，判为 query（confidence 0.95）。
疑问句式全表：哪些 / 哪几 / 哪台 / 哪一个 / 多少台 / 几台 / 有几个 / 有多少 / 怎么(排查|处理|解决|办|修) / 如何(排查|处理|解决) / 为什么 / 是什么(原因|问题) / 什么原因 / (怎么样|如何)$ / 状态如何 / ^查(一下|询) / ^看(一下|看) / ^统计 / ^列出 / ^列一下 / (谁|哪台)负责 / (怎么回事|咋回事|什么事) / (什么|啥)(情况|毛病|问题|故障) / (怎么|咋)了 / (是不是|有没有|能不能|会不会) / 咋(办|整|弄|搞) / (怎么|如何)(弄|搞|整)。
触发词表（首个命中即定，confidence 0.9）：
- 写入知识库：记一条 / 记一下经验 / 记个经验 / 存个经验 / 建个知识 / 加到知识库 / 以后遇到 / 经验记；
- 标记复诊完成：复诊(完成|做完|好了|过了) / 复查(…) / 复检(…)；
- 标记工单完成：已(经)?(检修|维修|修|处理|整改|排除)(完|好|完毕|结束) / (检修|维修|修|处理|整改|排除)(完|好|好了|完了|完毕|结束) / 完工 / 搞定了 / 弄好了 / 已修复 / 已恢复 / 检修完成了 / 处理完毕；
- 记录维保：(做|做完|干完|完成|进行)(了)?(保养|例保|点检|一级保养|二级保养|月度保养|定期保养|大保养) / (保养|例保)(完|好|完毕|了) / (换|更换|加|补|打)[^。]{0,20}(机油|液压油|滤芯|三滤|空滤|柴滤|机滤|黄油|润滑脂|防冻液|冷却液|变速箱油|齿轮油|轮胎|刹车片|衬板|斗齿|油管|密封|溢流阀|皮带|电瓶) / 保养记录|维保记录 / 保养做了；
- 修改设备状态：(先|马上|立刻|马上给我)?(停机|停车|停用|停掉)(别|不要|不)?(排产|安排|派活) / 先(停机|停用|别用|不要用) / (先别|别|不要)(排产|用这|安排这) / (闲置|封存|停用|退出运行)(起来|了)?$ / 现在(是)?(维保中|检修中|维修中) / 修好了可以(用|开|上线|干活) / (恢复|重新)(运行|生产|使用|上线|干活) / (已经)?(封存|停用)了$；
- 新建维修工单（兜底）：(出|有|发现)(了)?(问题|故障|异常|毛病) / (报|报个|登记)(一下)?(故障|问题|异常|维修) / (坏了|不行了|报警|报警了|异常|故障) / (需要|得|要)(检修|维修|处理|检查|排查|换|更换)。
无动作词但命中故障信号词时，仍判 report_fault，confidence = 命中故障词 ? 0.7 : 0.5，只靠信号词判定时标 weak，界面提示补充现象。
设备指代六级匹配（任一层唯一命中即确定；任一层命中 ≥2 台一律判歧义，交给人选，绝不猜）：
1 全名精确：清洗后形式包含设备全名的清洗形式；
2 别名：设备 aliases 里任一别名被包含，多台则「别名命中多台设备」；
3/4/5 型号 + 类别 + 序号：型号取最长匹配（XE215C 优先于 XE）；类别用包含；序号识别 数字+号 / 第N台辆个 / 中文数字一~十，**不把型号里的数字当序号**；序号匹配用带数字边界的正则，避免 -11 被当成 1 号；用户明确说了编号但候选里没有 → 直接判找不到，理由「没有编号为「{编号}」的{类别}设备」；
6 模糊打分：分词 = 设备名 + 型号 + 类别 + 位置；先按空格/-/_ 切词并去停用词（号 台 机 车 设备 今天 昨天 前天 已经 完成 保养 检修 维修 记录 工单 故障 问题 需要 安排 处理 检查），再补 2~4 字滑窗，去重后只留长度 ≥2 的；得分 = 命中 token 的长度之和；唯一最高分即确定；多台时分差 margin ≥3 取最高分那台，否则歧义「多台设备得分接近，需要确认」，候选最多列 5 个。
批量与缺槽：一句话可含多件事，按「另外 / 顺便 / 还有 / ； / 。」及「，(然后|再)」切子句，逐句解析。缺槽话术：完成工单时该设备没有待处理/处理中的工单 →「该设备没有待处理或处理中的工单，无法标记完成」；复诊找不到 pending 工单 →「没有找到待复诊的工单」；改状态识别不出目标 →「未能识别要改成的状态（停机 / 闲置 / 维保中 / 恢复运行）」。保养级别识别：月度保养/月保 → 月度保养；二级保养；一级保养；大保养/2000小时/全车保养 → 大保养；定期保养/例保/保养 → 定期保养。优先级识别：停机、趴窝、起火、刹车失灵、无法行走、开不动、脱轨、冒黑烟 → urgent。
理解卡（所有写库动作落库前必须出）：标题「我理解你要做这些操作」；右上状态标签「需先确认设备」（有阻塞）/「待确认」；歧义区「「{原话片段}」匹配到多台设备，请确认是哪一台：」+「还剩 {n} 处待确认」+ 候选按钮（最多 8 个）；逐项显示意图标签、设备名（未定则"（未确定设备）"）、优先级标签、按意图的明细（报故障→故障现象 {标题}；维保→维保内容 {描述}（{日期}）；完成工单→目标工单 #{id} {标题}；改状态→状态改为 {目标状态}；知识库→写入知识库 {标题}（来源：现场录入））、日期 {日期}（{相对说法}）、识别依据 {命中关键词} · 设备匹配方式：{匹配层}、原话 {原始输入}；连带影响块「确认后将同时发生：」（新建工单→新建 1 张维修工单（{状态} / {优先级}）；完成工单→工单 #{id} 标记为已完成 + 自动归档一条维保记录 + 自动生成 7 天后的复诊任务；记录维保→新增 1 条维保记录 + 更新上次维保日期 + 记录一次健康快照；改状态→把设备状态改为「{目标}」；复诊→标记复诊完成；知识库→在本地知识库新增 1 条条目）；按钮「确认写入」（写入中显示「写入中…」）/「取消」。
只要存在歧义或找不到的设备，确认按钮必须禁用。取消话术「好的，已取消，没有写入任何数据。」；成功话术「已写入本机数据库：{n} 项操作」；一项都没写成「没有写入任何数据，请看卡片上的原因」。
撤销：栈上限 20 条、预算 512KB，存 localStorage 的 ks:undo-stack，跨刷新可用；超预算从栈底淘汰并如实告知；逆序执行；逆操作类型 remove / remove_many / update / restore_equipment / revert_consumption，全部带"变更检测"（当前值与写入后记录的值不一致就拒绝，防止覆盖别人后来的修改）；已归档工单不允许撤销删除。

==============================
八、演示数据（确定性，种子 20260912）
==============================
随机数用 mulberry32，种子 20260912（车队构建用 seed+7；部件更换用独立随机流 eq.id*7919+13）。每次重置结果完全一样。
规模：设备 60 台、工单 69 张（= round(设备数 × 1.15)）、维保记录 352 条、健康快照 290 条、故障案例 18 张、备件 17 项、备件流水 34 笔。
实测分布（默认种子，必须能对上）：健康等级 A28 / B16 / C8 / D8；品牌 徐工 56 / 卡特彼勒 2 / 小松 2；超期 17 台、其中重度超期（>45 天）3 台；恶化中 3 台、趋势数据不足 0 台；状态 running 53 / maintenance 3 / idle 2 / fault 2；维保周期分布 {30:11, 60:13, 90:21, 120:8, 180:7}；位置只能是「云南××矿区」「内蒙古××矿区」「山西××矿区」三个字符串，实测 山西 23 / 内蒙古 22 / 云南 15。
维保记录类型：定期保养 178 / 故障维修 104 / 巡检 39 / 部件更换 31（每台 3~11 条）。
工单：type repair 39 / inspection 18 / maintenance 12；status completed 28 / processing 20 / assigned 13 / pending 5 / cancelled 3；priority normal 31 / high 27 / low 9 / urgent 2；source manual 26 / voice 23 / excel 10 / ocr 10；id 从 1001 连到 1069，列表按 created_at 倒序。
复诊：审计输出 recheckDue 9 / recheckDone 15 / recheckRate 63。
型号台数实测：XDE130=6、XDA45=5、SD16=4、GR180=4、XS223J=4、XQZ120=4、XGY1500=3、LW500KN=3，5 个稀有型号各 2 台，其余各 1 台。
车队构成（类别 / 权重 / 60 台台数 / 维保周期天 / 日产出元）：挖掘机 22/13/90/80000；矿卡 18/11/30/120000；装载机 13/8/60/35000；钻机 9/5/60/60000；破碎机 7/4/90/90000；压路机 7/4/120/30000；推土机 7/4/90/45000；平地机 6/4/120/32000；起重机 6/4/180/30000；叉车 5/3/180/30000。
设备名生成：「{型号} {类别}-{两位序号}」，序号按机型白名单里的真实类别独立连号，例：徐工 XDE130 矿卡-01、徐工 XE155UCR 挖掘机-13（型号本身已含品牌前缀，用 String(seq).padStart(2,'0') 补零）。
机型白名单 MODEL_WHITELIST 共 32 款、10 个类别，字段只有 {brand, category}：挖掘机 XE155UCR/XE210C/XE215C/XE230C/XE250C/XE370C/XE490、矿卡 XDA45/XDE130、装载机 LW188/LW300FN/LW500KN/XC978、钻机 XKY120/XQZ120、破碎机 XGY1500/XPY1100、压路机 XS223J、平地机 GR180、推土机 SD16、叉车 XCB-P20/XCB-P35/XCB-PW50、起重机 SQ10SK3Q/QY25K5-II/QY25K5D/XCT35（品牌一律「徐工」）；他牌三款：小松 PC200-8、卡特彼勒 320D。未登记的型号 categoryOfModel()/brandOfModel() 返回 null。
稀有型号 RARE_PER_MODEL = 2 台，共 5 款：徐工 XE800D、徐工 XC7-SR07、徐工 XCA60E、小松 PC200-8、卡特彼勒 320D；其余型号按权重抽，未抽中就是 0 台。
类别权重与周期：挖掘机 22/90、矿卡 18/30、装载机 13/60、钻机 9/60、破碎机 7/90、压路机 7/120、平地机 6/120、推土机 7/90、叉车 5/180、起重机 6/180；每档台数 = round(权重/100×60)，不足按列表顺序补齐。
维保节奏档案（5 档，权重合计 100）：healthy 54（ratio 0.20~0.75）、approaching 18（ratio 0.82~0.98）、overdueLow 15（超期 2~16 天）、overdueHigh 8（超期 30~40 天）、worsening 5（超期 45~55 天）。分配：每档 round(权重/总和×台数)，轮转补齐后整体打散；档案与类别分别打散再组合。ratio 档：距上次维保 = 周期×倍率；days 档：距上次维保 = 周期 + 超期天数。
设备状态（按序命中先返回）：① 超期>45 且 随机<0.55 → fault；② worsening 且 随机<0.3 → fault；③ 等级 D 且 随机<0.35 → maintenance；④ 等级 C 且 随机<0.15 → maintenance；⑤ 随机<0.05 → idle；⑥ 否则 running。
健康快照：每台 4~6 期，间隔 = 维保周期×0.4 天；worsening 档历史分逐期递增（bumps [12,10,8,6,5,4]），A/B 级抖动 ±3，其余 ±5，最后一期强制等于当前健康分。
日期都是相对今天生成（跨天重置后日期串会变，这是设计）。
自检区间（源码 self-check 的断言）：规模 === 60；超期 10~20 台；重度超期 ≥1；A/B/C/D 各 ≥3 台；恶化中 ≥3；趋势数据不足 === 0；工单 ≥40；维保记录 ≥150；复诊闭环率 20%~95%；徐工占比 ≥80%；他牌 ≥2 台；每个稀有型号恰好 2 台；同一份种子生成两次结果必须逐字节相同，换种子必须不同。
注意：源码注释里还留着"超期 9~12 台"的旧目标，与当前权重实测值不一致（实测超期 17 台、重度 3 台、恶化 3 台），以自检区间与实测值为准。不要用权重反推台数，要用审计脚本实测。
审计输出（当自检项）：超期台数 / 超期 ≥45 天台数 / A·B·C·D 各档台数 / 品牌分布 / 恶化中台数 / 趋势数据不足台数 / 工单数 / 维保记录数 / 快照数 / 应复诊数 / 已复诊数 / 复诊闭环率。
语料必须原样灌库、一条都不许自己编：故障现象库 FAULT_LIBRARY 23 条（5 类，带权重：液压系统 26 / 动力系统 22 / 电气系统 16 / 底盘行走 22 / 其他 14）；维保内容库 MAINTENANCE_LIBRARY 15 条（定期保养 9，级别取 50h/100h/250h×2/500h/1000h×2/2000h/季节；部件更换 4；巡检 2）；备件目录 PARTS_CATALOG 17 项（字段 name/spec/price/minStock，例：液压油46号 200L/桶 ¥1850 min5、工程轮胎 23.5R25 ¥12000 min4、高锰钢衬板 圆锥破专用 ¥28000 min2、斗齿 通用 ¥1200 min12、空气滤芯 ¥60 min8、保险片 10A/30A ¥5 min30）；备件期初 = max(1, minStock + (STOCK_OFFSET[件名] ?? 3))，safety_stock = minStock，单位表（液压油46号/耐水极压锂基脂=桶、刹车片=副、液压油缸密封件=套、其余=件）；故障条目→需换备件映射 FAULT_PARTS 23 个键（不换件的如实留空，如「主泵异响」→ []、「启动困难」→ [蓄电池]）；工时费 LABOR_FEE = {液压系统:850, 动力系统:1200, 电气系统:380, 底盘行走:680, 其他:460}；技师名单 TECHNICIANS = [张工,李工,王工,赵工,钱工,孙工]；故障系统权重 FAULT_SYSTEM_WEIGHTS = {液压系统:1.7, 动力系统:1.3, 底盘行走:1.2, 电气系统:1.0, 其他:0.5}。
同义词表 34 组（每组首词是主词、双向展开，例：漏油/渗油/跑冒滴漏/油封漏/密封漏/漏液/渗液；挖掘机/挖机/挖土机/反铲；矿卡/矿车/自卸车/卡车/翻斗车）；另有中文→英文手册用词表 MANUAL_TERMS 35 组（例：液压→hydraulic、钢丝绳→rope/wire rope、载荷→load、回转→slewing、安全→safety）。
手册文字层 JSON 结构只有 {slug, title, pages, chunks:[{page, text}]}——空文字页不进 chunks（所以 chunks ≤ pages）；逐页 getTextContent 后 join(' ') 并压缩空白。单份手册最多入库 300 页，被截断时 note 原文写「文字层共 N 页，超出单份上限 300 页 —— 仅前 M 页可被 AI 检索，其余请在原文中查看」，界面同样要写明。手册切片的字段口径：id = doc.id + '-p' + 页码、title = 《{手册名}》· 第 N 页、category = 手册原文、keywords = [手册名, 机型]、symptoms = 手册原文片段（{手册名} 第 N 页）、steps = [该页正文]、source = 本地手册 · {手册名}、caveat = 本条为手册原文节选，完整内容请打开手册核对。
维修规程 30 条（12 个分类：液压系统 3 / 动力系统 3 / 制动系统 2 / 行走机构 5 / 保养规范 5 / 破碎设备 3 / 钻机系统 3 / 安全规范 1 / 传动系统 1 / 工作装置 2 / 压实设备 1 / 新能源 1，其中 16 条标注徐工机型 XE/LW/XDA/XDE/XKY/XQZ/XGY/XPY/XS/GR/SD 系列）；同义词表 34 组（每组第一个是主词）；备件目录 17 项；机型目录 32 款；故障现象库 23 条（5 类）；维保内容库 15 条；备件别名表；中文提问→英文手册用词表 42 条；Excel 导入字段别名表 15 个标准字段。若我另外提供语料文件，以文件为准；没提供时按上面条数造，并明确标注"演示语料"。

==============================
九、AI 链路与护栏（网站版的核心卖点）
==============================
页面里可配置一个 OpenAI 兼容接口。配置项与默认值：enabled true、baseUrl 空、model 空、apiKey 空、keyless false、temperature 0.2、maxTokens 256，存 localStorage 键 ks:cloud-llm。
ready 判定三条缺一不可：开关打开、地址与模型名都填了、有 Key 或 keyless 为 true（keyless 是给本地代理代持 Key 留的口子）。不满足就静默降级。
接口地址自动补全：填到 /v1 就拼 /chat/completions；已经以 /chat/completions 结尾就直接用。
请求体：{ model, messages:[{role:'system',content:系统提示词},{role:'user',content:已核实结论纯文本}], temperature:0.2, max_tokens:256, stream:true }；stream 要能同时处理 SSE（data: 行、[DONE]）和非流式 JSON 回包。
系统提示词逐字照抄：
  「你是矿山智工内置的本地叙述助手。
   你的唯一任务：把用户给出的已经核实的结论，改写成 2-4 句口语化中文，给矿场一线人员看。
   硬性要求：
   1. 禁止新增任何数字、型号、日期、百分比或结论之外的事实；
   2. 原结论中的数字必须原样保留，一字不改；
   3. 不得改变原结论的含义，不得输出"根据分析""综上所述"等前缀；
   4. 只输出改写后的文字本身。」
叙述前先做：用户开关（ks:narration-enabled='0' 直接跳过）、可用性、状态就绪、结论非空；结论转纯文本后截断 1200 字符；同人设同原文用内存缓存（最多 50 条 LRU）。
两道校验（都要做，缺一不可）：
- verifyNumbersSubset：从原结论与生成文本抽数字集合，生成文本的数字必须是原结论数字的子集；不合格 → 回退，reason=number-mismatch，界面文案「本次叙述未通过数字一致性校验，已回退」。
- verifyNarrationShape：① 结尾是问号 → shape-question；② 出现"上述/以上文档|内容|资料|文字|段落|问题""以下哪些""下列哪些""问题中的""这份文档/资料" → shape-echo；③ 出现"请告知|麻烦您提供|需要我|能否提供|您可以先告诉我" → shape-ask-back；④ 去掉标点后长度 <8 → shape-empty。任一命中 → 回退，界面文案「本次叙述未通过形状检查（模型没有复述结论），已回退为内置结论」。
降级总原则：主答案照常展示，只在回答顶部加一行虚线提示条，脚注固定「· 结论仍由本机规则引擎给出」。接口挂了（500/超时/断网）也走这条；浏览器直连被 CORS 挡住时，报错要换成人话「连接失败：可能是跨域被挡或断网。可改用随包的本地代理（见使用说明）」。
模型名：桌面版叫「本地模型」，网站版一律叫「云端叙述层 / 云端模型」，菜单叫「AI 运行链路」。
老师傅模式（默认关，设置里开）：叙述提示词前拼一段人设（矿山老机修语气、只动语气不动事实、可加"先查再换最后试"这类经验引导），开场白、行动提醒、追问候选都由它生成；开场白末尾「数字都是本地台账实时算的，台账与工单不出本机。」。

==============================
十、其它必须有的功能
==============================
1. 全局搜索（顶栏）：输入后按「设备」「工单」「维保记录」三组下拉，点结果跳对应页面并定位。
2. 引导演示：用 driver.js 做两条可重复播放的路线——「主线」（看板→台账→病历→工单→AI→规程→复诊→云端叙述，12 步）与「AI 能力线」（云端叙述→AI 助手→口述/OCR 录入，5 步）；每步有 title/content/target/waitFor/autoAdvanceMs，右下角有演示工具条（暂停/步进/重置/退出），支持自动播放。设置页可加一个"免打扰"开关。
3. 应用锁：可选 PIN 锁，未解锁时业务数据一律不装载（结构保证，不是靠 v-if 挡）；空闲自动锁（默认 30 分钟，可改）到点先落盘再 location.reload()；PIN 用哈希存储；锁屏副标题「设备健康智能体 · 数据在本机」，脚注「台账与工单保存在本机 · 不随叙述层上传」；操作日志里的操作人与侧栏身份行、设置页共用同一口径。
4. 首启云端提示条：挂在 body 左下角（left 248px、bottom 20px、宽 300px、z-index 9000、圆角 13px、左侧 4px 主色竖条、动画 260ms），整卡 pointer-events:none，只有两个按钮 auto；三个条件同时成立才出现（没配过云端 + 没点过"不再提示" + 主界面已渲染，判据是 #boot-splash 消失，最多等 60 秒）；文案「接入云端大模型 / 数字仍由本机规则引擎算，只有把结论说成人话这一步可以交给云端。填一个 OpenAI 兼容的接口地址就能用；不填则一切照旧，全程离线。」按钮「去配置」（跳到 #/model-hub）「先不用」。之所以放左下角、之所以点击穿透：右下角是"提问"按钮和演示工具条的地盘，压在那里会导致按钮点不动——这是量出来的，不要改回右下角。
5. 启动闪屏：写在 HTML 里的静态 #boot-splash（64×64 圆角渐变方块写「矿」+「矿山智工」+ 一条 180×3 的滑动进度条 + 一行进度文字，默认「正在启动…」，播种时更新为「正在加载界面…」等），Vue 挂载时被整体替换。
6. 错误边界：运行期异常变成顶栏下方一条红色提示 + 一条操作日志，页面其它部分照常；提示条要写明出错位置、重复次数、「其它功能不受影响」，并提供「重试这一页」「知道了」。
7. 打印/导出：体检报告是 A4 纵向（@page size A4、margin 20mm 15mm），有独立的打印样式（避免卡片被分页切断，跳页元素用 break-inside: avoid）；可打印、可导出 PDF；Excel 智能解析支持 xlsx/csv 字段归一化 + 别名映射 + 预览 + 合并入库。
8. 备份与恢复：导出/导入一个包含全部数据的 .mbak 文件（网页版走下载/上传，不走系统对话框）；主题偏好存在 meta 表里随备份走。
9. 恢复出厂：清空业务数据并重新播种；如实说明「随包的示例手册不会被删除（它属于内置内容，不是你的数据）」。
10. 撤销：写库动作后侧栏出现「撤销上一步录入」；撤销栈 20 条、跨会话保留、逆序执行、带变更检测（当前值与写入后记录的值不一致就拒绝撤销）；已归档工单不允许撤销删除；记录丢失时如实说明「这条写入的撤销记录不在撤销栈里了（已撤过，或被清空过）。数据不是写入前的状态，请到工单 / 维保页确认。」

==============================
十一、构建与打包（必须真的能构建出单文件）
==============================
1. 目录：web/ 放网站版外壳与构建层（index.html、vite.config.mjs、plugins/、boot/、shims/、ui/、proxy/、build.mjs、pack.mjs、deliverable/），业务源码放 src/（src/renderer/src 是同一套 Vue 源码）。
2. web/index.html 必须有：meta charset、viewport、author「孔德尚（石家庄铁道大学）」、copyright「Copyright © 2026 石家庄铁道大学 孔德尚 · 保留所有权利」、CSP：
   default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src *; object-src 'none'; base-uri 'none'; form-action 'none'
   title「矿山智工 · 设备健康智能体（网站版）」、内联 favicon（深蓝渐变圆角矩形 + 青色折线，折线点 11,72 31,28 50,58 69,28 89,72、stroke-width 12.5、线色 #0bb4c4）、首帧主题同步脚本、启动闪屏样式与结构、入口 script type=module 指向 ./boot/main.js。
3. 桥（boot/bridge.js）只提供 window.electronAPI = { platform:'web', isElectron:false, app:{ version, userDataPath, readWasm }, llm: getter }，并 patch window.fetch 把 manuals/*.json、manuals/*.pdf、sql-wasm.wasm 命中内存表直接合成 Response。llm 用 Object.defineProperty 定义成 getter：未配置云端返回 undefined。
4. 构建配置：root 指向 web/、publicDir:false、base:'./'、build.modulePreload:false、build.rollupOptions.output.codeSplitting:false、assetsInlineLimit = Number.MAX_SAFE_INTEGER；alias '@' 指向 src/renderer/src；define 里给 __APP_VERSION__（取根 package.json 的 version）与 __SQLJS_WASM_URL__（'./sql-wasm.wasm'，只用于让兜底分支合法）。
5. 插件按这个顺序挂：①构建期文本改口（每条带命中次数断言，没命中就构建失败）→ ②模块重定向（ModelHub.vue→AiPipeline.vue、equipmentPhoto.js→shim、docFileStore.js→shim，每条断言导出面）→ ③资源内联（提供虚拟模块 virtual:ks-assets，导出 PHOTOS「类别→data URL」、MANUALS「slug→{json,title,pages,chunkCount,pdfBase64,pdfSize}」、SQL_WASM_BASE64、MANUAL_ORDER）→ ④vue() → ⑤unplugin-auto-import/components（ElementPlusResolver，importStyle:false）→ ⑥单文件插件。
6. 单文件插件的三个必做动作：内联脚本/样式时转义 </script 与 <!--；把 __VITE_PRELOAD__ 全替换为 void 0（否则每个懒加载路由都报错）；在 writeBundle 阶段清掉产物目录里除那个 HTML 之外的所有文件，并断言目录只剩一个文件。
7. 构建入口 build.mjs 负责：先清空 dist，构建后把 index.html 改名为「矿山智工-网站版.html」，打印真实体积与内联校验结果。调试模式（--debug / KS_NO_INLINE=1）产出普通目录形式，便于定位问题。
5. build.mjs：构建前清空 dist，构建后重命名产物为「矿山智工-网站版.html」并打印真实体积。
6. pack.mjs：删掉重建 D:\…\网站版 交付目录，拷 HTML、三个 .mjs、生成 .cmd（UTF-8 无 BOM、chcp 65001 必须在最前）、写 cloud.config.example.json、拷使用说明.md；收尾两条断言：交付 HTML 与构建产物 sha256 必须一致、样例配置里不许出现真 Key。
7. 构建产物必须能：双击 file:// 打开 → 挂载 → 15 个页面都能开 → 看板数字正确 → 手册检索带页码 → 台账/工单能存 → 控制台无报错。

==============================
十二、自检清单（交付前逐条跑一遍，把结果写进交付说明）
==============================
01 双击 HTML（file://）能挂载主框架，无错误边界提示条。
02 侧边栏恰好 15 个菜单项；分组与角标与规格一致。
03 界面文案里没有「本地模型」「离线运行中」「全程不联网」「纯离线模式」；有「AI 运行链路」「调度层云端」「数据层本地」。
04 顶栏面包屑能显示 15 个不同页面标题，15 条路由渲染出 15 段互不相同的内容。
05 代码里搜不到 #409eff。
06 侧栏 230px、顶栏 56px、内容区底色 #eef2f8、导航选中态有 3px 青色竖条（量 DOM 尺寸）。
07 没有未捕获异常、没有控制台 error、localStorage 与 IndexedDB 可用。
08 看板 15 个区块齐全，信息带三个数字与规则引擎算出的值一致（停机损失、需立即处置台数、超期台数、健康分布）。
09 设备台账是卡片网格不是表格；详情是整页视图；体检报告抽屉宽 880px 且有「打印 / 导出 PDF」。
10 工单表格 10 列齐全；状态筛选按钮带数量；详情抽屉有生命周期链路与三个分区；非法流转被拒。
11 复诊页四张统计卡 + 5 列表格；闭环率 = round(已完成/应复诊×100)%。
12 备件页缺料预警、两张表格、四个对话框齐全；维保记录填了件名才扣库存，扣减后在流水里能看到 out 记录。
13 手册库显示「可问答（N 页）」；问一个手册里有的问题，回答带《手册名 · 第 N 页》出处。
14 未接云端时不出现任何云端叙述块，且没有任何网络请求。
15 接上云端（可用一个本地 stub 端点）后：请求真的打到端点；请求体里带 system 提示词、带结论原文、模型名来自配置；界面出现「云端模型解读」叙述块。
16 让 stub 返回一个原结论里没有的数字 → 必须被拦下并回退，界面显示「本次叙述未通过数字一致性校验，已回退」，且那个编造的数字不许出现在界面上。
17 让 stub 返回 500 / 超时 → 主答案照常给出，界面明示降级，不静默留空。
18 故意说一句有歧义的话（如「那台挖机要检修」）→ 理解卡列出候选设备，确认按钮禁用。
19 重置演示数据后：60 台设备 / 69 张工单 / 352 条维保记录 / 290 条健康快照 / 18 张故障案例 / 17 项备件；等级 A28 B16 C8 D8、徐工 56 台、超期 17 台（重度 3 台）、恶化中 3 台；连点两次重置结果完全一致，换种子结果必须不同。
20 点「AI 一键周报」「生成体检报告」「采购建议单」「导出对话」「查看原文」都能正常出结果。

==============================
十三、交付时一并说明
==============================
1. 你构建出的单文件 HTML 的实际体积与体积构成（bundle / 图片 / 手册 / wasm）。
2. 哪些规格你没做到或做了替代方案，逐条列出。
3. 我提供的素材（8 张设备照片、3 份手册 PDF + 文字层、锁屏背景）分别被内联到了哪里。
4. 与规格不一致的版本差异（例如 Vite/Element Plus 版本、图表库差异）。

现在开始，一次性做完，不要中途停下来问我。
~~~~

---

# 3. 验收清单（原项目 web/probe/probe.mjs 的 40 条断言，可直接当验收脚本的骨架）

1. 引导演示：首屏浮层弹出；开场文案已按网页版改口
2. 角标提示不吃掉"提问"按钮的点击；角标提示自己的按钮点得到
3. 主框架（.app-main）已渲染；首屏没有错误边界提示条
4. 侧边栏 15 个菜单项；出现「AI 运行链路」；不再出现「本地模型」
5. 顶栏出现「调度层云端」「数据层本地」；界面上已无「本地模型」字样
6. localStorage 可写；IndexedDB 可用；没有未捕获异常；没有控制台 error
7. 15 条路由逐条渲染出非空正文，且 15 段内容互不相同（去重后必须 15 种）
8. 每页主区不含 STALE_CLAIMS：全程不联网 / 数据本地不出网 / 纯离线模式 / 离线运行中 / 本地模型
9. 看板含各区块关键词；手册库含三份手册名；手册库显示页码（说明文字层解析成功）
10. 助手给出回答；回答带《手册名 · 第 N 页》出处
11. 未接云端时不出现云端叙述块
12. 接上云端后请求真的打到端点；请求体带 system 提示词；带结论原文（user 消息里含已核实的数字）；模型名来自配置
13. 界面出现云端叙述块；叙述文案已改口；叙述块含 stub 生成的第一句话
14. 编造的叙述被拦下并回退；界面上没有出现那个编造的数字
15. 端点 500 时主答案照常给出；端点故障时明示降级、不静默留空

# 4. 做不到"一模一样"的部分（如实说明）

1. **三类原始素材无法凭空生成**：8 张设备实拍照片、3 份真实手册 PDF 及其逐页文字层、锁屏背景图。它们合计约 11 MB，是原文件里能被"看见"的部分。要真正一模一样，必须把这 13 个原始文件作为附件一起传给 DuMate（或让 DuMate 先读原工程 D:\徐工\src\renderer\public 下的同名文件）。提示词里已写明它们该内联到哪里、怎么映射。
2. **打包器与库的版本、压缩后的字节**不可能逐字节复现，只能做到"行为一致、体积同数量级（约 20 MB）"。
3. **桌面版独有的东西**不要复刻：随包 Qwen2.5-0.5B 本地模型、node-llama-cpp、Electron 主进程/预加载、模型下载向导（ModelWizard）。网站版把它们整块换成了「AI 运行链路」页 + 一个 OpenAI 兼容接口。
4. **验收脚本与 15 张页面截图**在 D:\徐工\web\probe\ 下：探针 48 KB、截图 15 张。要"并排比对"，把截图一起传上去比任何文字都管用。
