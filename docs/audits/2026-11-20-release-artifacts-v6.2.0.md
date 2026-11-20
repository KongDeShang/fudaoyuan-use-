# 发布工件审计：v6.2.0（2026-11-20）

> 版本：6.2.0 · 标签：`v6.2.0`（指向 `b9196168`，元数据回填 `fcd1b283` 在标签之后）
> 产物校验：`npm run release` 全链通过（check-release-assets 逐项 ✓，含 size/sha512/固定名副本/latest.yml）

## 产物与哈希（SHA-256）

| 产物 | 大小 | SHA-256 |
|---|---|---|
| edu-workbench-6.2.0-setup.exe（辅导员更新包） | 243,715,572 | `b97b55cf95125fe35542bacd3fe341c08747f92a56a8a671da9a86f409a4d5dc` |
| edu-workbench-unified-setup.exe（统一包，装时选角色） | 243,714,638 | `275b6014562164c3b515a97dc8477745cc0297c540405dba68ad4fa84300cd5c` |
| class-cadre-workbench-6.2.0-setup.exe（班委更新包） | 243,707,105 | `eb5cfc9fe1c50d2269d43bfec47f4baa9abeb106ea9a05a908965b42fe06d576` |

## Release 与资产

- 辅导员端：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v6.2.0（7 项资产，Latest ✓）
- 班委端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v6.2.0-cadre（5 项资产，Latest ✓）
- 落地页：fudaoyuan-landing 已更新并推送（`5645636..2201544`，标题/描述/页脚 v6.2.0）

## 门禁证据

- 单测：568 文件 / 6688 通过 / 19 跳过；strict 棘轮 429/429；lint / typecheck / static-policy / check:docs（38 域）全绿
- E2E 全量 49/49（真实 Electron 45.4.1 · Chromium 156）；smoke 与 smoke:cadre 双端冒烟通过
- 视觉：144 张基线一致（随版号刷新已提交）
- 覆盖率棘轮：lines 86.87 / stmts 84.03 / funcs 84.66 / branches 74.6（vitest 5 新口径，见 2026-11-20 工具链审计）
- `precheck:upgrade` 4/4、`precheck:sync` 129 用例（110+19）、`ai:eval` 路由零不一致、`check:ai-counselor` 达标
- 依赖审计：生产 0；dev-only 10 moderate（minimatch/js-beautify 链，例外清单见工具链审计）

## 直链核验

- 统一包、班委固定名直链：HTTP 200 ✓
- 辅导员固定名直链：首探已返回安装包字节（MZ 头），随后 HEAD/字节段重试遇本机网络超时（github CDN 瞬断）；待网络恢复后复核

## 遗留（真机部分，进入发布后补证检查单）

- 干净机安装/覆盖升级/两端检查更新：待验收人按 `docs/operations/release-post-verification-checklist.md` 勾选
- 双机同步真机演练：仍为「预览」（自动化预检已过，真机步骤按 cadre-collab-two-machine-checklist.md 执行）
