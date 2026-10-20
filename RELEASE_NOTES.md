# 辅导员工作平台 v2.11.1 发布说明

- 版本：2.11.1
- 构建时间：2026/10/20 22:24:14

## 安装包
- 不含模型：edu-workbench-2.11.1-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 成绩管理的学业成绩、综测成绩和绩点 GPA 统一为与课程视图一致的左侧班级导航 + 右侧排名布局，不再铺班级卡片墙
- 班级导航直接显示对应视图的关键概览：学业均分与不及格、综测平均分与最高分、绩点平均分与有效人数
- 专业排名保留为左侧独立入口；切换学业/综测/绩点页签时自动回到班级排名，避免停留在上一页签的专业模式
- 窄屏下自动切换为上下布局；本次只调整界面呈现，不改变成绩、综测、绩点和排名口径

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.11.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.11.1-setup.exe release/latest.yml release/edu-workbench-2.11.1-setup.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
