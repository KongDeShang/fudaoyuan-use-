# 辅导员工作平台 (edu-workbench) · 代码评审与优化升级建议

> 评审对象：`D:\edu-workbench` v2.2.0（Electron 44 + Vue 3.5 + Pinia + Vite 8，约 8 万行 / 202 个测试文件）。
> 方式：主进程、preload、渲染层核心（store/router/domains/features/utils）、视图与组件、工程化配置四条线并行精读，
> 并对下列每一条结论都回到源码逐条复核（文件:行）。只读，未修改任何业务文件。
> 行号对应当前工作副本，重构后可能漂移，请以代码内容为准。

---

## 一、总体评价

这是一个**工程成熟度明显高于同类个人项目**的代码库：分层清晰（main / preload / renderer）、
单一数据源纪律强（`domains/registry.js` 推导路由与菜单、`backup.js` 一份集合表供导出/体检/恢复共用）、
失败语义被认真对待（`appStore.saveToStorage` 读不到底稿就拒写、恢复出厂代际守卫、两副本取新）。

尤其值得肯定：

- **安全边界**：`contextIsolation + sandbox + nodeIntegration:false`（`src/main/index.js:397-404`）、
  contextBridge 白名单（`src/preload/index.js`）、CSP 生产/开发分离（`index.js:152-179`）、
  Electron fuses 关掉 `runAsNode/nodeOptions/cliInspect`（`electron-builder.yml:79-82`）、
  `trust.js` 解析 origin 再比对而非 `startsWith`、`isInsideDir` 比到 `path.sep`。
- **数据完整性**：`atomicWrite`（临时文件 + fsync + rename）、导入失败会重标脏并重试、
  `crypto.js` 先验算法与迭代次数上界再派生密钥（防"畸形信封烧 CPU"）。
- **不变量测试**：`tests/builderConfigs.test.js`、`indexHtmlCsp.test.js`、`relativeImports.test.js`、
  `releaseChanges.test.js` 把注释里的理由变成了可执行判据 —— 这是全仓最强的一环。

因此下面的清单不是"这个项目不行"，而是一个已经做得很好的项目**还剩哪些真实的坑**。
按"该不该马上改"排序。

---

## 二、P0 · 建议尽快修

### P0-1 反馈发信通道可被当成"任意收件人 + 任意附件"的外发通道
**证据**：`src/main/feedbackIpc.js:87-101` 的 `feedback:send` 只做 `assertTrusted` + 字段格式校验；
既不校验 `replyTo` 是否真的过了 `feedback:verifyCode`（L71-84 的结果没有留存/比对），
也不经过 `netGuard`，还直接把 `payload.attachments` 交给 `sendMail`；
`src/main/mailSender.js:43-48` 用 `{ path }` 让 nodemailer **按路径读本机任意文件**作为附件；
凭据是随包分发的内置授权码（`src/main/feedbackRelay.js:22`）。
**影响**：任何能在渲染层执行代码的一方（控制台、被绕过的渲染进程）可以：
① 用应用的 SMTP 凭据向任意地址发信；② 把本机任意文件当附件外发；③ 在"连接外部网络"开关关闭时依然出网。
`feedbackRelay.js:13-15` 已把"凭据随包分发"写成自觉取舍，但**取舍一旦叠加"可绕过验证码 + 可外发任意文件"就超出了原本的风险边界**。
**改法**（低成本、不改变正常流程）：
- `feedback:send` 要求 `replyTo` 必须存在于"已通过 `verifyCode`"的集合里（`verifyCode` 通过时把它记进一个 Set，发送后消费掉）；
- `attachments` 每一项用 `isInsideDir(userDataDir, a.path)` 限定，并只允许白名单扩展名；
- 发送前先 `netGuard.refuseIfOff('mailto')`，把 SMTP 纳入 `tests/netCallSites.test.js` 的闸门清单。

