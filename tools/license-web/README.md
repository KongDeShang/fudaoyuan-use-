# 密钥签发工作台（license-web）

本地可视化的密钥签发/台账管理工具：勾选档位与到期时间，一键签发并自动入库。

```
npm run license:web            # 启动（默认端口 8350）
npm run license:web -- --port=8351   # 换端口
```

启动后访问 http://127.0.0.1:8350 。

## 它做什么

| 页面 | 能力 |
| --- | --- |
| 看板 | 密钥配对状态（只显示指纹）、台账链完整性、激活码统计、到期横幅 |
| 签发 | 档位勾选 + 快捷到期（+6 月/+12 月/自定义）+ 数量 + 客户/订单 → 一键签发并入库 → 复制码 / 下载 codes.txt / 复制发码话术；常用配置一键复用 |
| 台账 | 激活码列表（筛选/续期/作废）、客户与订单管理、操作日志、到期时间线、导出 CSV/JSON、台账快照 |

## 安全边界（为什么它能碰私钥）

- **只监听 127.0.0.1**（代码写死，不接受外网绑定参数），私钥不出本机；
- 所有 `/api/*` 请求必须带 `X-Requested-With: license-web` 头——拦截恶意网页向
  localhost 发起的 CSRF 请求（正常前端自动携带，零感知）；
- 页面任何位置不显示私钥内容，只有指纹；
- 写操作前置台账哈希链校验，链断拒写；
- 每批签发逐枚用随包公钥验签，验不过**整批不落库**。

## 与 CLI 的关系

**同一份台账、同一套签发内核**：web 与 `npm run license` 都 import
`license-console/lib/signCore.mjs` 与 `lib/ledger.mjs`，数据完全同源——
web 签的码 `npm run license list` 能看到，CLI 签的 web 台账页也能看到。
台账默认目录 `tools/license-console/ledger`，可用环境变量 `EDU_LEDGER_DIR` 覆盖。

## 使用纪律

1. 签发前确认密钥配对：看板「密钥配对 ✓ 可签发」；
2. 签发后**立即提交台账**：
   `git add tools/license-console/ledger && git commit -m "签发批次" && git push`
   （哈希链防"截断链尾"的唯一缓解，就是及时提交推送）；
3. 私钥保持加密备份（密码管理器 + 离线 U 盘）；换私钥必须重新构建安装包。

## 测试

```
npx vitest run tests/licenseWeb.test.js
```

签发相关用例在本地密钥配对时运行（干净 clone 无私钥则自动跳过）。
测试使用临时台账目录，不触碰真实台账。
