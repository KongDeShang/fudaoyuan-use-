# 学工智伴 5.5.6 全量功能对照（1:1 清单）

> 配套文档：[对标分析与吸收计划](./2026-10-29-counselor-desk-5.5.6-benchmark.md)
> 本文只做**穷举与对照**，不做取舍；取舍见主文档 §4 / §5。
> 口径：静态阅读 `D:\rea-extract\counselor-desk-5.5.6\`，未运行程序、未抓网络。

## 0. 规模复核（用于判断"还剩多少没看"）

| 维度 | 数量 | 说明 |
|---|---|---|
| `VIEWS` 注册视图 | **50** | 侧栏可见 45，另有 material / tpl / photos / files / employment / notice-convert / ai-studio 等直达 |
| 顶层 `data-act` | 61 | 仅 index.html 内的；JS 里 `ACTS` 注册的数百个未计 |
| AI 场景 `scenario_id` | 19 | collect×5 / notice×3 / workbench×3 / talk×2 / 其余 |
| AI 人设（skill） | 27 注册 / **44 张头像** | 头像 46.8 MB，占 asar 40% |
| `src/core` 模块 | 131 | 本文第 3 节全列 |
| 桌面 IPC 通道 | **150**（全在 `desktop:` 命名空间） | 本文第 4 节分组 |
| 特性域 `src/features/*` | 41 | 每个域含 application / domain / contracts / renderer / selectors |
| 内置问卷模板 | 10（6 分类） | collect-templates-v2 |
| 资源素材 | 头像 44、小冰 6 态、导览截图 6、收集引导 3、欢迎图 3 | 均随包 |

---

## 1. 50 个视图（它 → 我们）

| # | 视图 | 中文 | 它做什么 | 我们 |
|---|---|---|---|---|
| 1 | home | 今日工作 | 首屏：今日待办、快捷问答栏、内嵌 AI 建议条、欢迎体验 | 有 `views/Home.vue` |
| 2 | tasks | 工作任务 | 任务/截止/逾期 | 有 `views/Tasks.vue` |
| 3 | node | 工作日历 | 按日编排的工作节点 | 部分：任务页月历 |
| 4 | talks | 谈心谈话 | 谈话准备/记录/归档 | 有 |
| 5 | students | 学生台账 | 名册、档案、身份修正入口 | 有 |
| 6 | class-familiarity | **班情熟知** | 认人练习（照片→姓名/班级） | **无** |
| 7 | attend | 考勤台账 | 点名、缺勤统计 | 有 |
| 8 | pleave | 请销假 | 请假审批与销假 | 部分：`leave` + 考勤 |
| 9 | leave | 假期去向 | 假期离校/返校登记 | 有 |
| 10 | stay | 校外住宿 | 走读/外宿备案 | 有 `Stay.vue` |
| 11 | schedules | 班级课表/本人课表 | 课表网格 | 有 `timetable` |
| 12 | focus | 重点学生档案 | 重点关注台账 | 有 |
| 13 | psych | 心理摸排 | 摸排批次与结果 | 有 |
| 14 | warn | 学业预警 | 预警生成与解除 | 有 `warnhelp` |
| 15 | help | 学业帮扶 | 帮扶记录 | 部分：并入 warnhelp |
| 16 | crisis | **危机事件处置** | 事件工单 + 处置流程模板 + 时间线 | 部分：`Safety.vue` |
| 17 | **collect** | **信息收集** | 问卷设计→发布→回收→分析→报告 | **无** |
| 18 | ai | AI 建议 | AI Hub 六入口（逐级下沉） | 部分：`Ai.vue` |
| 19 | notice-ai | **通知助手** | 通知解析/改写/模板填充 | **无** |
| 20 | ai-workbench | **AI 工坊** | 评优材料批量核对与算分 | **无** |
| 21 | grades | 成绩管理 | 成绩导入/分析/修复 | 有 `scores` |
| 22 | grant | 奖助勤补 | 资助全流程 | 部分：`finance` |
| 23 | graduate | 毕业生就业 | 去向登记 | 有 |
| 24 | internships | 实习台账 | 实习单位/周期 | **无**（可归入 graduate） |
| 25 | comp | 科创竞赛 | 竞赛与获奖 | 有 |
| 26 | business | 综合档案 | 学生多维聚合视图 | 部分：学生详情 |
| 27 | orgs | 班团组织 | 班委/团支部结构 | 有 `org` |
| 28 | activities | 活动开展 | 活动记录与参与统计 | 部分：班会有 `meeting` |
| 29 | honor | 评优榜样 | 荣誉记录 | 有 |
| 30 | rewards | 奖惩管理 | 奖励与处分 | 有 `discipline` |
| 31 | party | 党员发展 | 发展批次与材料 | 有 |
| 32 | league | 团员发展 | 推优/团课 | 部分 |
| 33 | policy | 我的资料 | 文件库 + 标签 + 文件夹映射 | 部分：`docs` |
| 34 | learning | 学习助手 | 政策/制度学习 | 部分：`policy` |
| 35 | contacts | 工作通讯录 | 校内联系人 | **无**（家长联系≠通讯录） |
| 36 | phone | 连接手机 | 手机伴侣配对/录音认领 | **无** |
| 37 | bridge | 备份与换电脑 | 工作区迁移/传输包 | 有：备份 + 换机向导 |
| 38 | identity-review | 学生数据修正 | 重名/学号冲突核对 | **无** |
| 39 | audit | 重要操作记录 | 写操作审计 | 有 `Logs.vue` |
| 40 | ai-log | AI 使用记录 | 每次外发的路由与载荷摘要 | **无** |
| 41 | feedback | 问题反馈 | 反馈 + 诊断附件 | 部分 |
| 42 | **extensions** | **扩展中心** | 语音模型/OCR 语言包按需下载 | **无** |
| 43 | backup | 备份 | 备份策略与容量 | 有 |
| 44 | material | 材料 | 材料项与查缺 | 部分：文档附件 |
| 45 | tpl | 模板 | 表单/公文模板 | **无** |
| 46 | photos | 照片 | 学生照片生命周期 | 部分：学生头像 |
| 47 | files | 文件库 | 分类文件库 | 部分：`docs` |
| 48 | employment | 就业资源 | 岗位/政策资源目录 | **无** |
| 49 | notice-convert | 通知转换 | 一稿多版（长/短/家长版） | **无** |
| 50 | ai-studio | 旧版规则工坊（只读） | 历史规则包只读 | — |

**结论**：50 个视图里我们"有"17、"部分"18、"无"15。**"无"的 15 个集中在
AI 工作面（4）、信息与材料（4）、组织与协作（3）、运维（4）**——不是铺得不够，是纵深不够。

---

## 2. AI 的三个档位 + 19 个场景 + 27 个人设

### 2.1 三个档位（这是它 AI 的产品结构，比"一个聊天框"细）

| 档位 | 入口 | 形态 | 触发 |
|---|---|---|---|
| **浅** | 页面顶部"内嵌建议条" | 一排按钮"生成 XXX"，绑定当前页/当前学生 | 自动出现；collect / identity-review / ai 系页面被显式排除 |
| **中** | 首页/学生页"快捷问答栏" | 输入框 → 本地规则直答（≤200 字 + 出处），<0.7 置信度才问"交给 AI？" | 手动提问 |
| **深** | 页面内"AI 专家助手"页签 | 左侧资料抽屉 + 五阶段 + 结构化产物 | 用户主动进入 |

配套：**锚点**（学生 / 班级 / 时间范围）贯穿三档；建议条对 psych/focus/warn/grant/business
额外挂一句"只生成建议，不自动改变事实或专业结论"。

### 2.2 19 个场景

| 场景 | 产物 |
|---|---|
| collect_form_draft / _review / _insight_brief / _insight_report / _open_text_themes | 问卷起草 / 问卷体检 / 简版解读 / 详细报告 / 开放题主题 |
| notice_task_intake / notice_draft / notice_convert | 任务单 / 通知稿 / 一稿多版 |
| rule_extraction | 制度 → 规则条目（带 source_quote） |
| workbench_rule_draft / workbench_ask / workbench_explain | 规则包起草 / 材料问答 / 逐条算分解释 |
| talk_preparation / talk_organize | 谈话准备 / 谈话整理 |
| work_summary / grade_review / student_follow_up / image_intake | 工作总结 / 成绩复核 / 学生跟进 / 识图录入 |

### 2.3 27 个人设（同一件事给三种"谁来干"）

| 功能位 | 人设 |
|---|---|
| 就业 | 就业指导专家（测评派）/ 行业前辈（市场现实派）/ 过来人学长（经验叙事派） |
| 学业跟进 | 学业成长教练（目标拆解）/ 家校协同师（系统联动）/ 个案社工 |
| 成绩 | 学业数据分析师（数据呈现）/ 补差教练（补救）/ 学情诊断师 |
| 催办 | 数据核对员（数字洁癖）/ 班主任视角（人情派）/ 催办帮手 |
| 材料 | 公文规范笔杆（规范派）/ 汇报亮点写手（成果叙事派）/ 材料诊断师 |
| 通知 | 动员讲师（说动派）/ 学生视角转译者（翻译派）/ 通知笔杆 |
| 总结 | 数据盘点型 / 叙事述职型 / 问题导向型 |
| 今日 | 时间盒规划师（节律派）/ 倒推行动师（OKR 派）/ 四象限派 |
| 记录核查 | 风控核查员 / 补正流程师 / 记录审计员 |
| 党团 | 梯队建设师（梯队派）/ 组织生活质检师（质检派）/ 规范检查员 |
| 班级 | 班级盘点师 / 班级叙事师 |
| 竞赛 | 备战倒排师 / 组队参谋 / 评分细则师 |
| 政策 | 适用判断员 / 政策翻译员 |
| 宿舍 | 宿舍调解员 / 宿舍修复师 / 宿舍规约师 |
| 谈话 | 谈话准备（talkprep） |

---

## 3. 131 个核心模块（按职能分组，全列）

### A. AI 治理与能力（23）
`ai-anonymizer` `ai-answer-quality` `ai-demo-pack` `ai-image-intake` `ai-knowledge-index`
`ai-material-index` `ai-notice-format` `ai-outbound-scan` `ai-prompt-registry` `ai-quick-ask`
`ai-review` `ai-router` `ai-scenario-schemas` `ai-skills` `ai-skills-seed` `ai-stash`
`ai-style-profile` `ai-tools` `cwb-ai` `cwb-ai-format` `cwb-ai-scenarios` `cwb-ai-specs`
`cwb-ai-workflow`
→ **值得学**：提示词版本库、出站匿名化、工具注册表、场景 schema、可读性门禁、风格画像、暂存/复核生命周期。
→ **不必学**：`cwb-ai-credit-*`（积分计费，且他们自己因"处处见价签像抢钱"下线了角标）。

### B. 信息收集（17）
`cwb-collect` `cwb-collect-form` `cwb-collect-crypto` `cwb-collect-cwbform` `cwb-collect-templates-v2`
`cwb-collect-lint` `cwb-collect-analysis` `cwb-collect-ai` `cwb-collect-report`
`cwb-collect-report-html` `-docx` `-xlsx` `cwb-collect-render` `cwb-collect-progress`
`cwb-collect-retention` `cwb-collect-sync-retry` `cwb-collect-error-guide`
→ 详见主文档 §3①。**17 个模块 = 一条完整产品线**，这是它最值得抄的一块。

### C. 导入与文档理解（9）
`cwb-sheet-shape` `cwb-header-dictionary` `cwb-timetable-grid` `cwb-form-slots`
`cwb-intake-classifier` `cwb-intake-domains` `cwb-library-classifier` `cwb-import-profiles`
`cwb-import-tables`
→ 我们已有 `importer.js` / `scheduleGrid.js` / `dataSheets.js`；缺合并单元格、可信度分级、模板填位。

### D. 数据模型与持久化（22）
`cwb-collections` `cwb-data-views` `cwb-students-bulk` `cwb-business` `cwb-tags`
`cwb-academic-periods` `cwb-academic-period-ui` `cwb-photo-lifecycle` `cwb-attachment-references`
`cwb-custom-pages` `cwb-vault-index` `cwb-library-folders` `cwb-library-index-file`
`v8-backup-codec` `v8-persistence-protocol` `v8-workspace-runtime` `cwb-workspace-change-set`
`cwb-workspace-mirror` `cwb-grade-repair` `cwb-student-original-export` `cwb-export-policy`
`cwb-schedule`
→ **值得学**：`cwb-student-original-export`（保留源平台表头与原行，日后能回导同形表）、
`cwb-attachment-references`（附件引用而非附件本体）、`cwb-data-views`（可保存、可追溯的聚合视图）。
→ 迁移链（v8→v15 共 8 个文件）我们已有等价物，不必照抄。

### E. 版本迁移（11）
`v8-migration` `v9-migration` `v10-migration` `v11-migration` `v12-migration` `v13-migration`
`v14-migration` `v14-workspace-activation` `v15-migration` `cwb-legacy-phone-migration`
`cwb-legacy-portable-migration`（+`cwb-win7-migration` `cwb-migration-inspection` `cwb-recovery-normalization`）

### F. 商业与授权（7）
`cwb-license` `cwb-trial` `cwb-day-cards` `cwb-checkin` `cwb-entitlement-grants`
`license-request-normalize` `cwb-ai-credit-estimate`
→ **值得学**：`entitlement-grants`（权益按"发放"累加，换套餐不覆盖旧的，取并集）——
比单档位字段更抗投诉。其余我们已有等价体系。

### G. 诊断与证据（10）
`cwb-e3-evidence` `cwb-error-evidence` `cwb-error-report` `cwb-feedback` `cwb-telemetry`
`cwb-network-diagnostics` `cwb-compatibility-diagnostics` `cwb-save-diagnostics`
`cwb-startup-diagnostics` `cwb-system-repair`
→ **值得学**：全部只报"字段名集合 / 枚举值域计数 / 嵌套深度 / 附件引用计数"，
**一个记录值都不带**。我们 `src/main/diag/redact.js` 已是同思路，可对齐清单。

### H. 移动与网络（4）
`cwb-mobile-contract` `cwb-mobile-ai-contract` `cwb-mobile-entitlement`（+`cwb-compatibility-diagnostics`）
→ 手机端只拿"窄契约"：无凭据、无原始回复、无审计行。

### I. 图表与报告（4）
`cwb-chart-spec` `cwb-chart-card` `cwb-chart-theme` `cwb-ai-format`

### J. 体验与运营（8）
`cwb-class-familiarity` `cwb-class-familiarity-ui` `cwb-companion` `cwb-release-tour`
`cwb-human-errors` `cwb-error-guide`(collect) `cwb-day-cards` `cwb-checkin`

### K. 版本化业务与杂项（16）
`cwb-v46` `cwb-v47` `cwb-v47-ui` `cwb-v48` `cwb-v48-ui` `cwb-employment` `cwb-employment-resources`
`cwb-student-identity-sources` `cwb-ai` `import-worker` `cwb-collections` `cwb-schedule`
`cwb-tags` `cwb-students-bulk` `cwb-error-report` `cwb-ai-specs`

---

## 4. 桌面端 150 个 IPC（按能力分组）

| 组 | 通道（节选） | 它解决什么 | 我们 |
|---|---|---|---|
| 工作区 | `workspace*`（状态/切换/移除/迁移/传输包/预览/导入） | **多工作区**：一个安装可挂多份数据，换电脑走"传输包" | 部分：有换机向导，无多工作区 |
| 恢复 | `exportRecoveryKit` `restoreRecoveryKit` `openRecoveryKit` `vaultKeyForBackup` `restoreVaultKey` `clearRecoveryLockdown` | **恢复盘**：离线自校验的救援包 | **无** |
| 备份 | `saveBackup` `openBackup` `pruneBackups` `archiveBackups` `bloatScan` `bloatCleanup` | 备份 + **体积扫描清理** | 有备份，无体积体检 |
| 仓库 | `repository*`（get/put/putMany/**replaceManyBegin/Append/Commit/Abort**/applyChanges） | 分块事务写，断电不半截 | 有 `atomicWrite`，无分块事务 |
| 附件 | `writeAttachment*` `attachmentVisibleScan/Repair` `deleteAttachment*` | 附件**可见性修复**（丢了索引还能找回文件） | 部分 |
| 文件库 | `library*` `writeText` `trash` `move` `reveal` `reorganizePlan/Apply` | 「我的资料」= 磁盘目录，可整理可还原 | **无** |
| 同步 | `lanSync*`（含 `listRecordings` `claimRecording` `grantPhoneFile`） | 手机配对、**手机录音认领**、文件授权 | 部分：班委版同步，无手机 |
| 语音/OCR | `voiceStatus` `voiceTranscribe` `ensureAudioCapture` `ocrStatus` `ocrRecognize` | 本地 whisper（tiny 内置）/ tesseract | 部分：有 OCR 资源无入口 |
| 扩展 | `extList` `extDownload` `extRemove` `extSelectVoiceModel` `extDoctor` `extRelocate` | **扩展中心**：模型/语言包按需下载 | **无** |
| 输出 | `printHtmlToPdf` `svgToPng` `openExternal` `showNotification` | 报告打印、图表转图 | 部分：`reportIpc` 只落 HTML |
| 更新 | `update*`（check/download/install/cancel/pilot/日志） | 在线 + 试点灰度 | 有在线，无灰度/离线包 |
| 诊断 | `errorEvidence*` `networkDiagnostics` `compatibilityDiagnostics` `startupPerformance*` | 证据面 | 有等价 |