### P0-2 恢复出厂可能"静默失败"
**证据**：`src/renderer/src/views/Settings.vue:1995` 的 `} catch (_) {}` 覆盖了整段不可逆操作 ——
`store.destroyStorage({ clearAll: true })`（L1980）、文件删除、`sessionStorage.clear()`（L1981）、
`location.reload()`（L1994）。只有"删不掉的清单"那一条走 `ElMessageBox.alert`（L1986）。
**影响**：一旦 `destroyStorage` 抛错，用户看到界面无反应，会认为"恢复出厂没生效"而反复操作；
而部分数据可能已被删除 —— 这是最难排查的一类状态。
**改法**：`try` 只包 `ElMessageBox.confirm`（用于吞掉"用户取消"），
删除各步骤分别 `try/catch` 并以 `ElMessageBox.alert` 如实报错。

### P0-3 照片资产：静默丢失 + 不进备份
**证据**：`src/renderer/src/utils/photoStore.js:33-37` 的 `saveAll` 用 `catch (_) {}` 吞掉 `localStorage.setItem`
的配额异常；L49-64 的 `migratePhotoAssets` **先清空** `s.photo` 再 `saveAll`，写失败不回滚；
而 `src/renderer/src/utils/backup.js:64-71` 的 `BACKUP_COLLECTIONS` **没有 `wb:photos`**。
**影响**：照片桶（`wb:photos`）与数据降级副本共享同一个 ~5MB localStorage 配额，
配额一满就静默丢照片；同时照片不随任何备份导出 —— 换机/恢复后头像全部丢失，而导入报告也不会提及。
**改法**：短期 `saveAll` 返回成败、失败时**不动** `s.photo` 并提示；
中期把照片搬进 IndexedDB 独立 object store（或主进程文件），并纳入备份 payload 与导入报告。

### P0-4 迁移留底写 localStorage，几乎必然失败
**证据**：`src/renderer/src/stores/appStore.js:332-343` 把**整库 JSON** 写进一个 localStorage 键；
而同文件 `LS_MAX_CHARS = 4 * 1024 * 1024`（L1031）已经承认"几百名学生就远超配额"。
按 L329 的契约"写不成就抛"，超配额会**中止迁移**。
**影响**：真实数据量下迁移会直接卡在"备份写不进去"，用户既升不了级、又不知道怎么办。
**改法**：留底改走主进程文件（复用 `backupFiles`）或 IndexedDB 独立键 —— 它本来就是"整库快照"，不该塞进 5MB 的桶。

### P0-5 迁移断档仍给数据盖上目标版本号
**证据**：`src/renderer/src/utils/dataMigration.js:69` 缺升级函数时 `break`（就此停下），
但 L171 无条件 `withDataVersion(draft, to)` 把数据标成**目标版本**。
**影响**：一旦"改了 `SCHEMA_VERSION` 忘了补升级函数"，数据会被标记为新版，
此后**永久跳过**那段本应执行的升级 —— 与 L60-63 注释的意图正好相反，且没有任何报错。
**改法**：`steps.length !== to - from` 时返回 `ok:false`（当作开发错误当场暴露），不要写版本号。

### P0-6 打包自检存在"假绿灯"
**证据**：`scripts/verify-package.mjs:88-123` 只比对「包内 `dist/` ↔ 本地 `dist/`」、
`src/main`、`src/preload`；全文**没有出现 `src/renderer`**。
**影响**：这正是它文件头声称要防的场景 —— "改了 `.vue` 忘了 `vite build`"时，
`dist` 与包完全一致，自检通过，而包里跑的是旧界面。README 里"这个项目已因此补做过两次重新打包"说的就是它。
**改法**：照该文件已有的 mtime 手法（L208-222），加一条"`src/renderer` 下最新 mtime > `dist/index.html` 即失败"。

---

## 三、P1 · 高价值优化

### 正确性隐患

