# 2026-10-30 深度测评环境矩阵

## 1. 当前执行环境

| 项目 | 值 | 状态 |
|---|---|---|
| OS | Windows 10 Home China 64 位 | 可用 |
| Node | 24.16.0 | 可用 |
| npm | 11.13.0 | 可用 |
| CPU | 24 逻辑核心 | 可用 |
| 内存 | 约 31.4 GiB | 可用 |
| Electron | 项目依赖 | 待跑 |
| 第二台 Windows 设备 | 未确认 | `blocked-external` |
| 干净 Windows 10/11 | 未确认 | `blocked-external` |
| 手机热点 | 未确认 | `blocked-external` |
| 旧版本真实数据目录 | 未确认 | `blocked-external` |
| AI 人工盲测人员 | 未确认 | `blocked-external` |

## 2. 必测环境组合

| 环境 ID | 组合 | 用途 | 状态 |
|---|---|---|---|
| ENV-01 | 当前主机 + 正常网络 | 本机自动化与桌面端 | 可执行 |
| ENV-02 | 两台 Windows + 同一 WiFi | 双机同步基线 | 待外部 |
| ENV-03 | 两台 Windows + 手机热点 | 无路由器场景 | 待外部 |
| ENV-04 | 两台 Windows + 防火墙开启 | 端口与权限 | 待外部 |
| ENV-05 | 主设备 + 干净虚拟机 | 加入/撤销/冲突 | 待外部 |
| ENV-06 | 干净 Windows 10 | 安装包 | 待外部 |
| ENV-07 | 干净 Windows 11 | 安装包 | 待外部 |
| ENV-08 | 旧版本数据目录 | 升级与回滚 | 待外部 |
| ENV-09 | 125% / 150% 缩放 | UI/DPI | 本机可执行 |
| ENV-10 | 1024 / 1366 / 1920 | 响应式 | 本机可执行 |

## 3. 测试数据

| 数据 ID | 内容 | 来源 | 状态 |
|---|---|---|---|
| DATA-01 | 真实量级 300 学生 / 10 班 / 7,400 记录 | 基准夹具 | 已有 |
| DATA-02 | 单班 30–60 学生 | 演示/夹具 | 已有 |
| DATA-03 | 1,000 学生 / 10,000 记录 | 大夹具 | 待构造/确认 |
| DATA-04 | 5,000 行导入 | 导入夹具 | 待构造 |
| DATA-05 | 10,000 条同步操作 | 同步夹具 | 待构造 |
| DATA-06 | 20MB+ 附件 | 附件夹具 | 待准备 |
| DATA-07 | 坏包、错哈希、缺附件 | 安全夹具 | 待构造 |
| DATA-08 | 错口令 / 损坏加密备份 | 恢复夹具 | 待构造 |

## 4. 证据路径约定

```text
docs/audits/2026-10-30-deep-assessment-baseline.md
docs/audits/2026-10-30-deep-assessment-trace-matrix.md
docs/audits/2026-10-30-deep-assessment-issues.md
docs/audits/2026-10-30-deep-assessment-execution-log.md
docs/audits/2026-10-30-sync-acceptance.md
docs/audits/2026-10-30-ai-assessment.md
docs/audits/2026-10-30-ux-assessment.md
docs/audits/2026-10-30-release-acceptance.md
docs/audits/2026-10-30-remediation-report.md
```

截图、trace、日志和大文件证据按任务记录引用，不在 Markdown 中直接堆二进制。

