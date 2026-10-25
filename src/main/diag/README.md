# 诊断链路（feedback / error evidence / logs）

从「错误发生」到「开发者拿到可查的材料」的完整落地。**新增模块，不替换**现有
`crashGuard.js` / `diagnostics.js` / `diagnosticPackage.js` / `feedbackIpc.js`。

设计目标只有三条：

1. **每一条业务错误都留痕**（不只是致命崩溃），且是结构化的、能按指纹聚合的；
2. **脱敏只有一份实现**，在主进程做；渲染层永远不负责"洗数据"；
3. **日志落在反馈附件的白名单目录里**，这样"把日志附到反馈邮件"不需要再开放行口。

---

## 1. 模块清单

### 主进程 `src/main/diag/`

| 文件 | 职责 | 关键导出 |
|---|---|---|
| `redact.js` | 自由文本脱敏 + 取码 + 指纹 | `redactText` `extractCode` `fingerprint` |
| `error-report.js` | 结构化错误报告契约（白名单 + 格式化） | `createReport` `normalizeReport` `formatReportText` `createRegistry` |
| `jsonl-log.js` | 通用 JSONL 追加/轮转 | `createJsonlLog` |
| `error-evidence-log.js` | `error-evidence.jsonl`（5 MB 轮转） | `createErrorEvidenceLog` |
| `network-log.js` | `network-diagnostics.jsonl`（240 条 / 512 KB） | `createNetworkLog` `sanitizeEvent` |
| `startup-log.js` | `startup-performance.jsonl`（2 MB 轮转） | `createStartupLog` |
| `index.js` | 组装 + IPC 注册 | `createDiagnostics` `registerDiagnosticsIpc` |

落盘位置（全部在 `userData/diagnostics/` 下，与反馈附件白名单一致）：

```
userData/diagnostics/
  logs/
    error-evidence.jsonl
    error-evidence.previous.jsonl
    diagnostic-events.jsonl
    network-diagnostics.jsonl
    startup-performance.jsonl
    问题诊断日志/            ← 也可让两份 jsonl 直接落这里，二选一，别混
```

> 现状：`error-evidence.jsonl` / `startup-performance.jsonl` 在 `logs/问题诊断日志/`，
> `network-diagnostics.jsonl` / `diagnostic-events.jsonl` 在 `logs/`。这是沿用现有
> 目录习惯；如果更想要"一个文件夹全装下"，把 `index.js` 里的 `evidenceDir` 改成
> `logsRoot` 即可（`location()` 会跟着变，界面不用改）。

### 渲染层 `src/renderer/src/utils/diagnostics/`

| 文件 | 职责 |
|---|---|
| `client.js` | 订阅 `rendererErrors`，把新错误交给主进程；提供摘要/复制/导出/清空 |
| `saveDiagnostics.js` | 保存掐表：超阈值记一条 warn 事件（**不中断保存**） |
| `networkTrace.js` | `tracedFetch()` 与可选的全局 fetch 包装 |

---

## 2. 实现路径（四批，按依赖顺序）

### 批次 1 · 只落盘，不改界面（半天）

1. 新增 `src/main/diag/`（本目录已有）。
2. `src/main/index.js` 里初始化并注册 IPC：

```js
const { createDiagnostics, registerDiagnosticsIpc } = require('./diag')

// 与其它 register*Ipc 放在同一处（assertTrusted 已由 createAssertTrusted 产出）
const diag = createDiagnostics({ userDataDir: app.getPath('userData') })
registerDiagnosticsIpc({ ipcMain, kit: diag, assertTrusted })
```

3. 主进程其他模块需要记错误时：

```js
diag.recordError(error, { feature: 'llm', operation: 'chat.request' })
```

**验收**：故意 `throw new Error('TEST_FAILED')`，确认
`userData/diagnostics/logs/错误证据.jsonl` 里出现一条报告，且消息里没有绝对路径。

### 批次 2 · 渲染层接线（1 天）

1. `src/preload/index.js` 的 `electronAPI` 里加 `diag` 命名空间（见第 3 节）。
2. `src/renderer/src/main.js` 在装完 `installRendererErrorHandlers` 之后：