1. **`studentTags` 读了两个不存在的 store 键**｜`src/renderer/src/utils/studentTags.js:71-76`
   用 `store.scholarship` / `store.competition`，而 store 导出的集合里只有 `honor / comp / compAwards / compWorks`
   （`stores/appStore.js:794-804`）。因有 `|| []` 兜底，**科创获奖永远不会点亮"获奖"标签**，且不报错。
   → 改用 `store.honor || store.comp || store.compAwards`。

2. **功能门控体系整体空转、且可绕**｜`router/index.js:35` 自认"没有一条路由挂 `meta.featureFlag`"，
   全仓 domains 确认无一处声明 → `features/routeGuard.js` 是死代码；
   档位偏好存 localStorage（`features/tierStore.js`，L15-18 自认"用户自己能改"）；
   而 `models:download`（`main/llm/modelManager.js:660-680`）只校验来源与网络开关，**没有任何 license/tier 校验**。
   另有 `ai.rag / student.profile / policy.library / update.auto / sync.lan / role.cadre` 在 `featureFlags.js` 里声明，
   但全项目无第二处引用 —— 实测 15 个开关里有 6 个从未接线。**影响**：升级档位的价值承诺没有落地，devtools 即可越过。
   → 要么给页面挂 `meta.featureFlag`/接入 `FeatureGate`，要么删掉这份表与守卫，别留"看起来有"的假象。

3. **`uid()` 同毫秒可碰撞**｜`src/renderer/src/utils/dates.js:205-209` = 毫秒 + 4 位 base36（约 168 万空间）。
   批量导入在同一毫秒内连续建记录时按生日问题估算，500 条一次导入的碰撞概率约 7%；
   碰撞会让 `useCrud` 的 `findIndex` 与按 id 去重错乱。→ 换 `crypto.randomUUID()`。

### 性能（都在渲染热路径上）

4. **照片是 O(行数 × 桶大小)**｜`photoStore.js:40-43` 的 `getPhoto` 每次都执行 `loadAll()`（L24-31）——
   即对整桶做一次 `JSON.parse(localStorage.getItem('wb:photos'))`；
   而 `Students.vue:143` 在卡片 `v-for` 里逐卡调用 `getStudentPhoto(student)`（`utils/studentProfile.js:98-104`）。
   500 张照片 × 20KB = 10MB 的桶，一次渲染就是 500 次全量解析。
   → 模块级缓存 + 迁移时失效（或搬 IndexedDB 后走响应式 Map）。

5. **`studentTags` 是 O(学生 × 全表)**｜`utils/studentTags.js:35-101` 对每个学生线性扫描
   `scores/psych/focus/finance/honor/org/dorm/stay/discipline/talks`；
   调用点在 `Students.vue:300`（每张卡）、`:623`（按标签筛选时**逐学生**）、`:731`（导出）、
   `StudentProfileDrawer.vue:858`。→ 照 store 里已有的 `studentNameIndex` 模式，按 `dataRevision` 预建
   `name → tags` 索引。

6. **考勤格子重复全表 find**｜`views/Attendance.vue:170-182` 每格调用 `recordOf` 3 次、
   `lessonOf` 3 次，而 `recordOf`（L391-398）是对 `store.attendance` 的 `find`；7×N 格 ≈ 每渲染数百次全表扫描。
   → `computed` 预建 `${date}-${period} → 记录` 的 Map。

7. **学生卡片重复全表 find**｜`views/Students.vue:685-692` 的 `getFocusLevel`/`isCrisis` 每次
   `store.focus.find` / `store.psych.some`，且 `focusTagType`（L694）与模板又各调一遍。
   同文件 `recentDynamics`（L702-704）已经用了预建 Map —— 把同一手法用到 focus/psych 即可。

8. **单条编辑的落盘代价偏高**｜`stores/appStore.js:217` 把 `logs` 放进 `SAVE_SYNC_PARTS`，
   于是每次写操作日志都立即 `flushNow`（L241-242）；
   而每次 flush 会对**所有集合**做 `JSON.parse(JSON.stringify(...))`（L1170-1177）
   再整体 `JSON.stringify(data)` 写 localStorage（L1211）。→ `logs` 移出该 Set；
   可克隆性用一次 `structuredClone` 解决，避免双份序列化。

