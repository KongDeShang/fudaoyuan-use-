# EXECUTION_PLAN_v2.9 · 密钥签发工作台（license-web）

> 版本：v2.9.0 ｜ 状态：待确认
> 关联：`tools/license-console/`（CLI + 台账 + 签发核心，**复用不重造**）、`scripts/license-gen.mjs`

---

## 一、背景与目标

现状：授权签发只能走命令行（`npm run license …`）。用户需要一个**可视化签发平台**：

1. 密钥保管（看板：指纹 / 配对 / 台账完整性）
2. **勾选时间段 + 档位 → 自动生成密钥 → 自动入库**（核心需求）
3. 台账可视化管理（列表 / 续期 / 作废 / 客户订单 / 导出）

**硬约束**：
- 私钥在本机，**平台只能本地运行**（监听 127.0.0.1），绝不上公网；
- 签发逻辑只此一份：复用 `signCore.mjs`（issueOne/validateIssue/verifyCode）与
  `ledger.mjs`（追加式 JSONL + 哈希链）——**web 与 CLI 读写同一份台账**，数据同源。

---

## 二、形态与技术选型

| 项 | 决策 | 理由 |
| --- | --- | --- |
| 位置 | `tools/license-web/` | 与 license-console 平级，独立小工具 |
| 后端 | Node 内置 `http` + 手写路由 | **零新增依赖**，符合项目风格 |
| 前端 | 单 `index.html`（内联 CSS/JS） | 无构建步骤，双击即用 |
| 启动 | `npm run license:web`（新增 script） | 一条命令 |
| 端口 | 8350（硬编码，启动时可 `--port` 覆盖） | 避开常见端口 |
| 绑定 | **127.0.0.1 写死**，不绑 0.0.0.0 | 私钥安全第一约束 |
| 数据 | `defaultLedgerDir()`（EDU_LEDGER_DIR 可覆盖） | 与 CLI 完全同一份台账 |

**架构分层（可测性）**：
- `api.mjs`：纯函数处理器（请求对象 → 结果），**不依赖 http**，可被 vitest 直接测；
- `server.mjs`：http 路由 + 静态资源服务 + 错误兜底，薄壳；
- `index.html`：单页 SPA（看板 / 签发 / 台账三个 tab）。

---

## 三、功能定义

### 3.1 顶部状态条（三页常驻）
- 密钥状态：公钥指纹（前 12 位）、私钥配对 ✓/✗、台账目录路径
- 台账链状态：`licenses` 链完整？断裂位置？（断裂时**所有写操作禁用**并红条提示）
- 快到期（30 天内）码数量（点击跳台账页）
- **到期横幅**：近 3 天内有码到期时顶部黄条提示（"3 个码将在 3 天内到期，建议续期"），点击跳台账页时间线

### 3.2 看板页
| 卡片 | 内容 |
| --- | --- |
| 密钥卡 | 私钥指纹 / 公钥指纹 / 是否配对 / 备份提醒（"私钥已加密备份？"自检开关，本地 localStorage 记忆） |
| 统计卡 ×4 | 有效码 / 快到期(≤30天) / 已过期 / 已作废（折叠 licenses 后按 daysLeft 归组） |
| 业务卡 | 客户数 / 订单数 / 最近一次签发时间 |
| 快捷入口 | 「去签发」「去台账」 |

### 3.3 签发页（核心）
**表单区**：
1. **档位勾选卡** ×4：basic / standard / pro / flagship
   - 每卡显示：档位名 + 一句话说明（basic=基础功能无 AI；standard/pro/flagship=逐档能力），选中高亮
   - 单选（一次签一种档位；多档位分两次签）
2. **到期时间**：
   - 快捷按钮：`+6 个月`（下学期）、`+12 个月`（一年）、`自定义日期`
   - 选择后显示推算出的具体日期（`YYYY-MM-DD`），可手动改（日期输入）
3. **数量**：1–200（数字输入，默认 1）
4. **客户 / 订单**：下拉选择（从台账读），可内联新建客户（名称/联系方式）；订单可留空（种子期直签）
   - **档位匹配校验**：选了订单时，校验订单 tier 与勾选档位一致，不一致红字提示（防签错档）
5. **常用配置**（保存/复用，localStorage 本地存储，不上传）：
   - 「保存当前为常用配置」：档位+到期+数量+客户 存为一键模板（命名如"标准-下学期"）
   - 常用配置卡片区：一键应用（种子期每学期同一批参数，免重复填写）
6. **预览**：实时显示"即将签发：档位 × 数量，到期 2027-01-31"，前 3 枚码预览（完整显示便于抽查）

