# 2026Q4 开源能力接入计划（OS 系列）

- 状态：**待确认**
- 计划版本：v1.0
- 日期：2026-10-29
- 基线：v4.2.2（HEAD `c42e8679`）
- 分支：`codex/2026q4-batch-a-stabilization`
- 关联：
  - [优化升级建议（v4.2.2 现状版）](../../audits/2026-10-29-optimization-upgrade-proposal.md)（第 4 节：开源对照详情）
  - [局域网同步 v2 优化实施计划](2026Q4-lan-sync-v2-optimization-plan.md)（同步/发现/加密项由它负责，本计划不重复）
  - `AGENTS.md`、`docs/architecture/dual-product-boundaries.md`

## 0. 范围

只接「开源对照详情」里判定为**采用/复用**、且与正在执行的局域网同步 v2 计划不重叠的能力：

- OS-1 MiniSearch：替换自写近似检索；
- OS-2 RapidOCR：替换扫描件 OCR；
- OS-3 el-table-v2：仅专业排名长表（RecordTable 已按 200 条分页、Logs 已用 VirtualList）；
- OS-4 node-llama-cpp grammar：结构化输出约束；
- OS-5 node-llama-cpp RankingContext：本地重排（评测达标后才开）。

**不在本计划**：mDNS 发现、同步日志/加密/KDF（归局域网同步 v2 计划）；`node:sqlite` 同步存储（等同步 v2 收口后再评估）；Orama/FlexSearch/Dexie/better-sqlite3/sqlite-vec/sentry-electron（继续观察，不排期）。

## 1. 原则

1. **先量后换**：OS-1/OS-2/OS-5 都先建立可比基线，没有基线的替换不算完成。
2. **保留回退**：每项都留 feature flag 或「旧实现兜底」，发布后可一键退回。
3. **许可与体积一起过**：Apache-2.0 附 LICENSE/NOTICE；新增运行时/模型要计入安装包与离线部署说明。
4. **不改双端边界**：共享能力改在共享层，产品差异仍由 `useWorkspaceCapabilities` 表达。

## 2. 任务清单

| ID | 优先级 | 任务 | 落点 | 改法 | 验收 | 双端影响 | 成本 |
|---|---|---|---|---|---|---|---|
| OS-1 | P1 | 检索内核换成 MiniSearch | `utils/ai/policyIndex.js`、`utils/ai/rag.js`、`scripts/eval-hybrid-retrieval.mjs` | 保留现有 bigram 分词并注册为自定义 tokenizer；`buildTokenIndex/searchPolicy` 改为 MiniSearch 索引与查询（`prefix/fuzzy/field boost`）；`rag.js` 的政策/帮助路径改为调用它；评测集从 5 条扩到 ≥100 条，记录 recall@5、nDCG@5、p95 | 同一评测集上 recall@5 不低于当前、nDCG 不降；政策页搜索 p95 ≤ 150ms（1 千 chunk）；旧接口签名保持兼容，feature flag 可退回 | 共享层，双端都受益；班委端单班无政策库时为空路径 | S–M |
| OS-2 | P1 | 扫描件 OCR 换 RapidOCR | `utils/docParser.js`、`scripts/`（引擎路径/打包）、`electron-builder.yml` | 新增 OCR 引擎适配层：优先 RapidOCR（ONNX/Python CLI），失败或模型缺失时回退 tesseract.js；扫描件 PDF 仍走 pdfjs 渲染逐页；输出统一为现有 `{ text, lines }` | 20 份中文扫描件样本（成绩单/通知/表格）字符准确率不低于 tesseract 基线，表格类明显更好；断网可用；未安装 RapidOCR 时功能不报错、自动回退 | 共享层；班委端若不需要 OCR 可通过打包配置裁剪 | M |
| OS-3 | P2 | 长表虚拟化（**范围收窄**） | `views/Scores.vue` 的三张「专业排名」表 | 现状核实：RecordTable 已按 200 条分页、Logs 已用 VirtualList、学生名单 50 条/页 —— 只有「专业排名」会渲染整个专业（数百到数千行）。试点把这三张只读排名表换 `el-table-v2`（固定列、`estimated-row-height`、行点击打开成绩明细保持不变） | 1000 行专业排名滚动不掉帧、无空白区；行点击与排序不回归；双端视觉检查 | 共享视图，双端都改 | S–M |
| OS-4 | P2 | 结构化输出加 grammar | `main/llm/ModelSession.js`、`main/llm/llmEngine.js`、`renderer/ai-core/planning.js`、`agentLoop.js` | 为 plan / query / agent-step 三个 schema 生成 `LlamaJsonSchemaGrammar`，经 IPC 传入 generation options；保留现有 `parse*`/`validate*` 作为第二道；用 feature flag 按档位灰度 | 4B/8B 上 JSON 合法率 ≥99%（当前基线见评测报告）；同任务延迟增幅 ≤15%；非法输出仍能走旧重试路径 | 共享 AI 链路，双端一致 | S–M |
| OS-5 | P3 | 本地重排（RankingContext） | `main/llm/embeddingEngine.js`（或新 `rankingEngine.js`）、`utils/ai/rag.js` | 用 node-llama-cpp `LlamaRankingContext` + bge-reranker GGUF，对 policy/help 的 top-20 重排到 5；只在 OS-1 评测证明 top-5 precision 有空间时启用 | 黄金集 nDCG@5 提升 ≥10% 且 p95 增量 ≤300ms；未启用时行为与 OS-1 完全一致 | 共享层；学生数据 RAG 不走重排 | M |

