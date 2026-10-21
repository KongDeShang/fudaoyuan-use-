# ai-core

Headless AI 核心（T3-B6，61 个纯模块；其中 10 个已 TS 化）。

## 边界

- 只允许纯逻辑：不 import Vue、Element Plus、Pinia store、组件、Electron、llmClient。
- 可以 import 纯工具函数（dates / normalize / 纯统计）。
- 界面与 IPC 调用留在 utils/ai 或 components 下，通过注入进入核心。
- 边界由 eslint.config.mjs 的 `ai-core/**` no-restricted-imports 检查。

## 已迁入（61）

- agentLoop.js
- agentTrace.ts
- aiTelemetry.js
- alertPanel.js
- alertRules.js
- answer.js
- answerBuilders.js
- answerDraft.js
- answerFilters.js
- answerFollowups.js
- answerGuard.js
- answerLayout.js
- answerLength.js
- answerShape.js
- complexity.ts
- compoundQuestion.ts
- contextResolution.ts
- conversation.js
- conversationDirector.js
- dataHealth.js
- demoMask.js
- draftsPanel.js
- entities.js
- expressionDensity.js
- failureGuide.js
- failureReason.ts
- htmlReport.js
- invariants.ts
- logsPanel.js
- memory.js
- memoryExtract.js
- modelQuery.js
- moduleExport.js
- narrateValidators.ts
- numberAssertions.ts
- pageContext.js
- persona.ts
- policy.js
- policyLibrary.js
- policySynonyms.js
- proactiveSuggest.js
- progress.js
- query.js
- queryFilters.js
- queryShape.js
- quickAnswers.js
- readTools.js
- roleResolver.js
- router.js
- schema.js
- selectionAsk.ts
- sessionSummary.js
- studentQuery.js
- studentRefs.js
- styleGuard.js
- toolResult.js
- verifier.js
- waitingStatus.js
- writeDrafts.js
- writeOps.js
- writeTools.js

## 兼容

旧路径 `utils/ai/<name>.js` / `utils/<name>.js` 保留 re-export，调用点与测试不用改。
