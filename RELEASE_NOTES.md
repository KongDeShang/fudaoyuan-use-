# 辅导员工作平台 v3.3.0 发布说明

- 版本：3.3.0
- 构建时间：2026/10/25 15:19:03

## 安装包
- 不含模型：edu-workbench-3.3.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 新增班委端产品「本地班干部工作平台」：一个安装绑定一个班级，离线记录日常事务，并与辅导员端按统一格式交接
- 班委端复用辅导员端的共享业务页面，数据只锁定当前班级；区分本机操作人与设备，退出班级前提示备份
- 班委端可导出加密班级交接包（.ewclass），敏感模块单独加密；辅导员端可备份、预览、逐项批准并原子导入
- 所有业务写入统一经过可审计的数据写入层：空修改不再留痕，失败写入保留原数据，写入历史与用户日志分离保存
- 表格导入改为原子批次提交：先在副本预演，任一失败整批回滚，重放不会重复导入；导入前自动创建本机恢复点
- 升级后旧数据自动迁移到 schema v8，旧备份仍可导入

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v3.3.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-3.3.0-setup.exe release/latest.yml release/edu-workbench-3.3.0-setup.exe.blockmap \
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
