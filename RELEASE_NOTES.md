# 辅导员工作平台 v2.13.11 发布说明

- 版本：2.13.11
- 构建时间：2026/10/22 12:23:02

## 安装包
- 不含模型：edu-workbench-2.13.11-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 锁屏保留原有氛围背景和左右构图，放大并右移项目图标，漂浮动作更自然
- 锁屏右侧卡片改为身份区与操作区，PIN 使用单一圆润胶囊，4–6 位输入不再被六个固定小格误导
- 首次进入按称呼、设置 PIN、找回码三步完成；称呼统一显示为“老师”，并处理空称呼和重复后缀
- 找回码支持一键复制和手动抄写兜底，找回 PIN、重置界面锁和连续输错倒计时继续保持清楚可恢复

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.11 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.11-setup.exe release/latest.yml release/edu-workbench-2.13.11-setup.exe.blockmap \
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
