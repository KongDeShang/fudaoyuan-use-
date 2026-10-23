# 辅导员工作平台 v3.1.0 发布说明

- 版本：3.1.0
- 构建时间：2026/10/23 13:22:14

## 安装包
- 不含模型：edu-workbench-3.1.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 设置页改为六栏单列结构：资料、安全、AI、数据、关于、重置，栏目内标题不再重复
- 班级概览改为紧凑网格；当前班级和学期只从顶栏工作范围切换
- 界面锁收成一个状态行和一个管理弹窗，锁定策略、修改 PIN、关闭与找回码同处完成
- 数据栏新增批量导入入口和存储明细抽屉；缓存、诊断支持安全分项清理
- 反馈合并为一个完整入口，可填写问题或建议并导出离线反馈包
- 恢复出厂会清除业务数据、设置、模型、备份、附件、日志和界面锁，同时保留授权、试用台账、更新源和外部备份
- 自动更新改为每 24 小时最多检查一次并后台下载，安装始终由用户确认
- 设置变更写入操作日志；搜索可以直接检查更新、备份、打开数据目录、修改 PIN 等常用动作
- 安全与 AI 栏目支持带影响预览的恢复默认；全量 E2E、键盘、缩放和深浅色视觉回归通过
- 不改变现有业务字段和数据口径，升级后原数据继续可用

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v3.1.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-3.1.0-setup.exe release/latest.yml release/edu-workbench-3.1.0-setup.exe.blockmap \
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
