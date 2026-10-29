# A4 局域网同步专项测评

- 日期：2026-10-30
- 基线：v5.1.0 / 当前 master
- 状态：自动化完成，真实双机 E4 待外部
- 对应任务：A4-1～A4-7

## 1. 执行结果

执行 24 个同步相关测试文件：

```text
syncProtocol / syncStore / syncAuth / syncClient / syncServer /
syncRuntime / syncDiscovery / syncLanE2E / syncJournal / syncTrace /
syncManifest / syncAttachments / syncAttachments.integration /
syncBlobHttp.integration / syncBlobServer / syncAttachmentStore /
cadreSync / cadreSyncCycle / cadreSyncV2 / attachmentResume /
attachmentSyncPlan / blobTransferMode
```

结果：

- 24 files；
- 118 tests；
- 全部通过；
- 包含真实 HTTP + 回环地址的多设备集成；
- 包含 4 台/8 台设备附件中转。

## 2. A4-1 配对与班级绑定

通过：

- 班长产生一次性加入码；
- 班委 hello 后拿到 classId；
- 普通班委凭配对码加入；
- 外班设备被拒绝；
- 设备撤销后下一次请求被拒；
- 后加入的第三台设备可从班长日志补齐历史。

证据：

- `syncLanE2E.test.js`
- `syncAuth.test.js`
- `syncRuntime.test.js`

## 3. A4-2 同步水位与状态可见性

**不通过，已登记 I-001（P1）。**

当前实现：

```text
syncStatusSignal:
running
pending
conflicts
port
bound
```

`CadreSyncChip` 只展示：

- 运行/待同步/冲突；
- 本机端口。

缺少：

- 上次成功同步时间；
- 班长正式水位；
- 本机是否落后；
- 班长端是否有新数据；
- 其他成员正在同步、本机未参与；
- 班长离线；
- 最后一次已知正式水位时间。

这与 ADR-0015 和用户要求不一致，列为 P1，进入整改。

## 4. A4-3 增量、游标与断线续传

通过（E2/E3）：

- operationId 幂等；
- 独立 device sequence；
- 拉取游标推进；
- 重复拉取返回空；
- 应用失败不落日志、不推游标，重试成功；
- 第三台设备补齐历史。

真实断网/重连 E4 仍需双机执行。

## 5. A4-4 冲突与删除

通过（E2）：

- 同字段冲突进入冲突清单；
- 不同字段自动合并；
- 修改/删除冲突保留双方；
- 冲突处理经 mutation 留痕。

风险：

- I-002：非班长间同字段冲突的时间戳裁定路径需要与新 ADR-0015 对齐。

## 6. A4-5 附件与哈希

通过（E2/E3）：

- 附件分块、续传、SHA-256；
- 4 台/8 台设备附件中转；
- 小文件批量、失败回退；
- 传输模式 `off/diagnostic/preview/standard`。

未完成：

- 20MB+ 真机断点续传；
- 真实 WiFi 抖动；
- 附件默认档放开决策。

## 7. A4-6 设备撤销、班长与版本

通过：

- 设备撤销立即生效；
- 第二台自称班长被拒绝；
- 会话撤销保留审计；
- 协议版本字段存在。

缺口：

- I-017：协议版本不匹配行为没有明确独立测试；
- 班长转让/旧权威失效需要 E4。

## 8. A4-7 网络与性能

本地回环集成：

- 三设备同步通过；
- 4/8 台设备附件拓扑通过。

尚未完成：

- 相同 WiFi；
- 手机热点；
- 防火墙；
- 跨网段；
- 拔网线；
- 500 条/10,000 条真机性能；
- 跨设备时钟偏差。

这些统一保留为 I-010（blocked-external）。

## 9. A4 结论

同步的协议、权限、幂等、冲突、附件和撤销自动化基础较强，达到 E2/E3。

但它还不是可对外宣称“已验证的多机同步”：

- 状态可见性存在 P1 缺口；
- 非班长冲突规则需确认；
- 真实双机和多网络矩阵没有 E4；
- 版本协商测试不完整。

下一步进入 A5 AI 深度测评。

