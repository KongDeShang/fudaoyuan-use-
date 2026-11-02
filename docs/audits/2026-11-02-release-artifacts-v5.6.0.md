# 2026-11-02 · v5.6.0 发布候选产物

- 源码候选提交：`a6970afa`（tag `v5.6.0`）
- 版本：`5.6.0`
- Electron：`44.10.0`
- 状态：**已正式发布（2026-11-02）**——两个 GitHub Release 均为公开、非草稿，并成为各自发布仓 Latest
- 产品范围：辅导员工作平台、班干部工作平台、统一安装包
- 说明：v5.5.0 为内部候选、未公开发布；本版本号在 5.5.0 内容之上补齐两轮审查修复，正式对外以 5.6.0 发布。

## 三套产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-5.6.0-setup.exe` | 233,196,542 | `2652C4A45BD41B915FC6D1BE8698D3D652E51883ADD41E0777DDC0F94C014059` |
| 统一安装包 | `release-unified/edu-workbench-5.6.0-setup.exe` | 233,195,593 | `D72ABC2AD9576876F3ADF1BC27A21CFE072F95101C34DDC451737944A7CF2D38` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-5.6.0-setup.exe` | 233,187,445 | `90E751DB31D7486AF78D0279B2666757A094556EE5D28DFAC3E91242D743E86F` |

## 门禁结果（2026-11-02 本机实测）

- 全量单测：**6475 通过 / 13 跳过**（`npm run verify` 全链绿：lint + tsc + strict 棘轮 422/422 + 静态守卫 + 构建 + bundle 护栏）；
- E2E：**48/48**（30 个 spec，3.6 分钟，台账见 docs/operations/e2e-flaky-list.md）；
- 视觉回归：**144/144**（基线已随 5.6.0 刷新）；
- AI 单轮评测与辅导员门禁：达标（ai:eval / check:ai-counselor 均过）；
- UX 与存储基准：通过（bench:ux / bench:data，含本轮 P-5 亚毫秒新判据）；
- 生产依赖审计：`npm audit --omit=dev` 0 vulnerabilities；
- 授权密钥配对：通过（check-license-keys）；
- 三套包内容与 `check-release-assets.mjs`：版本、文件名、size、sha512、SHA256SUMS、固定名副本、latest-unified.yml 逐项一致；
- 发布说明已生成：RELEASE_NOTES.md / RELEASE_NOTES_CADRE.md（v5.6.0，含「班内同步验收状态：预览」）。

## 签名

- 三套安装包均为自签名，签名主体 `CN=Edu-Workbench Test`；
- 证书未进入系统受信任根，干净 Windows 机器仍可能显示 SmartScreen「未知发布者」；
- 落地页与 README 已提供「更多信息 → 仍要运行」与 SHA256 核对引导（用户选择暂不采购正式证书）。

## 发布地址`r`n`r`n- 辅导员 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v5.6.0`r`n- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v5.6.0-cadre`r`n- 落地页统一包直链：https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/edu-workbench-unified-setup.exe（已实测 HTTP 200）`r`n`r`n## 发布后仍需补证

- GitHub 两个 Release 尚未创建或上传（等待用户确认后执行：fudaoyuan-releases 的 `v5.6.0` 与 fudaoyuan-cadre-releases 的 `v5.6.0-cadre`）；
- 干净 Windows 机器安装统一包并分别选择两个角色的实机记录；
- 从 5.4.0 旧版本触发辅导员、统一包和班干部三条更新路径的实机记录；
- 班内同步 25 场景真机签字，当前发布说明仍标注「预览」；
- 落地页 fudaoyuan-landing 仓库的 index.html 部署（本仓库 landing/ 已更新到 5.6.0）。