9. **`el-tab-pane` 未 lazy**｜`views/Scores.vue:53/163/266` 三个页签（内含 8 张表）在首屏全部构建。
   → 加 `lazy` 属性即可。

### 主进程健壮性

10. **`license.json` 非原子写**｜`main/license.js:238` 用 `writeFileSync`，而 `startup/lockStore.js:56` 已改用
    `writeJsonAtomic`。写坏 → "授权文件无效" → 静默降回基础档。→ 统一 `writeJsonAtomic`。

11. **自动备份可能用空 payload 覆盖"最新备份.json"**｜`main/backupIpc.js:230-238` 先写 `LATEST_BACKUP_NAME`
    再写轮转文件；空库守卫只在渲染层（`utils/backupFlow.js:395`）。→ 主进程侧用 `hasAnyRows` 再兜一道。

12. **下载中可删除档位**｜`main/llm/modelManager.js:576` 的 `deleteModel` 不检查 `isDownloading()`（L457），
    而下载正在追加写 `.part`（L308）→ 必然 EPERM 或 rename 落空。→ 函数开头拦一道。

13. **偏好文件裸写**｜`netGuard.js:64`、`autoUpdater.js:130`、`llmEngine.js:57`；
    这些文件损坏即静默丢失联网策略 / 更新策略 / 模型档位。→ 统一 `writeJsonAtomic`。

14. **诊断导出的脱敏不一致**｜`main/appIpc.js:238` 把 `rendererInfo.errors` 原样交给报告，
    而 zip 出口先过 `scrubErrors`（`diagnosticPackage.js:210-211`）。→ 把 `scrubErrors` 提到 `desensitize.js` 共用。

### 体积与工程化

15. **Element Plus 全量 CSS 与"按需引入"自相矛盾**｜`renderer/src/main.js:12` 引入 `element-plus/dist/index.css`，
    而 `vite.config.mjs:17-21` 的 resolver 设了 `importStyle:false`（只按需引 JS）。
    实测 dist：`vendor-element` JS 753KB + **CSS 355KB**。→ 把样式也按需（resolver 去掉 `importStyle:false`）并删掉全量 CSS，
    注意 `.dark` 变量与层叠顺序（`main.js:11-19`）需一并回归。

16. **293 个图标全量全局注册**｜`main.js:120-122`，对应入口 chunk 实测 473KB。
    作者的理由（`<component :is="字符串">`）成立，但可用"白名单 + 测试"收口 ——
    项目已有 `tests/iconNames.test.js` 盯着名字，把它扩展成"引用了但未注册即失败"即可安全瘦身。

17. **release 脚本的旧版本拦截会误报，且只 warn**｜`scripts/release.js:118` 用 `f.includes(VERSION)` 过滤，
    而 L151-156 自己生成**无版本号**的 `edu-workbench-setup.exe` → 第二次发版必被判成"不属于本版本"，L121 仅 `console.warn`。
    → 把稳定名排除后再筛，其余 foreign 直接 `process.exit(1)`。
    另：`latest.yml` 生成（L143）后无人复核，`.blockmap` 也不检查 —— 而差分更新是唯一的更新形态
    （`electron-builder.yml:143-152`）。→ `verify-package` 增"blockmap 存在 + latest.yml 的 size/sha512 与产物一致"。

18. **测试盲区**｜202 个测试文件很强，但：无任何浏览器/Electron E2E；
    `vite.config.mjs:80` 固定 `environment:'node'`，没有 `@vue/test-utils`/jsdom，
    组件只有"读源码文本"式断言（171 处），模板绑定、watch、表单重置类回归无人守；
    `mailSender.js`、`feedbackRelay.js`、`startup/tray.js` **零命中**，而它们正是出网面与托盘常驻面。
    另 `llmEngine.js:25`、`modelManager.js:38` 直接 `require('electron')`，纯 node 下无法单测
    （与 `netGuard.js:35`"不 import electron 便于单测"的自觉相反）。
    → 建议补：一条 Electron 冒烟 E2E（启动 → 导入备份 → 断言数据 → 重启 → 断言持久化）、
    一个 jsdom project 覆盖高危组件、把发信抽成可注入依赖的纯函数后单测。

