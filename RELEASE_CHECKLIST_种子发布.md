# 种子发布清单：密钥管理与分发（可执行版）

> 配套：`tools/license-console/README.md`、`后台管理设计/后台管理设计.md`、`scripts/release.js`
> 状态：种子发布（3-5 位真实辅导员）专用

---

## 一、你手上已有的能力（不用重造）

| 能力 | 入口 | 说明 |
| --- | --- | --- |
| 密钥对生成 | `node scripts/license-gen.mjs genkeys` | 私钥 → scripts/license-keys/（gitignore）；公钥 → src/main/license-public.pem |
| 签发/续期/作废/台账 | `npm run license …` | customer / order / issue / renew / revoke / list / chain，全带哈希链可审计 |
| 配对自检 | `npm run license selfcheck --count 5` | 签出的码用**随包公钥**逐枚验签，验不过就不发 |
| 门禁与产物校验 | `npm run release` / `npm run verify:package -- release` | eslint+typecheck+全量单测+密钥配对 → 构建 → 包里公钥配对校验 |
| 更新链路 | electron-updater | latest.yml + .blockmap + 固定名副本，旧 Release 不能删 |

**关键事实**：离线验签**没有远程吊销**——`revoke` 只是台账标记，真正让码失效靠 `exp`（到期）。
私钥一旦泄漏只能换钥、所有已发码作废。所以全部纪律围绕"私钥不出本机"。

---

## 二、密钥保管纪律（发布前一次性做对）

1. [ ] 私钥加密备份两份：密码管理器（1Password/Keepass）一份 + 离线 U 盘一份
2. [ ] 确认私钥不在任何 Git 仓库历史里（`git log --all -- scripts/license-keys` 核对）
3. [ ] 确认 `.gitignore` 含 `scripts/license-keys/private.pem`
4. [ ] 公钥（license-public.pem）随包发布是**预期行为**，不算泄漏
5. [ ] 换钥纪律写进自己备忘：换私钥 → 必须重新构建安装包（否则新签的码在用户机器验签失败），release 门禁的配对检查会拦

---

## 三、种子期发码流程（一次种子用户的操作序列）

```bash
# 1) 发布前自检：密钥配对 + 用随包公钥验签
npm run license keys
npm run license selfcheck --count 3

# 2) 登记客户与订单（先记才能对账）
npm run license customer add --name "石家庄铁道大学 机械学院 苏老师" --contact "微信:xxx"
npm run license order add --customer C-001 --tier standard --seats 1 --amount 0   # 种子期可 0 元

# 3) 签发（发出去的码在签发瞬间已用随包公钥验过签）
npm run license issue --tier standard --exp 2027-01-31 --count 1 --customer C-001 --order O-001 --out codes.txt

# 4) 把 codes.txt 里的码发给用户，附使用说明
# 5) 日常：看谁快到期 / 续期 / 作废
npm run license list --expiring 60
npm run license renew --lic EW-XXXX --exp 2027-07-31
npm run license revoke --lic EW-XXXX --reason 退款
npm run license chain          # 台账完整性校验
```

**档位与到期建议（种子期定调）**：
- 档位：basic（免费无 AI）/ standard / pro / flagship，模型分 Qwen3-4B（增强）、Qwen3-8B（强力）
- 建议卖**学期订阅**：`--exp` 设学期末（如 2027-01-31），续费 `renew` 即可
- 种子期：0 元发码，换真实反馈；台账照记（customer/order/issue 全走），后面收费直接续

**发码给用户时附的说明（模板）**：
```
下载：https://gh-proxy.com/https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/edu-workbench-setup.exe
激活：安装后在「设置 → 授权」输入激活码（1 码 1 台电脑，请勿传播）
模型：Qwen3-4B（增强档，内存≥8GB）/ Qwen3-8B（强力档，内存≥16GB）需手动放入模型目录
安装提示：若出现"未知发布者"警告，选"仍要运行"（尚未购买代码签名证书）
```

---

## 四、发码台账（license-console 已内置，字段即台账模板）

> 每一条记录自动带 `actor` + 哈希链（chain 可校验），无需另建表。
> 如需导出对账：`npm run license list --json` 或 `chain --json` 转存。

