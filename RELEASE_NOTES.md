# 辅导员工作平台 v2.17.0 发布说明

- 版本：2.17.0
- 构建时间：2026/10/23 11:16:43

## 安装包
- 不含模型：edu-workbench-2.17.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 班级卡改为紧凑档案夹，学生卡统一为身份卡；学生页默认名单并保留档案卡片视图
- 学生状态、关注和画像筛选收进统一入口，已选条件可逐个移除或一键清空
- 心理摸排默认按高危/观察/一般分层；考勤新增周异常热力图；谈话页优先显示逾期与待回访学生
- AI 抽屉支持 420–720px 拖拽调宽，记住宽度并支持键盘微调、双击恢复默认
- AI 长回答直接留在聊天正文，删除独立完整报告入口；回答中的柱状图和趋势图改为可交互图表，附文字结论和数据表
- 待办完成、工作范围切换和 AI 回答增加克制的状态反馈，并完整尊重“减少动态效果”设置
- 统一浮层阴影、动态数字对齐和班级身份色 token，清理未使用的 GSAP 依赖
- 本轮不改变现有业务字段和数据口径，升级后原数据继续可用

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.17.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.17.0-setup.exe release/latest.yml release/edu-workbench-2.17.0-setup.exe.blockmap \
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