19. **卸载/卸载清理不彻底（次要）**｜拖拽监听与定时器未随组件卸载清理
    （`components/student/StudentProfileDrawer.vue:808-810/826/897`）、
    `Students.vue` 的 `IntersectionObserver` 创建后不 `disconnect`。→ 在 `onBeforeUnmount` 补齐。

---

## 四、P2 · 升级项（按性价比）

| # | 事项 | 证据 | 建议 |
|---|---|---|---|
| 1 | 死代码：`StudentDonut.vue` / `TrendChart.vue` / `useEcharts.js` 无任何视图引用 | 全仓 grep 仅三者互引 | 要么接上，要么删组件 + `echarts/vue-echarts` 依赖（`vite.config.mjs:43` 的 `vendor-echarts` 是死配置）；否则下一个人一引用就把 ~1.1MB 带进包 |
| 2 | 无生产 sourcemap，崩溃栈不可读 | `vite.config.mjs:29-47` 默认 false；`crashGuard` 存的是压缩栈 | `sourcemap:'hidden'`，`.map` 只本地留存、不入包 |
| 3 | 体积警告被静音 | `vite.config.mjs:32` `chunkSizeWarningLimit:1200` | 降回 600，把 element-plus 真正按需拆，或写死体积预算 |
| 4 | ESLint 缺关键 vue 规则 | `eslint.config.mjs` 用 flat/essential | 补 `vue/no-v-html`（`Onboarding.vue:14` 正在用）、`no-unused-properties`、`no-template-shadow`、`no-setup-props-destructure` |
| 5 | CJS 被按 ESM 解析 | `package.json` `type:commonjs` vs `eslint.config.mjs:33-37` 全设 `sourceType:'module'` | 按目录拆 `sourceType` |
| 6 | 敏感草稿明文进 localStorage | `utils/useFormDraft.js:67`，由 `EditorModal.vue:279` 对 talks/psych 启用；`Settings.vue:1981` 只清 `sessionStorage` | 改 `sessionStorage`，或在恢复出厂时清 `wb:draft:*` |
| 7 | 托盘图标路径错，永远走兜底方块 | `startup/tray.js:36` 取 `startup/assets/tray.png`，真实文件在 `src/main/assets/tray.png` | `join(__dirname, '..', 'assets', ...)` |
| 8 | `:key="index"` 16 处 | `Students.vue:173`、`ImportDialog.vue:118` 等 | 换稳定 id，避免筛选重排时错位复用 |
| 9 | `Settings.vue` 2379 行 | data 栏 286-668 与脚本 1500-1870 一一对应 | 整块搬成 `settings/BackupCard|StorageCard|MigrationCard|PreUpdateCard` |
| 10 | `Scores.vue` 8 张同构表 | L106-356、436-452 | 抽 `RankTable.vue`，约去 200 行 |
| 11 | `sizeText` 三份 + CSV 表头未转义 | `policy.js:445` / `formatBytes.js:44` / `Docs.vue:127`；`dataSheets.js:689` 未走 `csvCell(732)` | 统一走 `formatBytes`；表头也过转义 |
| 12 | 模块级 `/g` 正则 + 手改 `lastIndex` | `utils/policy.js:240/252` | 用局部 `RegExp` 或 `matchAll` |
| 13 | `demo.js` 1598 行单函数，且被静态引入 | L427-1444；`Home.vue:145`、`CommandPalette.vue:88` | 按域拆分 + `await import()` 懒加载 |
| 14 | `registry` 两处静默 | `registry.js:80` `badge` 全项目零使用；L127 `?? 99` 让 group 写错静默沉底 | 校验 group 并在 `registerDomain` 里 warning |
| 15 | 反馈相关 Map 只增不删 | `feedbackIpc.js:24-25` `pendingCodes/cooldownAt` | 成功与过期时 `delete`（长跑内存泄漏） |
| 16 | 无 Electron 权限处理器 | `main/index.js` 未设 `session.setPermissionRequestHandler` | 显式拒绝摄像头/麦克风/通知/地理位置；CSP 可补 `frame-ancestors 'none'` |
| 17 | 更新链依赖第三方代理且无代码签名 | `electron-builder.yml:168` 走 `gh-proxy.com`；`win:` 无 signing 配置 | `latest.yml` 与安装包同源，代理即可替换两端 → 强烈建议自建静态源 + 代码签名（作者已在 L159-160 列为临时方案） |
| 18 | 交付依赖与 CI | xlsx 走 `cdn.sheetjs.com` tarball（有 integrity，版本已含 CVE 修复，但 CDN 单点）；CI 仅 ubuntu，`ELECTRON_SKIP_BINARY_DOWNLOAD` 管不到 node-llama-cpp 的 postinstall，actions 未钉 SHA，无 audit/dependabot | 自托管 xlsx tarball；CI 补 timeout/concurrency、钉 SHA |
| 19 | 版本组合激进 | Electron 44 / Vite 8 / ESLint 10 / Pinia 4 同版并行 | 属有意为之，但对外分发前必须补签名 |

