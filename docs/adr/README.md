# 架构决策记录（ADR）

ADR 记录“我们为什么这样做”，而不是“代码怎么写”。一个决策一篇，编号递增，状态可追溯。

## 什么时候写 ADR

- 跨模块的架构选择（存储、AI 管线、授权、更新链路、档位）；
- 会影响未来多个版本的取舍（例如“规则层先行”“不随包带模型”）；
- 曾经踩过坑、需要后来人不要重蹈的决定。

## 模板

见 [0000-template.md](0000-template.md)。

## 编号与状态

- 编号：0001、0002……不重复使用；废弃的 ADR 保留，状态改为“已废弃/被替代”。
- 状态：提议 / 已接受 / 已废弃 / 被 000X 替代。
- 关联：写清涉及的代码路径、测试、计划任务 ID。

## 索引

| 编号 | 标题 | 状态 | 备注 |
|---|---|---|---|
| 0000 | 模板 | — | 复制后改编号 |
| 0001 | [本地优先存储](0001-local-first-storage.md) | 已接受 | IndexedDB + localStorage 降级 |
| 0002 | [规则层先行，模型只做叙述](0002-rule-first-ai.md) | 已接受 | answer.js / writeConfirm.js |
| 0003 | [离线激活码与设备绑定](0003-offline-license.md) | 已接受 | license.js |
| 0004 | [档位与功能门控](0004-tiering-and-gating.md) | 已接受 | featureFlags.js |
| 0005 | 测试策略与静态守卫边界 | 待写（T1-A2） | tests/static 政策 |
| 0006 | 数据模型 v2：studentId 与按集合存储 | 待写（T3） | 迁移与回滚 |
| 0007 | 代码签名与更新链路 | 待写（另立 P0） | 不在本计划 |
| 0008 | 视觉基线策略 | 待写（T1-E3） | manifest / mask |
| 0009 | [班委端采用共享外壳与独立产品身份](0009-shared-shell-cadre-product.md) | 已接受 | 方案 B；功能一致，身份隔离 |
| 0010 | [单安装包 + 安装时选角色](0010-single-installer-role-selection.md) | 已接受 | NSIS 角色页 + 运行时身份 + 双更新源 |
| 0011 | [局域网增量同步协议](0011-lan-incremental-sync.md) | 已接受 | 传操作不传库 + 班长权威 |
| 0012 | [数据存储维持 IndexedDB（十万级基准）](0012-data-store-100k-benchmark.md) | 已接受 | 10 万条无拐点，不迁 SQLite |
| 0013 | [敏感集合本地静态加密](0013-static-encryption-at-rest.md) | 已接受 | 口令派生 DEK/KEK，持久化层收口 |
| 0014 | [加密数据换机与灾难恢复](0014-encrypted-data-migration-and-recovery.md) | 已接受 | vault 随完整备份，口令不随包 |
| 0015 | [班内同步拓扑、班长权威与正式水位](0015-cadre-sync-topology-and-authority.md) | 已接受 | 全量传输 + 班长正式水位；未确认不得显示最新 |
| 0016 | [检索路线冻结为 BM25](0016-retrieval-bm25-freeze.md) | 已接受 | 语义检索未启用；编号冲突已收口 |
| 0017 | [发布线主目录、营销工作区与未合并分支处置](0017-release-line-workspace-and-unmerged-branches.md) | 已接受 | 主目录=master；营销独立工作区；V 批门禁归档 |
