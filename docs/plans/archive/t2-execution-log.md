# T2 执行记录

- 分支：feature/2026q4-foundation
- 状态：T2 进行中

## T2-B1 · chatSession 状态/helpers 拆分（part 1）

- 新增 src/renderer/src/ai/session/runtime.js：
  - messages / inputText / aiContext / lastTask / busy / waitPhase / busySince /
    liveThinking / liveAnswer / liveProgress / noModel / llmState / llmTierId / llmTag；
  - setAiContext、refreshStatus、refreshModelPresence。
- 新增 src/renderer/src/ai/session/helpers.js：copyText、getTimeStr。
- chatSession.js 从 2463 行降到约 2350 行；旧 API 通过 re-export 保持不变。
- 两个流式源码测试改为读 runtime.js 中真正的状态定义。
- strict：新模块加 @ts-check 并修到零错误；棘轮清单 69 → 71。
- 门禁：npm run verify 通过；npx playwright test 5 passed。
- 下一步：会话持久化（activeSessionId/sessionList/persist/restore/new/open/delete）迁入 ai/session/persistence.js。
## T2-B1 · 会话持久化拆分（part 2，完成）

- 新增 src/renderer/src/ai/session/persistence.js（269 行）：
  activeSessionId / sessionList / searchSessions / activeTitle / activeTruncated /
  ensureActiveSession / syncWriteQueue / persistConversation / restoreConversation /
  newSession / openSession / deleteSession / clearConversation / exportConversation / rollbackTo。
- 新增 src/renderer/src/ai/session/counter.js：msg 自增计数器，persistence 与 sendMessage 共用。
- summarizeAnswer / buildTurnHistory 移入 helpers.js；chatSession 不再持有会话持久化。
- chatSession.js：2350 → **1497 行**；旧 API 全部 re-export，视图与测试调用点不变。
- 3 个源码守卫改为读 persistence.js（上下文保存、导出 Markdown 标题、本地日期文件名）。
- 门禁：npm run verify 通过；npx playwright test 5 passed；strict 71 干净文件。

### 本地环境备注

- 本机 C 盘只剩 ~2GB，modelTiers 会写大文件；本地跑 test/verify 时设 TEMP/TMP=D:\temp（CI 不受影响）。
- 这是环境问题，不是代码问题；已清理 visual 临时 Chrome profile。
## T2-B4 · appStore 持久化层（part 1）

- 新增 src/renderer/src/stores/persistence/idb.js（@ts-check）：
  IDB_NAME / IDB_STORE、idbOpen、idbLoad、idbSave、idbClose、idbDelete。
- appStore 删除本地 IDB 原语；destroyStorage 改为 idbClose + idbDelete。
- appStore.js：1412 → 1322 行。
- 门禁：npm run lint 通过；npm run test:run 380 文件 / 5647 用例通过；strict 棘轮通过。
- 下一步：把 loadFromStorage / saveToStorage / 影子库 / 保存锁抽到 persistence/store.js，注入 getSnapshot / setStorageDegraded，appStore 只保留 setup 与 API。
## T2-B4 · appStore 持久化层（part 2，完成）

- 新增 src/renderer/src/stores/persistence/store.js（356 行）：
  - createPersistence({ getSnapshot, setStorageDegraded })；
  - load / save / invalidate / destroyStorage / resetState；
  - 影子库、保存锁、写入代际、localStorage 降级副本、60s 节流、4MB 上限全部迁入。
- appStore：
  - 删除 1000+ 行的持久化实现；
  - 注入 getSnapshot 与 setStorageDegraded，避免 persistence → appStore 循环；
  - destroyStorage 改为 persistence.invalidate() + 清定时器 + persistence.destroyStorage({ clearAll })；
  - _testResetPersistenceState 改为 persistenceRef.resetState()。
- appStore.js：1412 → **996 行**（两刀共减 416 行）。
- 门禁：npm run test:run 380 文件 / 5647 用例；npx playwright test 5 passed；strict 棘轮通过。
- 说明：本机曾因磁盘紧张误删 resources/ocr 语言包，已从 git 恢复；不是代码问题。
## T2-B5 · appStore 领域 slice（part 1）

- 新增 src/renderer/src/stores/slices/records.js：
  - 31 个业务集合 ref（students / attendance / ... / workSummaries）；
  - appStore 解构后继续按原集合名返回、快照与持久化不变。
- 新增 src/renderer/src/stores/slices/students.js：
  - studentNameIndex / enrolledNameIndex / studentNames / classList；
  - studentLabel / studentByName / classOf / genderOf；
  - graduateStudents（注入 students/alumni/markDirty）。
