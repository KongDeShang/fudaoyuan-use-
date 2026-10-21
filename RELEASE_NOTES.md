# 辅导员工作平台 v2.13.5 发布说明

- 版本：2.13.5
- 构建时间：2026/10/22 00:59:48

## 安装包
- 不含模型：edu-workbench-2.13.5-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 批量导入从「设置 → 数据」提升到侧栏「工作台」，设置页不再重复放入口；首次引导和首页空库引导都直接打开导入中心
- 首次引导第二步、首页空库提示都改成“先导入学生，再补成绩/课表，最后补日常记录”的顺序，并说明当前支持 14 类数据、导入前可预览可撤销
- 批量导入中心增加分类、搜索和“第一次用按这个顺序”的起步路径；每张卡片标出分类和现有记录数

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.5 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.5-setup.exe release/latest.yml release/edu-workbench-2.13.5-setup.exe.blockmap \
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
