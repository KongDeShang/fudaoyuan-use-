# ai-core

Headless AI 核心（T3-B6，渐进迁移中）。

## 边界

- 只允许纯逻辑：不 import Vue、Element Plus、Pinia store、组件、Electron、llmClient。
- 可以 import 纯工具函数（dates / normalize / 纯统计）。
- 界面与 IPC 调用留在 utils/ai 或 components 下，通过注入进入核心。

边界由 eslint.config.mjs 的 `ai-core/**` no-restricted-imports 检查。

## 已迁入

- compoundQuestion.js
- failureReason.js
- invariants.js
- complexity.js
- narrateValidators.js
- persona.js

## 兼容

旧路径 `utils/ai/<name>.js` 保留 re-export，调用点与测试不用改。
