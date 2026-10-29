# 商业化最小闭环 · 一致性检查报告（2026-10-30）

> 范围：试用 → 到期回落 → 购买/发码 → 激活 → 档位生效 全链路的文案、状态与记录一致性。
> 结论：**链路已闭环，无文案矛盾**；本轮补了「激活结果入操作日志」一处缺口。

## 1. 逐环节检查结果

| 环节 | 现状 | 判定 |
|---|---|---|
| 试用发放 | 首启自动发 30 天标准版全功能试用（tierStore 首启分支；设备指纹防换机继承；maxSeenTime 防回拨） | ✅ |
| 到期回落 | 到期回落基础版、IndexedDB 零触碰、数据永久保留——TrialBadge 弹层与 tierStore 注释口径一致 | ✅ |
| 档位口径 | 已收敛两档「基础版 / 标准版」；pro/flagship/team 旧码经 `LEGACY_TIER_ALIAS` 归一化不失效；旧码无 product 字段一律作废（main/license.js） | ✅（此前 4 档/5 档矛盾已由并行工作关闭） |
| 档位对比页 | tierDoc 由 FEATURE_FLAGS + tierService 现算生成，无手抄表；tests/tierDoc.test.js 钉住每格 | ✅ |
| 激活 | `license:activate` 离线 RSA 验签 → 落盘 → 结果回渲染层 | ✅ |
| 吊销 | 内置 revoked.json + userData/revoked.json 两层吊销名单，lic 归一比对，失效有明确原因提示 | ✅ |
| 用户可见文案 | 全仓搜索「专业版/旗舰版」用户可见文案：0 处；仅注释与文档残留 | ✅ |
| 激活记录 | **此前缺失**：激活成功没有任何本地留痕 | ⚠ → 本轮补：激活结果写入操作日志（模块「授权」，只记档位与授权编号 lic，不记激活码原文），可在日志页查询 |

## 2. 本轮修改

- `src/renderer/src/features/tierStore.js`：`activate()` 成功后 `store.addLog({ module:'授权', action:'激活', target:'<档位> · <lic>' })`；日志失败不影响激活结果。

## 3. 遗留（不在本应用内的发码端）

- 发码/收款发生在 CLI/网页侧（应用外），「每张码发放记录」的台账由发码工具维护——若发码工具也要留台账，把 lic + 发放日期 + 对象写进同一张表即可与本端操作日志对账（lic 编号是两边共有的对账键）。

## 4. 复核命令

```text
# 用户可见档位文案矛盾（应为 0）
grep -rn "专业版\|旗舰版" src/renderer/src --include="*.vue" --include="*.js" | grep -v "^\s*\*\|//"
# 档位唯一真相（两档 + 旧码别名）
node -e "const l=require('./src/main/license.js'); console.log(Object.keys(l))"
```
