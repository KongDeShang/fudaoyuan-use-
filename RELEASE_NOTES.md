# 辅导员工作平台 v2.13.6 发布说明

- 版本：2.13.6
- 构建时间：2026/10/22 02:04:00

## 安装包
- 不含模型：edu-workbench-2.13.6-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 助手回答不再套卡片底、不再画依据左侧蓝线；去掉「数字口径」「下一步建议」「换一种说法」等标签，下一步改成一句自然的追问
- 成绩等统计改成「按 N 条有分数的成绩计算」，不再说「已录入 N 条成绩」；筛选范围写成「下面按班级…来算」，不再单独印「筛选条件」
- 批量导入从 14 类补到 28 类：新增待办、日程、宿舍、请假、家长联系、班会、党团、任职、重点学生、学业预警、安全事件、校外住宿、就业去向、往届毕业生
- 设置页整理为个人资料 / 安全与隐私 / AI 与模型 / 数据与备份 / 支持与诊断五栏；界面锁独立到安全与隐私，旧 tab 链接继续可用

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.6 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.6-setup.exe release/latest.yml release/edu-workbench-2.13.6-setup.exe.blockmap \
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
