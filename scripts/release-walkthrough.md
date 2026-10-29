# 发布全流程演练（每次发布必走）

> 目的：在「点发布」之前，用真实下载走一遍 下载 → 安装 → 选角色 → 启动 → 检查更新 全链路，
> 把「包坏了」「更新源错了」「校验和不一致」这三类问题拦在本机，而不是拦在同事的电脑上。

## 前置

1. `npm run release` 已完成，三个产物目录都在（release / release-cadre / release-unified）；
2. GitHub 两个 Release 已上传（vX.Y.Z 与 vX.Y.Z-cadre）；
3. 一台干净的 Windows 测试机（或本机 + 临时 userData，见下）。

## 步骤

| # | 动作 | 判定 |
|---|---|---|
| 1 | `node scripts/check-release-assets.mjs` | 三资产（exe/blockmap/latest.yml）与本地构建逐字节一致、sha512/size 匹配 |
| 2 | 浏览器打开落地页「下载统一安装包」 | 下载到的文件 SHA256 = release-unified 里同名文件 |
| 3 | 安装统一包 → 选「辅导员」 | 装后窗口标题「辅导员工作平台」，设置→关于 显示 vX.Y.Z |
| 4 | 同机再装统一包 → 选「班干部」 | 独立安装目录与数据目录；标题「班干部工作平台」 |
| 5 | 辅导员端「设置→软件更新→检查更新」 | 显示「已是最新」（或能拉到 latest.yml 对应版本） |
| 6 | 班委端同样检查更新 | 同上，走 fudaoyuan-cadre-releases 的 latest.yml |
| 7 | 断网启动两端 | 正常进入，无「检查更新」卡死 |
| 8 | 卸载（设置→关于→卸载程序） | 卸载器启动；重装后数据仍在（卸载不删数据） |

## 本机替代（无第二台机器时）

用临时 userData 启动 win-unpacked 产物，走 3–7 的界面部分：

```text
set EDU_USER_DATA_DIR=%TEMP%\release-walkthrough-%RANDOM%
release\win-unpacked\辅导员工作平台.exe
```

## 记录

- 每次演练把日期/版本/结果写进发布说明的「发布演练」行；失败项修复前不发。
