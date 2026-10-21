# 辅导员工作平台 v2.13.2 发布说明

- 版本：2.13.2
- 构建时间：2026/10/21 23:25:46

## 安装包
- 不含模型：edu-workbench-2.13.2-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 助手首页更好找入口：6 条示例问法、模型与设置、使用指南，以及学生档案 / 成绩考勤 / 待办预警三个快捷入口
- AI 助手支持“挂了几个人”“全年级排名前十”“今天谁没来”等常见口语说法，分别落到成绩和考勤
- 侧栏底部新增明确的“设置”入口；设置页顶部集中提供数据体检、批量导入、本地模型、使用指南
- 首页“生成演示数据”降为次级按钮，不再和“导入正式名单”抢主行动

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.2 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.2-setup.exe release/latest.yml release/edu-workbench-2.13.2-setup.exe.blockmap \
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
