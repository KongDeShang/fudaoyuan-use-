# 辅导员工作平台 v2.13.1 发布说明

- 版本：2.13.1
- 构建时间：2026/10/21 22:27:44

## 安装包
- 不含模型：edu-workbench-2.13.1-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 数据质量中心新增「关联预检」：同名记录可以逐条选择学生并绑定，不再只给一个总数；无主记录给出对应栏目入口
- 导出问题清单补齐同名/无主明细（集合、记录 ID、姓名、同名人数），导出后不必再回界面找是哪几条
- 类型检查继续收紧：strict 干净文件从 107 提升到 150，覆盖主进程、AI 核心与常用工具；运行时行为不变

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.1-setup.exe release/latest.yml release/edu-workbench-2.13.1-setup.exe.blockmap \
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
