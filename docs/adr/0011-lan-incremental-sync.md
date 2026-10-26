# 0011 局域网增量同步协议

- 状态：已决定
- 日期：2026-10-26
- 关联：`AGENTS.md` §7、`docs/architecture/dual-product-boundaries.md` §7、`2026Q4-product-vision-and-master-plan.md` §8

## 背景

班委端是「单班协作客户端」，一个班多台设备（班委 A / 班委 B / 班长）。当前只有 `.ewclass` 离线交接，没有班内实时一致性。总纲定位为：班内全量直连增量同步、班长为班级权威、班委/班长向辅导员「上交/接收」双向筛选。

## 决策

### 拓扑

```text
班委 A ──┐
班委 B ──┼─(班内全量直连增量同步)─► 班内一致（班长裁定冲突）
班长   ──┘
           │ 上交（班委勾选模块/记录）
           ▼
      辅导员 接收/拒绝 → 正式数据（接收后班委不可再改）
```

### 核心原则

1. **传操作不传整库**：同步单位是 operationId 不可变操作，不是全量快照；
2. **operationId 幂等**：同一操作重放结果一致；
3. **每设备独立 sequence**：游标按设备单调递增；
4. **outbox 对端确认后移除**：确认收据按设备游标推进；
5. **同字段冲突人工处理**：不静默覆盖；班内冲突以**班长版本为准**，班长离线挂起等裁定；
6. **外班设备不能握手**：握手必须校验 `classId` 一致；
7. **设备撤销立即生效**：已撤销设备的下一次请求即被拒；
8. **断网继续本地工作**：恢复连接后按游标补同步；
9. **附件按 SHA256 去重传输**：缺哪个传哪个，断点续传；
10. **同步只走局域网**：不经过公网，不把学生隐私发出去。

### 身份与认证

- 首次配对：中枢（班长/辅导员设备）显示 6 位配对码，节点输入后建立设备会话；
- 会话带 deviceId + classId，握手时校验；撤销设备 = 吊销其会话 token。

### 冲突模型

- 班内：同字段双端修改，以 `updatedAt` 较新者为胜，败者进「本班冲突」清单由班长裁定；
- 班 → 辅导员：接收前冲突由辅导员人工选择，接收后以辅导员为准；
- 删除传播：软删除走 `deletedAt`，永久删除走 `syncTombstones`，防止删除复活。

## 实施落点

```text
src/main/cadre/syncProtocol.js   纯协议状态机（游标/幂等/冲突/合并），node 可测
src/main/cadre/syncStore.js      会话/游标/冲突持久化（userData）
src/main/cadre/syncAuth.js       配对码 + 设备会话 + 撤销
src/main/cadre/syncDiscovery.js  UDP 发现
src/main/cadre/syncServer.js     局域网 HTTP 传输
src/renderer/src/apps/cadre/     CadreSyncCenter / SyncDiff / ConflictResolver / HandoffCenter
```

## 验收

2/4/8 设备、班内全量直连、班长裁定、断线续传、冲突人工处理、上交/接收双向筛选、越界拒绝、附件 SHA256 去重。