```js
import { installDiagnostics } from './utils/diagnostics/client'
import router from './router'

installDiagnostics({
  getRoute: () => router.currentRoute.value.fullPath,
  getVersion: () => __APP_VERSION__,
  onReport: (result) => {
    // 可选：把 report_id 挂到 ErrorFeedbackPrompt 上，反馈时一并带出去
  }
})
```

3. 在设置页「排错材料」区块加两个按钮（复用现有 `Settings.vue` 的按钮风格）：
   - 「打开诊断日志」→ `openDiagnosticLogFolder()`
   - 「清空本机诊断记录」→ `clearDiagnosticEvidence()`

**验收**：触发一次前端异常 → `error-evidence.jsonl` 多一条；`report_id` 与
界面提示的一致；关闭应用重开后，`getDiagnosticSummary()` 仍能看到历史条数。

### 批次 3 · 网络与启动轨迹（1 天）

1. 在 AI / 授权 / 更新这三个网络出口改用 `tracedFetch(...)`（不要全局包装）。
2. 启动流程里已有打点的地方，收集成 `{trace_id, phases, operations}` 交给
   `diag.recordStartup(...)`（可以放在现有的 boot 完成回调里）。
3. 保存链路外层套 `observeSave(promise, { part: 'students', onSlow })`。

**验收**：拔网线触发一次 AI 请求 → 网络日志里有 `phase:"failed"` 与
`error_code:"NETWORK_UNAVAILABLE"`，且 `endpoint` 里没有查询串。

### 批次 4 · 接入反馈与诊断包（半天）

1. `diagnosticPackage.js` 打包时把 `diag.exportBundle()` 的结果写成一个
   `error-evidence.json` 条目（zip 里多一个文件，不改原有结构）。
2. 反馈邮件附件已经只允许 `userData/diagnostics/`，日志天然在白名单内；
   在 `feedbackIpc.js` 的附件选择里加一项"最近的诊断日志"即可。
3. 设置页的"导出排错包"保持不动（它是给人读的 zip）；新按钮是"导出证据包"（JSON）。

**验收**：反馈邮件能带上 `error-evidence.json`，且 zip 解压后正文里搜不到
姓名 / 学号 / 手机号。

---

## 3. 接线片段

### preload

```js
// src/preload/index.js · contextBridge.exposeInMainWorld 的对象里
diag: {
  error: (payload) => ipcRenderer.invoke('diag:error', payload),
  format: (payload) => ipcRenderer.invoke('diag:error-format', payload),
  event: (payload) => ipcRenderer.invoke('diag:event', payload),
  network: (payload) => ipcRenderer.invoke('diag:network', payload),
  networkSnapshot: () => ipcRenderer.invoke('diag:network-snapshot'),
  startup: (payload) => ipcRenderer.invoke('diag:startup', payload),
  summary: () => ipcRenderer.invoke('diag:summary'),
  location: () => ipcRenderer.invoke('diag:location'),
  export: () => ipcRenderer.invoke('diag:export'),
  clear: () => ipcRenderer.invoke('diag:clear')
}
```

### IPC 契约

| 通道 | 入参 | 出参 |
|---|---|---|
| `diag:error` | `{payload, context}` | `{report_id, report, duplicated}` |
| `diag:error-format` | `{payload, context}` | `string`（可直接复制） |
| `diag:event` | `{level, feature, operation, code, message, duration_ms}` | 落盘行 |
| `diag:network` | 事件对象 | 清洗后的事件 |
| `diag:network-snapshot` | — | `event[]` |
| `diag:startup` | 轨迹对象 | 清洗后的轨迹 |
| `diag:summary` | — | `{session_reports, error_log, network, startup, events}` |
| `diag:location` | — | `{root, evidence, network, startup, events}` |
| `diag:export` | — | `{kind:'edu.diagnostics.evidence', ...}` |
| `diag:clear` | — | `true` |

所有通道都过 `assertTrusted(event)`（与现有 IPC 一致）。

---

## 4. 与现有模块的分工

