# 辅导员工作平台 v3.3.1 发布说明

- 版本：3.3.1
- 构建时间：2026/10/25 17:02:55

## 安装包
- 不含模型：edu-workbench-3.3.1-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 班委端产品更名「班干部工作平台」，窗口标题、安装包与快捷方式同步更新
- 班委端全面复用辅导员端外壳：侧栏、顶栏、命令面板、AI 助手等交互与辅导员端一致
- 班委端锁定单班工作区，顶栏只显示当前绑定班级；未绑定班级时先创建单班工作区
- 班委端新增「成员设备」「交接导出」入口；设置、数据体检对班委端开放

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v3.3.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-3.3.1-setup.exe release/latest.yml release/edu-workbench-3.3.1-setup.exe.blockmap \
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