- appStore.js：996 → **840 行**；返回 API 保持不变（studentLabel 等改为 slice 引用）。
- 测试替身：
  - tests/components/helpers/mountView.js 与 allViewsMount.test.js 同时解析 appStore.js + slices/records.js；
  - 保留显式 src 路径，静态守卫能识别，不绕过 A2 政策。
- 门禁：npm run lint / test:run 380 文件 5647 用例 / verify / playwright 5 通过。
- 下一步：system slice（settings/logs/conversations/drafts）、snapshot/restore slice，目标 appStore ≤250 行。
## T2-B5 · 系统状态与快照 slice（part 2）

- 新增 stores/slices/system.js：
  settings / custom / seatPlan / logs / conversations / drafts /
  profileRequest / profileSection / globalProfileId / classFocus /
  dbReady / dbError / saveError / storageDegraded / migrationResult / loading / dataRevision。
- 新增 stores/snapshot.js：createSnapshot({ refs, flushNow, markRestored })
  - getSnapshot：按集合名 toRaw；
  - restoreFromSnapshot：照片桶 → 数组/对象校验 → normalizeStudent → 全量标脏 → strict flush。
- appStore：
  - 删除 getSnapshot / restoreFromSnapshot / DATA_REFS 重复实现；
  - SNAPSHOT_REFS 单一映射，DATA_REFS 复用它；
  - 840 → **630 行**。
- 测试替身同时解析 slices/system.js（loading 等系统默认值）。
- 门禁：lint / 5647 tests / verify / playwright 5 / strict 棘轮通过。
- 下一步：lifecycle slice（markDirty/flush/init/save）与 actions slice，目标 ≤250 行。
## T2-B5 · 生命周期 slice（part 3）

- 新增 stores/lifecycle.js（274 行）：
  createLifecycle({ refs, persistence, getSnapshot, state })；
  markDirty / markRestored / flushNow / initStore / doInitStore /
  saveNow / destroyStorage / retryMigration / canonicalPart。
- 迁入：脏标记、写入防抖、装载与迁移、迁移回写、恢复出厂、重试迁移。
- appStore.js：630 → **351 行**；只保留 slice 组合、actions、返回 API。
- 修正 refs 映射：comp_awards / comp_works（不再用 compAwards/compWorks）。
- 门禁：lint / 5647 tests / verify / playwright 5 / strict 棘轮通过（316 文件，71 干净）。
- 下一步：actions slice（restoreDeleted / restoreImport / addLog），目标 ≤250 行。
## T2-B5 · actions slice（part 4，完成）

- 新增 stores/actions.js（190 行）：
  createActions({ logs, settings, students, dataRefs, canonicalPart, markDirty })；
  restoreDeleted / restoreImport / addLog。
- appStore.js：351 → **154 行**，达到 T2-B5 目标（≤250）。
- appStore 现在只负责：slice 组合、依赖注入、返回 API、测试钩子。
- 门禁：lint / 5647 tests / typecheck / strict（317 文件，71 干净）/ verify / playwright 5 全部通过。

### T2-B5 总结

- records.js：31 个业务集合 ref；
- students.js：学生索引、查询、毕业归档；
- system.js：系统状态 refs；
- snapshot.js：getSnapshot / restoreFromSnapshot；
- lifecycle.js：markDirty / flush / init / migration / save / destroy；
- actions.js：撤销删除 / 撤销导入 / 日志。
- appStore：1412 → **154 行**（-89%）。
## T2-B2 · casual 文本层拆分（part 1）

- 新增 src/renderer/src/ai/session/casual.js（391 行）：
  DATA_CONTEXT_RE / WRITING_HINT_RE / METHOD_QUESTION_RE；
  looksCasualChat / prefersFastAnswer / guardCasualText / buildCasualPrompt /
  cleanCasualText / isDegenerateModelText / stripCasualRedirect /
  trimIncompleteTail / trimUnclosedTail / trimDegenerateRepetition /
  stripModelMetaReasoning / limitFollowupQuestions / casualFailureText / needsHistoryContext。
- chatSession 只保留模型调用 tryCasualChat，纯文本函数改为 import + re-export。
- chatSession：约 1993 → **1627 行**。
- 门禁：lint / 5647 tests / typecheck / strict / verify / playwright 5 通过。
- 下一步：writes 确认层（confirm/cancel/rollback/pending）拆到 ai/session/writes.js；
  然后 T2-B3 sendMessage 管线（仍约 700 行）。
