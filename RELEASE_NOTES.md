# 辅导员工作平台 v3.3.0 发布说明

- 版本：3.3.0
- 构建时间：2026/10/24 23:47:05

## 安装包
- 不含模型：edu-workbench-3.2.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 评优、竞赛获奖/成果、资助、党团阶段和主题班会记录可上传图片或文件材料，按分类展示并提示材料是否齐全
- 新增班级评议批次：维护评议日期、小组成员、评议材料和关联学生记录，支持批量关联本班记录
- 新增党团会议记录：支部委员会、党员大会、团支委会、团员大会和主题党日等会议可单独保存材料
- 新增班级荣誉登记：优秀班集体、先进班级、文明班级等按班级保存，不混入学生个人荣誉
- 学生档案可导出“一人一档材料包”，评议批次、班级荣誉和党团会议可导出对应材料包
- 竞赛获奖与成果可导出 CSV，并附带队友备注
- 完整备份改为一个 ZIP：包含全部业务数据、设置偏好、上传材料、报告导出和界面偏好；自动备份只保留最新一份完整包
- 设置栏、侧栏动效、开机动画、空库恢复入口和 AI 历史恢复继续收口；升级后旧数据自动迁移到 schema v7
- 不改变已有业务字段含义，旧备份仍可导入；材料包只导出当前附件，不包含数据库和设置

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v3.2.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-3.2.0-setup.exe release/latest.yml release/edu-workbench-3.2.0-setup.exe.blockmap \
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
