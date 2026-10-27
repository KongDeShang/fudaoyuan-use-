# 授权控制台（阶段 1：签发内核 + 台账 + CLI）

给辅导员工作平台签发 / 续期 / 作废离线激活码，并把每一笔记进一份**可审计**的台账。

设计文档：[后台管理设计.md](../../后台管理设计/后台管理设计.md)（含密钥体系、台账字段、后续阶段的接口设计）。

---

## 为什么是"本地命令行"而不是公网后台

授权是**离线验签**：公钥打在安装包里，私钥只在卖方手上。它有一个硬性质 ——

> **私钥一旦泄漏，没有任何补救手段**：不能远程吊销、不能失效已发出的码，
> 只能换密钥让**所有已发出的码一起作废**。

所以把私钥放进一个公网服务，等于把印钞机放到网上而没有任何止损手段。控制台因此跑在本地，
GitHub 只承担"托管"（台账进一个私有仓、安装包进一个公开仓）。

---

## 三条铁律

1. **密钥不配对时拒绝签发。** 那样签出来的码在用户那里一律验签失败，而我们要等用户输了码才知道。
   CLI 在 `issue` / `renew` / `selfcheck` 前都会先验配对，不通过直接退出。
2. **只有一个用户**（你自己）。所以没有权限体系，但每条记录都带 `actor` 与哈希链 ——
   台账要能回答"这条是谁、什么时候加的"。
3. **离线验签没有远程吊销。** `revoke` 只是台账标记；真正让码失效的是 `exp`。
   `revoke` 的输出里会把这句话原样打出来，免得你以为"点一下就能远程吊销"。

---

## 快速开始

```bash
# 1) 看密钥现状（指纹 + 是否配对）
npm run license keys

# 2) 发包之前先自检：签几枚、用**随包公钥**逐枚验签
npm run license selfcheck --count 5

# 3) 登记客户与订单（可选，但记了才能对账）
npm run license customer add --name "石家庄铁道大学 土木学院" --contact "张老师"
npm run license order add --customer C-001 --tier standard --seats 30 --amount 3000

# 4) 签发
npm run license issue --tier standard --exp 2027-02-14 --count 30 \
  --customer C-001 --order O-001 --out codes.txt

# 5) 日常：看谁快到期了 / 续期 / 作废 / 校验台账
npm run license list --expiring 60
npm run license renew --lic EW-9F3A2C --exp 2028-02-14
npm run license revoke --lic EW-9F3A2C --reason 退款
npm run license chain
```

`--json` 给脚本用；`--ledger <目录>` 换台账位置。

`issue` 会在**签发的那一刻**用随包公钥把每一枚码验一遍：任一枚验不过就报错，
并且明确告诉你"这批码不要发出去"。所以**发出去的码一定是能激活的**。

---

## 台账放哪：**独立私有仓**

默认位置 `tools/license-console/ledger/`。它在 `.gitignore` 里 —— **不要**提交进源码仓：

> 台账里有**客户名、订单与金额**。那是别人的生意信息，和源码的可见性无关。

它确实需要版本控制（审计靠 Git 历史），所以正确做法是让它成为**自己的私有仓**：

```bash
cd tools/license-console/ledger
git init
git remote add origin <你的私有台账仓>
git add -A && git commit -m "台账初始化" && git push -u origin master
# 之后每签一笔，提交并推送一次 —— 审计轨迹就是这些提交
```

### 哈希链（为什么"相信 Git"还不够）

每条记录都带前一条的 `hash`（sha256）。改写任何一条，它后面的链条全部对不上，
`npm run license chain` 会指到**第几条**坏了。Git 只挡得住手滑，哈希链挡得住
"有人拿到台账仓写权限后改历史"。

**它挡不住的是"截断链尾"**（删掉最后几条）。缓解：签完立即提交推送，
并定期把链尾哈希记进另一处。

---

## 密钥

| 文件 | 在不在 git 里 | 说明 |
|---|---|---|
| `src/main/license-public.pem` | ✅ 要提交 | 随包内置，主进程用它验签 |
| `scripts/license-keys/private.pem` | ❌ 绝不能 | 签发密钥。`.gitignore` 已覆盖，CI 另有一条扫描 |

生成一对新的：`node scripts/license-gen.mjs genkeys`（拒绝覆盖，需先手动删旧的）。

**轮换密钥时必须重新构建安装包** —— 旧包里的公钥换不掉。两道闸门盯着这件事：

- `node scripts/check-license-keys.js`（`npm run check:license-keys`）：
  验**工作区里这一对**，release 门禁里跑，密钥不配对时**在构建前**就失败。
- `scripts/verify-package.mjs` 里的同名检查：验**包里那份公钥**与本地私钥，
  它才盖得住"先构建、后轮换"这半件事。

---

## 命令一览

| 命令 | 作用 |
|---|---|
| `keys` | 密钥指纹与配对结论 |
| `selfcheck [--count N] [--tier X]` | 签一批、用随包公钥逐枚验签（**发包前跑**） |
| `issue --tier --exp [--seat] [--count] [--customer] [--order] [--note] [--out]` | 签发（写台账 + 落一枚枚码） |
| `list [--all] [--tier] [--customer] [--expiring N]` | 看板（默认只列未作废的） |
| `renew --lic --exp` | 续期（重新签一枚新码，旧码到点自然失效） |
| `revoke --lic [--reason]` | 台账标记作废（**不是**远程吊销） |
| `verify "<码>"` | 用随包公钥验一枚码 |
| `chain` | 校验台账哈希链 |
| `customer add` / `order add` | 客户与订单登记 |

档位：`basic / standard` 两档（与 `license.js`、`featureFlags.js` 同源）。
**基础版永久免费** —— 客户端不激活就是基础版，只有标准版需要激活码；网页签发端已只签标准版，
CLI 仍保留 `--tier basic` 供降级/自测。
产品：`counselor`（辅导员工作台）/ `cadre`（班干部工作台）—— 用 `--product` 指定，默认 `counselor`。
单批上限 200 枚 —— 防的是手误签出一大批。

> ⚠️ 2026-10-26 起激活码载荷带 `product`，**没有 product 的旧码在客户端一律作废**
>（`license.js`：`激活码缺少产品标识`）。此前签出、且仍在有效期内的码需要按产品补发。
> 续期（`renew`）会继承原码的产品与档位；老台账里没有 product 的记录按辅导员端处理。

---

## 还没做（后续阶段）

| 阶段 | 内容 |
|---|---|
| 2 | 本地 Web 界面（Vue 3 + Element Plus），把 CLI 包一层 |
| 3 | **`kid` 多密钥**：预置 3 把公钥随包，私钥泄漏时切到备用那把，**已发出的码不受影响**。需同时改 `license-gen.mjs` 的载荷与 `license.js` 的选键逻辑 |
| 4 | 设备绑定 / 在线激活登记（真正"可控分发"与可吊销） |
| 5 | 发布面板（生成 / 上传 `latest.yml`、灰度 `stagingPercentage`、静态 `policy.json`） |

阶段 1 只做"签发 + 台账 + 对账"，是因为**它支撑得起"收款—发码—续费"这条闭环**，
且不牺牲任何密钥安全；后面几阶段都需要一台服务端或客户端配合，值得单独决策。

---

## 与发布流程的关系

控制台**不参与**发包。发包走另一条链：

```bash
npm run release        # 门禁（含密钥配对）→ 构建 → 产物校验 → latest.yml
gh release create ...  # 上传安装包 + latest.yml + .blockmap
```

两件事的共同前置只有一个：**密钥配对**（上面那两道闸门）。