> **两个工程坑（直接可用）**：`voice-input.cjs` / `ocr-engine.cjs` 都把运行时
> **暂存到纯 ASCII 目录**再 `spawn`——因为 `whisper-cli` / `tesseract` 的 argv 走
> ANSI 代码页，路径含中文（安装目录默认就是中文）会打开失败甚至崩溃。
> 我们若接这类 CLI，同样会踩，提前按这个模式写。

---

## 5. 内置素材（影响"观感"，不能抄但要算进成本）

| 素材 | 数量/体积 | 用途 |
|---|---|---|
| AI 人设头像 | 44 张 / 46.8 MB | 人设卡、专家团 |
| 小冰（像素陪伴） | 6 态 / 1.4 MB | 待机/问候/喝水/护眼/活动/休息 |
| 版本导览截图 | 6 张（v5.4.1 / v5.5.0） | 导览页 |
| 收集引导图 | 3 张（editor/student/analysis） | 功能首次引导 |
| 欢迎图 | 3 张 | 首启 |

---

## 6. 这次补上的（上一版分析完全没提）

1. **扩展中心**：机器级目录 `%PUBLIC%\cwb-extensions`，语音模型（whisper tiny 内置，base/small/medium/large 按需下载、可选一档、卸载回落）与 OCR 语言包分开治理；
2. **本地语音链路**：录音 → 本地 whisper 转写（云端只是兜底），32 位包如实报"架构不支持"而不是装了才发现坏；
3. **本地 OCR**：tesseract 随包，语言包走扩展中心；
4. **多工作区**：一个安装挂多份数据、可切换/迁移/移除，工作区有独立目录与版本标记；
5. **恢复盘**：导出一份可离线自校验的救援包，能在没有应用的情况下取回密钥与数据；
6. **手机录音认领**：手机录音传到桌面，老师"认领"成谈话记录；
7. **150 个 IPC 里的分块事务写**：`Begin/Append/Commit/Abort`，大集合替换不半截；
8. **附件可见性修复**：索引丢了还能按约定路径找回附件；
9. **文件库 = 磁盘目录**：软件里看到的文件夹树与磁盘一一对应，隐藏索引文件坏了也不影响文件本身；
10. **`.cwbform` 交换文件**：问卷可导出成带 SHA-256 的文件发给同事导入（离线协作）；
11. **学生原始表头回导**：导入时保留源平台的表头与原始行，日后能导出"同形表"还给对方系统；
12. **导出策略最小视图**：对外交换只给白名单字段；
13. **权益发放账本**：套餐变更不覆盖旧权益，取并集；
14. **天卡 + 签到账本**：未授权设备每天 1 张卡、当日累计 30/60 分钟各 +1（封顶 5 张）；
15. **体积扫描/清理**（bloatScan/bloatCleanup）与**备份轮转/归档**；
16. **打印 HTML → PDF**（主进程 `printHtmlToPdf`）与 **SVG → PNG**；
17. **综合档案 `business`**：把分散记录聚合成一个学生的多维视图；
18. **工作日历 `node`**：以"日"为单位的编排视图，而非任务列表；
19. **学生数据修正 `identity-review`**：重名/学号冲突的专门核对页；
20. **AI 使用记录 `ai-log`**：每次外发的路由决策与载荷摘要（可追溯到"哪次问了谁、带了什么"）。

---

## 7. 仍然对不上的（按我们的落地代价排序）

| 代价 | 项 | 说明 |
|---|---|---|
| 低（≤1 周） | 错误码人话表、出站匿名化、提示词版本库、读工具审计落盘、图片压缩、导入对账页 | 见主文档 Phase 1 / 1.5 |
| 中（2–4 周） | 信息收集、通知一稿多版、Word 模板填位、脏表四件、AI 三档结构（浅/中/深） | Phase 2 / 3 |
| 中高（4 周+） | AI 专家团（人设卡 + 五阶段 + 上下文抽屉）、评优工坊、制度萃取 | Phase 3 |
| 高（不建议） | 多工作区、手机伴侣、扩展中心、公网中继、云端多供应商 | 与"纯离线单机 + 双端"定位冲突 |
| 低但看价值 | 恢复盘、离线更新包、体积体检、打印 PDF、文件库磁盘化 | 运维向；恢复盘与离线更新建议优先 |

---

## 8. 与主文档的分工

- **本文**：它有什么（穷举），我们有没有（对照）。
- **主文档**：哪些值得抄（§3 十二条 + §3.5 二十条创意）、怎么抄（§5 四个批次）、
  哪些判断被审计推翻（§6.5）。