| 场景 | 用哪个 |
|---|---|
| 主进程未捕获异常 / 渲染进程崩溃 | `crashGuard.js`（已有，保持） |
| 用户点"导出诊断信息"看整机体检 | `diagnostics.js`（已有，保持） |
| 用户点"导出诊断包"发 zip | `diagnosticPackage.js`（已有，保持） |
| **每条业务错误的结构化留痕 / 指纹 / 跨重启统计** | 本目录（新增） |
| **慢保存 / 网络 / 启动轨迹** | 本目录（新增） |
| 反馈邮件发送与验证码 | `feedbackIpc.js`（已有，保持） |

不要在本目录里再实现一份 zip 或 SMTP —— 那会把"谁能发数据出去"变成两个入口。

---

## 5. 隐私边界（必须保持）

- 报告与日志里**没有**：学生姓名/学号/身份证/手机号、业务记录正文、附件内容、
  模型 Key、激活码、工作区绝对路径。
- 路径、文件名、URL 查询串、令牌、邮箱由 `redact.js` 统一处理；学生号码由
  `desensitize.maskText` 兜底（留头留尾，不是整段抹掉 —— 报告仍要可读）。
- 网络日志只保留白名单路径段，其余变 `:segment`；查询串整段丢弃。
- 栈只留前 12 行；消息截 1200 字；事件消息截 800 字。
- 磁盘上仍是明文 JSONL（`mode:0600`）。它不是加密存储 —— 如果需要防本机其他
  用户读取，交给操作系统的用户目录权限，不要在日志层做"假加密"。

---

## 6. 测试建议

纯函数优先，文件系统用临时目录：

```js
// tests/unit/diag-redact.test.js
const { redactText, extractCode, fingerprint } = require('../../src/main/diag/redact')

test('路径与令牌不外泄', () => {
  const out = redactText('读取 C:\\Users\\kou\\学生名单.xlsx 失败 Authorization: Bearer abc.def')
  expect(out).not.toMatch(/kou|学生名单|abc\.def/)
  expect(out).toContain('[本地路径]')
})

test('手机号/学号兜底打码', () => {
  expect(redactText('学号 2024010001 手机 13812345678')).not.toMatch(/2024010001|13812345678/)
})

test('取码顺序', () => {
  expect(extractCode(Object.assign(new Error('x'), { code: 'STUDENT_SAVE_FAILED' }))).toBe('STUDENT_SAVE_FAILED')
  expect(extractCode(new Error('AI_PROVIDER_REQUEST_FAILED:401:ASSERTION_EXPIRED'))).toBe('AI_PROVIDER_REQUEST_FAILED:401:ASSERTION_EXPIRED')
})
```

```js
// tests/unit/diag-log.test.js
const os = require('node:os')
const fs = require('node:fs')
const path = require('node:path')
const { createDiagnostics } = require('../../src/main/diag')

test('报告落盘且去重合并', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-diag-'))
  const kit = createDiagnostics({ userDataDir: dir })
  const first = kit.recordError(new Error('X'), { feature: 'test', operation: 'unit' })
  const second = kit.recordError(new Error('X'), { feature: 'test', operation: 'unit' })
  expect(second.report.error.occurrence_count).toBe(2)
  await kit.errorLog.flush()
  const lines = fs.readFileSync(first.report ? kit.location().evidence.file : '', 'utf8').trim().split('\n')
  expect(lines.length).toBeGreaterThan(0)
  fs.rmSync(dir, { recursive: true, force: true })
})
```

> 注意：`createRegistry` 的 8 秒合并窗口用 `Date.now()`；测试里连续两次调用会命中
> 合并，这是预期行为（要测"两条独立报告"就传入不同的 `feature`）。

---

## 7. 已知取舍

- **不做自动上传**。本项目反馈走用户自备 SMTP，没有反馈服务端；自动上报会引入
  "往哪发、谁鉴权、怎么限流"一整套问题。需要时把 `recordError` 的结果接到
  `diag:export` 的消费方即可（传输层是可插拔的）。
- **不记录响应正文**。所以"AI 返回了乱七八糟的内容"这类问题，日志只能证明
  请求成功，不能证明返回内容 —— 那类问题继续走"用户复制原文/截图"。
- **慢保存只观察不打断**。宁可让用户多等 30 秒，也不能因为超时中断一次写入。
- **全局 fetch 不默认包装**。三方库对 `fetch` 的身份/绑定有假设；只包自家出口。