## 3. 执行顺序与依赖

1. **OS-1 → OS-3 → OS-4**：互相独立，按此顺序做，每项单独提交。
2. **OS-2** 可与 OS-1 并行（不同文件），但要先确认打包策略（Python 运行时 vs ONNX 运行时）。
3. **OS-5** 必须等 OS-1 的评测集与基线落地；不达标就不做。
4. 与局域网同步 v2 计划并行时，避开 `src/main/cadre/`、`utils/cadre/` 与同步相关视图。

## 4. 测试与门禁

- 每批：定向测试 + `npm run lint && npm run typecheck && npm run typecheck:strict` + 全量 `npm run test:run`。
- OS-1：新增检索评测快照（固定语料、固定 query），对比旧实现；回归测试覆盖空语料、单字查询、英文混排。
- OS-2：OCR 样本集与准确率报告入库（样本不入仓，留脚本与清单）；引擎缺失时的回退测试。
- OS-3：组件测试覆盖空态、固定列、行操作；视觉检查双端。
- OS-4：JSON 合法率与延迟对比脚本；关闭 flag 时行为与现网一致。
- OS-5：只有在 nDCG/延迟双达标后合并，保留开关。
- 发布前：`npm run verify` 全绿；安装包体积变化记录在发布说明。

## 5. 许可与打包

| 依赖 | 许可 | 动作 |
|---|---|---|
| minisearch | MIT | 保留版权与许可文本 |
| RapidOCR | Apache-2.0 | 安装包内附 LICENSE/NOTICE；模型文件单独列明来源与许可 |
| el-table-v2 | MIT（Element Plus） | 无新增 |
| node-llama-cpp | MIT | 已是依赖；新增的 reranker 模型按模型卡附许可 |
| bge-reranker（GGUF） | 按模型卡 | 随包或按需下载，二者都要在「关于/开源许可」页列出 |

## 6. 风险与应对

- **OS-1 中文分词**：MiniSearch 不解决同义词；先靠 bigram + 字段 boost，效果不足再考虑同义词表，不引入分词模型。
- **OS-2 运行时依赖**：Python 运行时会让安装包与签名复杂化；优先 ONNX Runtime 绑定，实在不行才用 CLI + 独立进程。
- **OS-3 组件差异**：el-table-v2 默认无边框、`width/height` 必填、动态行高需估算；先在只读长表试点，再推可编辑表。
- **OS-4 与思考模式冲突**：Qwen3 thinking 与 grammar 同时开需实测；必要时采用「先自由思考、再约束 JSON」两段式。
- **OS-5 收益不确定**：评测不达标就不上，避免为了「用上能力」而增加延迟与体积。

## 7. 开放问题（需确认）

1. OS-2 的运行时选型：ONNX Runtime（Node 绑定）还是 RapidOCR CLI 独立进程？
2. OS-3 首批试点范围：只做只读长表（考勤/日志/成绩排名），还是包含可编辑记录表？
3. OS-4 的灰度方式：按档位（标准版全量）还是按用户设置开关？
4. OS-5 是否随本计划排期，还是等 OS-1 评测报告出来再决定。