**签发动作**（点「签发并入库」→ 确认弹窗展示汇总 → 执行）：
- 服务端流程：`validateIssue`（tier/exp/seat/count 校验）→ 逐枚 `issueOne` → **逐枚用随包公钥 `verifyCode` 验签**（验不过整批拒绝）→ `appendLedger(licenses, issue事件×N)`（一个 `batchId`）→ 返回结果

**结果视图**：全部码列表（码值可点复制）+「复制全部」「下载 codes.txt」（格式与 CLI 输出一致）+ 已入库提示（batch 号）+ **「复制发码话术」**：
一键复制预置模板（下载链接 + 激活说明 + 全部码 + 档位/到期信息，占位符按本次签发填充），直接粘贴发给客户微信/QQ。

### 3.4 台账页
**到期时间线**（页首）：未来 90 天按到期月份分组的计数条（如"2027-01：5 个 / 2027-02：3 个"），点分组跳到筛选结果——续费管理一目了然。

**激活码表格**（折叠 licenses 状态）：
- 列：码 / 档位 / 到期 / 剩余天数（色标：>30 绿、≤30 橙、过期红）/ 客户 / 订单 / 状态（有效/已作废）
- 筛选：档位下拉 / 状态（有效·快到期·过期·作废）/ 客户 / 搜索码值前缀
- 行操作：**续期**（弹窗：新到期日期，复用快捷按钮）→ `renew` 事件；**作废**（弹窗：显示该码客户/到期/剩余天数 + **必填原因** + **二次确认**——作废不可逆，防误触）→ `revoke` 事件，红字提示"仅台账标记，无法远程吊销"

**客户管理**（tab）：列表 + 新增（名称/联系方式/渠道/备注）
**订单管理**（tab）：列表 + 新增（客户/档位/席位/金额）
**操作日志**（tab）：四类台账事件流合并、按时间倒序展示（t / 码 / 档位 / 客户 / actor / at）——哈希链之外的可读审计视图
**导出**（按钮）：当前筛选结果导出 CSV / 全量 JSON（含到期剩余天数列）/ **台账快照**（全部 jsonl 合并为一个 JSON 下载，用于异地备份）

---

## 四、API 设计（server.mjs 路由表）

> 全部 JSON；错误统一 `{ ok:false, error:{code,message} }`；
> 写操作前都做 `chainCheck`（台账损坏 → 拒绝写）。

| 方法 | 路径 | 请求体 | 成功响应 | 内部调用 |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | — | `{ ok, ledgerDir, port }` | defaultLedgerDir |
| GET | `/api/keys` | — | `{ ok, pubFingerprint, privFingerprint, paired }` | keyInfo() |
| GET | `/api/summary` | — | `{ ok, counts:{total,active,expiring30,expired,revoked}, customers, orders, chain:{ok,reason,brokenAt}, lastIssueAt }` | foldLicenses / chainCheck / daysLeft |
| GET | `/api/customers` | — | `{ ok, list:[{id,name,contact,channel,note,at}] }` | readLedger(customers) 折叠 |
| POST | `/api/customers` | `{name,contact?,channel?,note?}` | `{ ok, id }` | appendLedger customer 事件 |
| GET | `/api/orders` | — | `{ ok, list }` | readLedger(orders) |
| POST | `/api/orders` | `{customerId,tier,seats?,amount?,note?}` | `{ ok, id }` | appendLedger order 事件 |
| GET | `/api/licenses` | `?tier=&status=&customer=&q=` | `{ ok, list:[{lic,tier,exp,daysLeft,status,customerId,orderId,code?}] }` | foldLicenses + daysLeft |
| POST | `/api/issue` | `{tier,exp,seat=1,count,customerId?,orderId?}` | `{ ok, batch, codes:[{lic,code}], verified:true }` | validateIssue → issueOne×N → verifyCode×N → appendLedger |
| POST | `/api/renew` | `{lic,exp}` | `{ ok, code }` | foldLicenses 校验 → issueOne → appendLedger renew |
| POST | `/api/revoke` | `{lic,reason}` | `{ ok, revoked:true }` | foldLicenses 校验 → appendLedger revoke |
| GET | `/api/export` | `?format=csv\|json&tier=&status=` | 文本/JSON（Content-Disposition） | 折叠 + 序列化 |
| GET | `/api/activity` | — | `{ ok, list:[{t,at,actor,lic?,tier?,customerId?,reason?}] }`（四类事件合并按 at 倒序，前 200 条） | readLedger×4 + 排序 |
| GET | `/api/backup` | — | `{ ok, files:{licenses,customers,orders,keys}, chain:{ok,...} }` 单 JSON 下载 | readLedger×4 + chainCheck×4 |
| GET | `/` `/index.html` | — | index.html | 静态读文件 |

