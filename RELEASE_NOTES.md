# 辅导员工作平台 v2.13.7 发布说明

- 版本：2.13.7
- 构建时间：2026/10/22 09:32:49

## 安装包
- 不含模型：edu-workbench-2.13.7-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 设置「数据与备份」只把换机备份和存储位置放在首屏：备份 / 恢复两个主动作、备份状态、数据位置和打开文件夹
- 数据体检移到「支持与诊断」；自动备份、导出与迁移、高级维护收进折叠区，首屏不再堆统计条数、日志保留和恢复出厂
- 设置页首屏去掉重复快捷入口和大量说明文字；存储位置用一句“卸载或重装不会删除这里文件”说清

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.7 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.7-setup.exe release/latest.yml release/edu-workbench-2.13.7-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/SHA256SUMS.txt
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
