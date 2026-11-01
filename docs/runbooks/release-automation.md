# 发布自动化（O8）

## 触发

- push tag `v*`：构建统一包、辅导员更新包和班干部更新包，分别发布到 `KongDeShang/fudaoyuan-releases` 与 `KongDeShang/fudaoyuan-cadre-releases`；
- workflow_dispatch：默认 `dry_run=true`，只构建并上传 workflow artifact，不创建 Release；
- 发布失败不会删除旧 Release。

## 前置

1. 源码仓 secret `RELEASE_TOKEN`：对两个发布仓都有 `repo` 权限的 PAT；
2. 版本号已写入 `package.json` / `CHANGELOG.md` / `scripts/release-changes.js`；
3. tag 指向已提交的版本提交（工作区不要带未提交改动）；
4. 源码仓 secrets 配置自签名证书：`WINDOWS_CERTIFICATE_BASE64`（PFX 的 Base64）与 `WINDOWS_CERTIFICATE_PASSWORD`；缺失时工作流会中止，避免发布未签名安装包。

没有 `RELEASE_TOKEN` 时：

- build job 仍会产出三套发布物和两份发布说明；
- publish job 打印 warning 后跳过；
- 由维护者按 `RELEASE_GUIDE.md` 手动 `gh release create`。

本地生成可用于该 secret 的 Base64：

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("scripts\signing\test-code-sign.pfx"))
```

## 本地 dry-run

```bash
RELEASE_SKIP_TAG=1 npm run release
```

会构建并生成 `release/latest.yml`、`SHA256SUMS.txt`、`RELEASE_NOTES.md`，但**不打 tag**。
检查 5 个资产后再手动发布。

## 代码签名（P1-1）

**过渡阶段（当前）**：自签测试证书。

```bash
npm run make:test-cert          # 生成 scripts/signing/test-code-sign.pfx（gitignore，绝不入库）
npm run sign:win -- -Dir release\win-unpacked    # 给解包产物签名（.exe/.dll）
npm run sign:win -- -Dir release -Timestamp http://timestamp.digicert.com   # 给安装包签名并盖时间戳
```

- 口令默认 `ew-test-cert`，可用环境变量 `EW_TEST_CERT_PASSWORD` 覆盖；
- 自签证书在干净机器上仍会提示“未知发布者”，仅用于验证签名链路；
- `Get-AuthenticodeSignature` 能读到签名者 `CN=Edu-Workbench Test` 即链路正常。

**正式阶段**：换 OV/EV 证书后：

- 把正式 PFX 放在仓库外保险箱，通过环境变量注入路径与口令；
- 在发布流程里用 `signtool` 或 `Set-AuthenticodeSignature -TimestampServer` 签名并盖时间戳；
- 干净 Windows 机器验证 SmartScreen 不拦截后才可发布。

## 单安装包（ADR-010）

统一入口构建：

```bash
npm run electron:build:unified   # 双端渲染产物 + 一个 NSIS 安装包
```

- 安装向导「选择角色」页把角色写进安装目录 `edition.json`；主进程据此决定产品身份、userData 目录、渲染入口（`dist/` 或 `dist-cadre/`）与更新源；
- 统一包发布到辅导员 release 仓，并额外上传 `latest-unified.yml`（5.3.1 起统一包装的机器走统一包更新：`latest-unified.yml` → `edu-workbench-unified-setup.exe`，安装器保留已选角色）；独立包装的机器两端各走各的 `latest.yml`（辅导员 → `fudaoyuan-releases`，班干部 → `fudaoyuan-cadre-releases`），不锁同一版本号；
- 旧双包构建路径（`electron:build:win` / `electron:build:cadre`）保留，存量安装照常更新。

## 回滚

- 不删除任何旧 Release；
- 如果自动发布资产不全，先补传缺失资产，再排查 workflow；
- 不对已发布 tag 重新打 tag，除非确认只是文档提交（参考 M3 发布记录）。