| 台账实体 | 命令 | 关键字段 |
| --- | --- | --- |
| 客户 | `customer add` | 名称、联系方式 |
| 订单 | `order add --tier --seats --amount` | 客户、档位、席位、金额 |
| 激活码 | `issue --tier --exp --count` | 码值、档位、到期、客户、订单 |
| 状态 | `renew` / `revoke --reason` | 续期时间 / 作废原因（仅台账标记） |

**对账节奏**：每周一次 `list --expiring 30`（快到期提醒）+ `chain`（台账完整性）。

---

## 五、种子发布检查表（发布前逐项打勾）

### A. 代码与质量门禁
- [ ] `git status` 干净——import 相关在途改动（ImportDialog/importAliases/studentCustomFields 等）已提交
- [ ] `npm run verify` 全绿（lint / typecheck / strict / test / build / bundle）
- [ ] `npm run smoke` 通过（release/win-unpacked 冒烟）
- [ ] `package.json` 版本号已更新；`scripts/release-changes.js` 有本版变更说明

### B. 密钥与授权
- [ ] `npm run license keys` → 指纹 + 配对 OK
- [ ] `npm run license selfcheck --count 3` → 逐枚验签通过
- [ ] 私钥双备份到位（密码管理器 + 离线 U 盘）
- [ ] 无码用户行为符合预期（basic 免费无 AI；或明确试用策略）

### C. 构建与产物
- [ ] `npm run electron:build:win` 成功
- [ ] `npm run verify:package -- release` 通过（包里公钥配对、asar 最新、可自动更新）
- [ ] release/ 产物齐全：setup.exe + .blockmap + latest.yml + SHA256SUMS.txt

### D. 发布与更新
- [ ] `npm run release` 通过（门禁 + 产物校验 + RELEASE_NOTES + 打 tag）
- [ ] `gh release create vX.Y.Z --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md` 上传版本化安装包 + latest.yml + .blockmap + 固定名安装包 + SHA256SUMS.txt（照 release.js 输出的命令）
- [ ] 旧版本 Release 未删除（blockmap 差分依赖）
- [ ] 线上验证：固定名下载链接 200；landing 下载按钮通

### E. 种子用户与分发
- [ ] 3-5 位辅导员名单确认（含苏康老师）；环境确认（Windows，内存匹配模型档）
- [ ] 每人发：下载链接 + 激活码 + 使用说明（见第三节模板）
- [ ] 支持渠道 + 每周反馈收集方式确定
- [ ] 台账：customer / order / issue 全部落库

### F. 风险确认
- [ ] SmartScreen 话术备好（"未知发布者 → 仍要运行"）
- [ ] 已知限制向用户明示：1 码 1 机、无远程吊销、模型需手动放置

---

## 六、种子期节奏（4 周）

| 阶段 | 动作 | 输出 |
| --- | --- | --- |
| 第 0 周 | 收口在途工作 → verify → release → 发种子码 | 3-5 位用户激活可用 |
| 第 1-2 周 | 辅导员装真实数据、日常使用；你每周收集问题 | 问题清单（按严重度排序） |
| 第 3-4 周 | 修关键问题（导入导出 / AI 体验 / 数据模型）；观察留存 | 种子反馈报告 |
| 决策点 | "愿意继续用 + 愿意付费" → 小规模收费；否则继续修 | go / no-go |

**给种子用户收集的反馈问题（每周一次，5 个问题）**：
1. 安装和激活顺利吗？卡在哪一步？
2. 学生数据导入顺利吗？教务导出的表能直接认吗？
3. AI 问的问题里，答得好的和答错的各举一个例子
4. 你日常最常用的 3 个功能是什么？最想要但还没有的功能是什么？
5. 如果收费（学期订阅），你愿意付吗？多少以内能接受？

---

## 七、边界与提醒（写给自己）

- 离线激活码**防不了多机共用**：明示"1 码 1 台电脑"，发现批量传播用台账定位客户
- `revoke` 不能远程作废码：退款/换机只能台账标记 + 到期自然失效；必要时换钥（代价=全部码作废）
- 大规模公开前再补：代码签名证书（消 SmartScreen）、支付自动发码、订阅续费提醒（现在 license list --expiring 已能提醒）
- **发布后第一个验证**：新装机器走一遍 下载 → 安装 → 激活 → 导数据 → AI 问答 → 更新，全链路手测