## T2-B2 · writes 确认层拆分（part 2，完成）

- 新增 src/renderer/src/ai/session/writes.js（67 行）：
  confirmWriteProposal / cancelWriteProposal / rollbackWriteProposal / writePending。
- 只改消息上的 writeProposal 状态并落盘；写入执行仍在 writeConfirm。
- chatSession：1627 → **1569 行**；旧 API 通过 re-export 保留。
- 门禁：lint / 5647 tests / typecheck / strict / verify / playwright 5 通过。
- T2-B2 完成（casual 文本层 + writes 确认层）。
- 下一步：T2-B3 sendMessage 管线（仍约 700 行）。
## T2-B3 · sendMessage 消息组装拆分（part 1）

- 新增 src/renderer/src/ai/session/message.js（170 行）：
  buildAssistantMessage({ id, answer, msgWrite, writeItems, turn, routeDecision, askText, q, opts,
  agentTrace, viaModel, agentUsed, planUsed, engineCorrections, tierGap, tierGapAction, tierGapNote, failure })。
  只做字段拼装，不读写 store、不 await；id 由调用方自增后传入。
- chatSession：1569 → **1422 行**；sendMessage 里的 150 行消息构造变成一次函数调用。
- 4 个源码守卫改读 message.js（MODEL_* 常量、authority/shown、failure、sources）。
- 门禁：lint / 5647 tests / typecheck / strict（320 文件，71 干净）/ verify / playwright 5 通过。
- 下一步：finalize 段（tierGap 话术、planConversation、打字机、落盘、trace 收尾）继续从
  sendMessage 抽出，目标单函数 <150 行。
## T2-B3 · sendMessage 收尾拆分（part 2）

- 新增 src/renderer/src/ai/session/finalize.js：
  applyTierGap（档位话术/按钮/淡字提示）；
  applyReplyPlan（planConversation + renderReply + 建议拒绝清理）；
  streamFinalAnswer（打字机上屏，异常退化为整段显示）。
- chatSession：1422 → **1349 行**；sendMessage 的档位/表达/上屏三段改为函数调用。
- 3 个源码守卫改读 finalize.js。
- 门禁：lint / 5647 tests / typecheck / strict / verify / playwright 5 通过。
- 下一步：sendMessage 的规则层 + 模型兜底 + 失败原因段继续抽；目标单函数 <150 行。
## T2-B3 · 直答/澄清/写意图拆分（part 3）

- 新增 src/renderer/src/ai/session/directTurn.js：
  buildDirectTurn({ q, askText, roles, routeDecision, store, opts, context })；
  覆盖 quickAnswer / securityRefusal / system-failure / clarify / 写意图（单条+批量）。
- chatSession：1349 → **1227 行**；sendMessage 开头四段改为一次 buildDirectTurn 调用。
- 1 个源码守卫（aiContext）改读 directTurn.js。
- 门禁：lint / 5647 tests / typecheck / strict / verify / playwright 5 通过。
- 下一步：sendMessage 的模型兜底分支（Agent/Plan/Query/RAG/Casual）与失败原因段。
## T2-B3 · 模型兜底拆分（part 4）

- 新增 src/renderer/src/ai/session/modelFallback.js：
  runModelFallback({ answer, askText, store, budget, onProgress, buildHistory, tryAgent, tryModelPlan,
  tryModelQuery, tryRagAnswer, tryCasualChat, agentPriorityEnabled, streamThinking, streamAnswer, nextMsgId })。
  覆盖 Agent → Plan → Query → RAG → Casual，以及 casual 空回答兜底。
- chatSession：1227 → **1138 行**；模型函数由 chatSession 注入，避免循环依赖。
- 恢复 enterModelWait() 调用；4 个源码守卫改读 modelFallback / 新接线。
- 门禁：lint / 5647 tests / typecheck / strict（323 文件，71 干净）/ verify / playwright 5 通过。
- 下一步：复杂问题 Agent 段与 failure/partial 收尾；然后 T2-B6/T3。
## T2-B3 · 复杂问题 Agent 拆分（part 5）

- 新增 src/renderer/src/ai/session/complexAgent.js：
  runComplexAgent({ answer, msgWrite, askText, store, budget, onProgress, agentPriorityEnabled,
  tryAgent, buildHistory, enterModelWait })；
  detectComplexity → tryAgent → reconcileWithRuleAnswer → 保留规则答案 refs。
