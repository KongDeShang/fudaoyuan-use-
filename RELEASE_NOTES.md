# 辅导员工作平台 v2.13.4 发布说明

- 版本：2.13.4
- 构建时间：2026/10/22 00:24:23

## 安装包
- 不含模型：edu-workbench-2.13.4-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 升级后第一次启动会只读检查学生关联缺口，有缺口时在页面上给出提示条，可直接进入数据体检；不会自动改任何数据
- 学生名单导入完成后直接给出“看学生名单 / 去问 AI”两个下一步，首次使用少绕一圈
- 数据体检仪表盘补上可读名称；AI 助手、设置、数据体检、批量导入四个页面通过 WCAG A/AA critical/serious 自动检查
- 补上导入写入中途进程崩溃的恢复测试：重启后学生集合要么为空、要么是完整一批，不会留下半批数据

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.4 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.4-setup.exe release/latest.yml release/edu-workbench-2.13.4-setup.exe.blockmap \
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