---

## 五、明确不建议改（有意为之，已确认）

- **`feedbackRelay.js:22` 明文 SMTP 授权码随包分发**、`mailSender.js:34` `rejectUnauthorized:false` —— 文件头已写取舍。
  （但 **P0-1 的"可绕过验证码"要单独修**，两者不是一回事。）
- **Element Plus 全量 CSS**（`main.js:11-19`）是为层叠顺序；**293 图标全量注册**（L108-122）服务于字符串取组件名。
- **`Settings` 用 `v-show` 保表单**、**草稿入 localStorage**（`useFormDraft:9-20`）、
  **`TrendChart` 的 deep watch**、**覆盖率只算 `.js` 不算 `.vue`**、**单平台 CI 且不在 CI 打包**、
  **模型不随包**、**fuses 三条**、**签名延后**、**`autoUpdater` `autoInstallOnAppQuit=false`**（装前必须有备份）、
  **`alumni` 跳过 `normalizeStudent`**、**明文备份**、**`formatBytes` 与 ModelHub `formatSize` 刻意不合并**。

---

## 六、建议的落地顺序

1. **本周**：P0-1（发信闸门）、P0-2（恢复出厂报错）、P0-4/P0-5（迁移两处）、P0-6（自检假绿灯）——
   都是十行级改动，且直接对应"数据丢失 / 假成功"。
2. **下一步**：P0-3（照片：写失败可见 + 纳入备份）、P1-1/P1-3（两个正确性隐患）、
   P1-4/5/6/7（四处渲染热路径 —— 建议先加一个"500 名学生 + 5000 条成绩"的本地性能基准，改完对比）。
3. **再往后**：P1-15/16（体积）、P1-18（E2E + 组件测试 + 主进程可测化）、门控体系（P1-2）二选一收口。
4. **发布前**：代码签名与自建更新源（P2-17）。

---

## 附：一个环境问题（与代码无关，但会影响你的会话）

本次评审一开始无法执行任何命令：在工作区 `D:\edu-workbench` 上，
DSH 的文件沙箱在初始化时执行 `grantWrite` 失败 —— `SetNamedSecurityInfoW failed (Win32 5)`（拒绝访问），
即当前账号对该目录缺少可修改其文件权限的权限。你已把本会话切到 full access，问题暂时绕过；
若切回 workspace-write 仍会复现。仓库里正好有对应的诊断技能（`diagnose-windows-sandbox-acl`），
需要的话我可以用它定位并修复那条权限。