> **CSRF 防护（所有 /api/* 强制）**：浏览器跨域"简单请求"（如恶意网页 `<form>` 直接 POST）不带自定义头，
> 因此服务端要求每个 API 请求带 `X-Requested-With: license-web` 头，缺失 → 403 `FORBIDDEN`。
> 正常前端 fetch 总是带该头（同源、零额外成本），恶意网页无法绕过（自定义头触发 CORS 预检，被拒）。
> 静态 `/` 与 `/index.html` 不受此限。

**台账事件形状（与 CLI 完全一致，web 不发明新形状）**：
```
issue:   { t:'issue',   lic, tier, exp, seat, customerId?, orderId?, batch, code, kid, actor:'web', at }
renew:   { t:'renew',   lic, newExp, code, kid, actor:'web', at }
revoke:  { t:'revoke',  lic, reason, actor:'web', at }
customer:{ t:'customer',id, name, contact?, channel?, note?, actor:'web', at }
order:   { t:'order',   id, customerId, tier, seats?, amount?, note?, actor:'web', at }
```

**错误码约定**：`BAD_ARGS`（tier/exp/count 非法，message 给 human 原因）、`LEDGER_CORRUPT`（链断，拒写）、`NOT_FOUND`（lic 不存在）、`REVOKED`（已作废不能续期/再作废）、`INTERNAL`。

---

## 五、复用的现有函数（不重写）

| 模块 | 函数 | 用途 |
| --- | --- | --- |
| `license-console/lib/signCore.mjs` | `keyInfo()` | 密钥状态/指纹/配对 |
| | `validateIssue({tier,exp,seat,count})` | 签发参数校验（tier 白名单、count≤MAX_BATCH=200） |
| | `issueOne({tier,exp,seat,iss,nowIso})` | 签一枚码 |
| | `verifyCode(code,pubPem)` | 签发后验签（随包公钥） |
| | `normalizeCode / decodePayload` | 码解析（台账页展示 payload 用） |
| `license-console/lib/ledger.mjs` | `readLedger / appendLedger / chainCheck / foldLicenses / daysLeft / isExpired / defaultLedgerDir / FILES` | 全部台账操作 |

> 铁律：web 不复制任何签发/台账逻辑，只 import。新增逻辑仅：路由、筛选、导出序列化、学期快捷推算。

---

## 六、文件变更清单

| 文件 | 动作 | 内容 |
| --- | --- | --- |
| `tools/license-web/api.mjs` | 新增 | 纯函数处理器（每路由一个函数，可测） |
| `tools/license-web/server.mjs` | 新增 | http 服务器：路由分发 + 静态 index.html + 错误兜底 + 127.0.0.1 绑定 |
| `tools/license-web/index.html` | 新增 | 单页 SPA：状态条 + 看板/签发/台账 三 tab |
| `tools/license-web/README.md` | 新增 | 启动/安全说明 |
| `tests/licenseWeb.test.js` | 新增 | api.mjs 单测 |
| `package.json` | 修改 | scripts 加 `"license:web": "node tools/license-web/server.mjs"` |

> 不动：signCore.mjs / ledger.mjs / cli.mjs / license-gen.mjs / 后台管理设计文档。

---

## 七、实现步骤

**阶段 1：api.mjs（纯逻辑，先测）**
1. `summary()` / `listCustomers` / `addCustomer` / `listOrders` / `addOrder`（直接包 ledger）
2. `listLicenses({tier,status,customer,q})`：折叠 + 筛选 + daysLeft 色标字段
3. `issue({tier,exp,seat,count,customerId,orderId})`：
   - validateIssue → issueOne×N（同一 batchId）→ verifyCode 逐枚（任一失败 → 整批返回失败，**不写台账**）→ appendLedger
4. `renew({lic,exp})` / `revoke({lic,reason})`：折叠找状态 → 校验 → appendLedger
5. `export({format,filters})`：CSV（带 BOM，参照 exportSheets 的 csvEscape 防公式注入思路）/ JSON
6. 单测覆盖（见 §九）

**阶段 2：server.mjs**
7. 路由表实现（§四），请求体 JSON 解析、错误码映射、chainCheck 前置
8. 静态服务：GET / → index.html（带缓存头 no-store，避免改 UI 后浏览器吃旧缓存）
9. `127.0.0.1` 绑定 + `--port` 覆盖 + 启动横幅（打印访问地址与安全提示）
10. package.json 加 `license:web` 脚本

**阶段 3：index.html**
11. 布局：顶状态条 + 三 tab（看板/签发/台账）+ 客户订单管理
12. 签发页交互：档位卡、快捷到期（+6/+12 个月用服务端算？→ **前端算**：`new Date()+6 个月`，显示推算日期，服务端仍校验格式）、数量、客户下拉、预览、确认弹窗、结果视图（复制/下载 codes.txt）
13. 台账页：表格 + 筛选 + 续期弹窗 + 作废弹窗（必填原因）+ 导出
14. 看板：四统计卡 + 密钥卡 + 链状态（断裂时全局禁用写操作按钮）

**阶段 4：联调与收尾**
15. 浏览器全流程手测（§十 验收）
16. `npm run verify` 全绿 → 提交

---

## 八、安全清单（写进 README 并在 UI 提示）

1. [ ] server 只 `listen(port, '127.0.0.1')`，代码里写死，不接受外部地址参数
2. [ ] **所有 /api/* 请求校验 `X-Requested-With: license-web` 头**（缺头 403）——防恶意网页 CSRF 触发签发/作废
3. [ ] 任何响应不返回私钥内容（只有指纹）
4. [ ] 写操作前置 chainCheck，链断拒写
5. [ ] 每批签发逐枚验签，验不过整批不落库
6. [ ] 台账记录带 `actor:'web'`，与 CLI 的 actor 区分（可审计）
7. [ ] 作废弹窗必填原因 + 二次确认（不可逆操作防误触）
8. [ ] 启动横幅 + 页面提示：仅本机访问、私钥双备份提醒
9. [ ] 静态资源 `Cache-Control: no-store`（防浏览器吃旧 UI）

---

## 九、测试计划（vitest，tests/licenseWeb.test.js）

| 用例 | 断言 |
| --- | --- |
| issue 合法 | 台账出现 N 条 issue 事件；每枚码 verifyCode 通过；batchId 一致 |
| issue 非法档位 | 返回 BAD_ARGS，台账**零写入** |
| issue 数量超限(>200) | 拒绝 |
| issue 到期格式错 | 拒绝 |
| 签发后 CLI 可见 | 同一 LEDGER_DIR 下 readLedger 折叠出该批（同源验证） |
| CSRF 头校验 | 无 `X-Requested-With` 的 POST → 403 FORBIDDEN，台账零写入 |
| 订单档位不匹配 | 选了订单但档位不一致 → 拒绝签发（BAD_ARGS 或单独提示） |
| activity | 四类事件按时间倒序、条数正确 |
| backup | 快照含四类台账 + 链状态字段 |
| renew | 状态 exp 更新、code 更换、renewedAt 记录 |
| renew 已作废码 | 拒绝（REVOKED） |
| revoke | 状态标记 revokedAt/reason；revoke 后不可 renew |
| 台账损坏 | 向 jsonl 追加脏行 → 写操作全部拒绝（LEDGER_CORRUPT） |
| 导出 CSV | 表头+行数正确、带 BOM、公式前缀净化 |
| 筛选 | status=expired / tier / customer 过滤正确 |

> 测试用临时 LEDGER_DIR（`EDU_LEDGER_DIR` 或 api.mjs 注入 dir），**绝不碰真实台账**。

---

## 十、验收标准

1. `npm run license:web` → 浏览器打开 `http://127.0.0.1:8350`，三 tab 可用
2. 签发页勾选档位 + 快捷到期 + 数量 → 签发 → 码列表可复制/下载 codes.txt → 台账页立即可见 → `npm run license list` 也能看到同一批（**双通道同源**）
3. 续期/作废生效，快到期/过期在台账页有色标；导出 CSV 可被 Excel 打开不乱码
4. 页面只有指纹无私钥；断网/换机器不影响；curl 本机端口正常，`0.0.0.0` 未监听
5. `npm run verify` 全绿

---

## 十一、风险与对策

| 风险 | 对策 |
| --- | --- |
| 浏览器缓存旧 UI | 静态响应 `Cache-Control: no-store`；UI 每次改动后刷新即新 |
| 端口被占 | 启动失败提示 + `--port` 覆盖 |
| 台账被 web 写坏 | 写前 chainCheck；appendLedger 自带"损坏拒写"；测试覆盖 |
| 快捷到期口径争议（学期末） | 用 `+6 个月 / +12 个月` 通用推算，不绑学期命名，避免口径纠纷 |
| 误把工具放公网 | server 硬绑 127.0.0.1；README 与启动横幅双重提示 |
| 与 CLI 行为分叉 | 只 import 不重写；验收第 2 条双通道核对 |

---

## 十二、明确不做（本期）

- 登录鉴权 / 多用户 / 角色（本地单用户，与 CLI 一致）
- 公网部署 / 云端台账 / 在线校验
- 机器指纹绑定激活（远期）
- 自动收款 / 自动发码给客户（仍手动复制发送；"复制发码话术"已覆盖最痛的手动拼文本）
- 密钥轮换 UI（轮换走现有 genkeys + release 门禁）
- **revive（撤销作废）**：作废不可逆，用"必填原因 + 二次确认"防误触，不做复活事件（保持台账事件类型最小集）
