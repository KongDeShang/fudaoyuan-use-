# 2026-10-30 本地验收产物

- 代码基线：`90f7f42b`（心跳轮询与同步状态收口）
- 版本：`5.1.0`
- Electron：`44.10.0`
- 构建日期：2026-10-30

## 产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-5.1.0-setup.exe` | 232,219,525 | `360396A92434A341CBF4790D7E4E6B579D70B2C14B4A342DB8B26736B4B65E07` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-5.1.0-setup.exe` | 232,213,763 | `D5559ED4FF19CA0B312D8F6759DBAEF8346C983E2AE6F463793D62356047B481` |
| 统一安装包 | `release-unified/edu-workbench-5.1.0-setup.exe` | 232,219,372 | `B044FE18705EEC7ABBCBFB2C715C7552B1A78B9723CCD4E9C4E512775B4B13C1` |

## 复核

- `verify:package`：辅导员端通过；
- `verify:package:cadre`：班干部端通过；
- `check-release-assets.mjs`：版本、文件名、size、sha512、SHA256SUMS、固定名副本全部一致；
- `smoke`：辅导员端通过；
- `smoke:cadre`：班干部端通过；
- 两端均使用 Electron 44.10.0。

## 外部限制

这些产物可以用于下一轮真机安装和双机验收，但当前仍不能作为正式发布签字：

- 未做干净 Windows 10/11 的统一包角色安装；
- 未做 SmartScreen 人工确认；
- 未做真实 Release 自动更新；
- 未做真实双机 25 场景；
- 未做 4B/8B 真实模型和人工盲测。