- chatSession：1138 → **1113 行**。
- 等待阶段改为：模型路径保持 model 直到本轮 finally，不再在打字机前提前回 local-data；
  无模型路径仍是 local-data。
- 2 个源码守卫改读 complexAgent.js。
- 门禁：lint / 5647 tests / typecheck / strict（324 文件，71 干净）/ verify / playwright 5 通过。
- T2-B3 主要阶段已拆完（prepare/direct/model/finalize）；下一步 T2-B6 headless AI core 与 T3。
## T2-B3 · 复杂问题 Agent 拆分（part 5）

- 新增 src/renderer/src/ai/session/complexAgent.js：
  runComplexAgent({ answer, msgWrite, askText, store, budget, onProgress, agentPriorityEnabled,
  tryAgent, buildHistory, enterModelWait })；
  detectComplexity → tryAgent → reconcileWithRuleAnswer → 保留规则答案 refs。
- chatSession：1138 → **1113 行**；②c 段改为一次 runComplexAgent 调用。
- 等待阶段：模型路径保持 model 直到本轮 finally；无模型路径仍 local-data。
- 2 个源码守卫改读 complexAgent.js。
- T2-B3 主要阶段（prepare/direct/complex/model/finalize）已拆完。
- 门禁：lint / 5647 tests / typecheck / strict（324 文件，71 干净）/ verify / playwright 5 通过。
## T2-A1 · 8 条 E2E（完成）

新增 3 条 E2E：

- tests/e2e/ai-write-confirm.e2e.ts：AI 写提案 → 确认写入 → 谈话页总记录 1；
- tests/e2e/class-archive.e2e.ts：班级档案包 → 原生保存对话框替换 → zip 落盘；
- tests/e2e/student-rename.e2e.ts：学生改名 → 关联谈话 studentName 级联、studentId 不变。

当前 8 条：home / import-ai / help / backup-restore / settings-search / ai-write-confirm /
class-archive / student-rename；全量 **8 passed / 55.8s**（<8 分钟）。

## T2-A2 · 组件测试（完成）

- StudentProfileDrawer：9 it / 26 expect（既有）；
- ImportDialog：28 it / 106 expect（既有）；
- Settings：新增 tests/components/settingsView.test.js，1 个场景 12 个断言（四栏、搜索、切栏、清空）。

## T2-A3 · Windows CI（part 1）

- .github/workflows/ci.yml 新增 windows-e2e job：
  windows-latest → npm ci（保留 Electron 二进制）→ playwright install chromium →
  npm run build → npm run test:e2e；
- Ubuntu job 继续承担 lint/typecheck/strict/docs/coverage/build。
- 待补：release 时包冒烟（electron-builder + verify:package）与 PR/release 的 E2E 子集过滤。
### T2-A3 收口

- windows-e2e：PR 只跑核心 4 条（home/import-ai/help/settings-search）；release/manual 跑全量 8 条。
- 新增 windows-package job：仅 tag / workflow_dispatch，执行 electron:build:win + 上传 release/*.exe。
- CI 触发增加 tags v* 与 workflow_dispatch。
- YAML 已用 PyYAML 解析通过；尚未在 GitHub Actions 实跑。
## T2-B3 · sendMessage 管线拆分（完成）

- 新增 ai/session/ 模块：
  - modelCalls.js：模型查询/闲聊/续写/档位/Agent/Plan/等待阶段；
  - send.js：一次提问的完整回合管线；
  - narrateMessage.js：叙述层；
  - stop.js：generating + stopGenerating；
  - init.js：initSession / doInit；
  - answerActions.js：copyAnswer / materializeReportCards；
  - shortcuts.js：quickAsk / continueLastTask / openRequest / askSelected / sendLens；
  - turnState.js：轮次与中止控制器。
- chatSession.js：1138 → **35 行**，只做 re-export 门面，达到 M3 ≤300 目标。
- 11 个源码守卫改为读新模块；全量 5663 用例、8 E2E、verify 全绿。
- strict 清单 101 → 103。
## T2-A4 · 视觉基线扩展（完成）

- PAGES 16 → **30**：新增 finance / honor / discipline / safety / party / org / pcontact /
  stay / warnhelp / timetable / meeting / logs / health / help；
- 每页 2 视口（1366x960、1920x1080）× 2 主题（light/dark）= **120 张快照**；
- 动态区域继续由 data-visual-mask 遮罩（侧栏版本、试用徽标、通知徽标）；
- node scripts/visual-snapshot.mjs --update 刷新 manifest；
- node scripts/visual-snapshot.mjs → **120 张与基线一致**。
