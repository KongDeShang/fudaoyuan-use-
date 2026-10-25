# 辅导员工作平台 v3.3.2 发布说明

- 版本：3.3.2
- 构建时间：2026/10/25 18:54:45

## 安装包
- 不含模型：edu-workbench-3.3.2-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 班委端与辅导员端功能对齐：政策智库、信息采集等共享能力在班委端可用
- 班委工作区生成稳定 classId，交接包使用工作区主键，旧工作区自动补一次
- 班级荣誉、党团会议、评议批次和工作总结统一经过可审计写入层，删除支持撤销
- 诊断证据链路接线：界面错误、网络和启动轨迹由主进程统一脱敏落盘
- 班委设置保留完整能力，但班级管理锁定当前单班，不能新增或取消登记

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v3.3.2 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-3.3.2-setup.exe release/latest.yml release/edu-workbench-3.3.2-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/SHA256SUMS.txt
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（约 204MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
