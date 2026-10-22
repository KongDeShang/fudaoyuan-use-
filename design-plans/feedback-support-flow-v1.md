# 低门槛反馈与可导出支持包

Written against: `0320e3a`

## Evidence chain

- Surface: `设置 → 关于本程序 → 帮助与反馈`，以及运行期错误弹窗中的「反馈问题」。
- Problem: `src/renderer/src/components/feedback/FeedbackDialog.vue` 把 SMTP 服务器、端口、发件账号、授权码和邮箱验证码放进了普通反馈流程；反馈类型固定为「其它」，没有微信字段；桌面端只提供直接发信，没有把「导出反馈包」作为普通入口。
- Design evidence: `C:/Users/kong/Desktop/counselor-desk-5.5.1-产品分析与复刻方案.md` 第三部分主张低门槛、默认脱敏、失败不丢和离线兜底，但不要求照搬评分、回执与工单。
- Owner: `src/renderer/src/components/feedback/FeedbackDialog.vue`。
- Scope and affected surfaces: `FeedbackDialog.vue`、`ErrorFeedbackPrompt.vue`、`Settings.vue`、`SettingsAboutPane.vue`、`utils/feedback.js` 及相关测试。
- Uncertainty: 当前项目没有反馈中转服务，因此第一版不能承诺回执、技术支持回复或在线工单状态。

## Design decision

把反馈从“配置一台邮件发送机”改成“写清楚、留联系方式、选择随附材料、拿到一个可发送的包”。问题反馈与优化建议共用同一个对话框，但保留不同标题和正文模板。邮箱与微信都可见、都选填；至少保留一种可选联系方式，不强制注册或验证。

主路径是「导出反馈包」。次路径是「复制反馈内容」。有系统默认邮件客户端时再提供「打开邮件」，只填入收件人、标题和正文，不要求用户配置 SMTP，也不能假装诊断包已经自动附上。

对话框结构：

```text
意见反馈
[问题反馈] [优化建议]

想说的话
[多行文本框]

联系方式（选填）
[邮箱] [微信]

随反馈携带
[✓] 应用版本与当前页面
[✓] 最近一次错误        [查看]
[✓] 诊断信息            [说明]

导出内容：反馈.txt、错误记录、脱敏环境与日志；不含学生业务数据。

[导出反馈包] [复制反馈内容] [打开邮件]
```

从错误弹窗进入时，默认带上最近一次错误；从设置页进入时，没有错误就不显示这一项。优化建议默认不强调诊断，但仍允许用户附带。

已渲染的视觉基准：

- `design-plans/feedback-concept-light.png`
- `design-plans/feedback-concept-dark.png`
- 可编辑概念稿：`design-plans/ui-concept.html`

## Reuse

- `src/renderer/src/utils/feedback.js` 的 `validateFeedback`、`buildFeedbackSubject`、`buildFeedbackBody`。
- `src/renderer/src/utils/diagnosticsExport.js` 的 `buildDiagnosticsPayload`。
- `src/renderer/src/utils/ebridge.js` 的 `exportDiagnosticPackage` 与 `openPath`。
- `src/main/diagnosticPackage.js` 的白名单打包和脱敏能力。
- `src/renderer/src/components/settings/SettingsAboutPane.vue` 中现有的行式设置卡结构。
- Exemplar: `src/renderer/src/components/feedback/ErrorFeedbackPrompt.vue` 的“导出诊断信息 / 反馈问题”双出口。

不需要新增反馈网络服务或本地数据库。第一版复用现有 zip 打包入口。

## Changes

1. `src/renderer/src/components/feedback/FeedbackDialog.vue`
   - Change: 删除 SMTP 配置、授权码、验证码、倒计时和验证状态；改为类型分段、正文、邮箱、微信、随附材料与三种出口。
   - Preserve: 错误现场预填、隐私提示、发送中/导出中防重复、失败时保留已填内容。
   - Verify: 新用户第一次打开就能填写并导出，不发生邮箱验证；桌面端首屏不出现服务器、端口或授权码。

2. `src/renderer/src/utils/feedback.js`
   - Change: 正文明确区分「问题反馈 / 优化建议」、邮箱、微信、最近错误和诊断说明；不要继续把邮箱同时当作发件人和唯一联系方式。
   - Preserve: 正文长度校验和现有主题格式；反馈正文仍由用户原样提供。
   - Verify: 两种类型生成的标题与正文可区分；只填微信或不填联系方式时行为有明确规则，不生成“未填写，无法回访”之类误导文案。

3. `src/renderer/src/components/feedback/ErrorFeedbackPrompt.vue`
   - Change: 只保留一个「反馈这个问题」入口，打开重设计后的对话框，并把当前错误作为默认随附项。
   - Preserve: 每次会话最多提示一次、「不再提示」和独立导出诊断包的快捷路径。
   - Verify: 从错误现场进入后，用户不用重新描述错误；取消错误附件后，包里确实不包含该错误。

4. `src/renderer/src/views/Settings.vue` 与 `src/renderer/src/components/settings/SettingsAboutPane.vue`
   - Change: 移除反馈收件邮箱配置文案和旧的邮件/SMTP 状态表达；帮助卡只显示“意见反馈”“使用指南”，反馈对话框内部负责编辑联系邮箱与微信。
   - Preserve: 设置搜索仍能定位「帮助与反馈」；现有诊断包入口与数据体检不被删除。
   - Verify: 设置页不再出现普通用户无法理解的 SMTP 概念；两个反馈入口产生一致的表单与导出结果。

5. 测试
   - Change: 增加反馈类型、邮箱/微信正文、错误附件开关、无诊断导出、桌面端导出文件名的用例；更新仍依赖 SMTP 文案的旧断言。
   - Preserve: 诊断包只含白名单字段，不含授权、密码、学生记录正文。
   - Verify: 单元测试覆盖两条反馈类型和三种出口；静态检查确认普通反馈路径不再调用 SMTP 验证接口。

## Scope

- Inherit: 设置页反馈入口、运行期错误反馈入口、浏览器预览的反馈导出。
- Verify: 关于页搜索跳转、错误提示关闭逻辑、诊断包导出、剪贴板失败时的反馈。
- Exclude: 在线回执、客服回复轮询、评分星级、图片标注、后台反馈看板。这些依赖服务端，不能在没有后端时伪装成已完成。
- Exclude: 删除主进程里现有的 SMTP handler；第一版先切断普通用户界面，后续确认无调用后再清理依赖。

## Validation

- Product: 用户从设置页或错误现场打开反馈，只填写想说的话和可选联系方式，就能导出一个开发者可读的反馈包。
- Interface: 验证问题/建议切换、只有邮箱、只有微信、两者都不填、超长正文、无最新错误、浏览器预览、窄窗口和键盘焦点。
- System: 核对导出 zip 的文件清单、错误附件开关、脱敏结果和不含学生正文的承诺是否一致。
- Repository: `npm run test:unit && npm run lint && npm run build` → 全部通过。

## Stop conditions

- Stop if 产品要求“在线发送成功”而不提供可用的反馈服务端；此时只能把邮件打开或本地导出描述为兜底。
- Stop if 现有诊断包无法按“最近错误”和“完整诊断”分别控制；先调整包格式与测试，不能在开关文案上含糊。

## Design documentation

- After acceptance and validation: 在项目设计文档记录“普通反馈不要求 SMTP；主路径是本地反馈包，在线回执不在当前版本能力内”。
