# 教育工作台 v2.2.0 发布说明

- 版本：2.2.0
- 构建时间：2026/10/9 10:24:43

## 安装包
- 不含模型：edu-workbench-2.2.0-setup.exe（约 248MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 「意见反馈」不用再懂 SMTP 了：填一个你自己的邮箱、点「发送验证码」，去邮箱收 6 位验证码填进应用验证通过，就能把反馈直发到开发者邮箱 —— 反馈里会带上你的邮箱，方便开发者回访
- 反馈发送默认自动附带诊断包（应用版本、脱敏后的操作日志与报错），遇到问题报得清楚
- 「今日概览」改成 AI 主视觉的数据大屏：去掉原来繁琐的 KPI 与图表，主画面是 AI 助手，下方只留今日待办 / AI 预警 / 我的班级 / 快速记录，更清爽也更突出 AI
- 模型「现场试玩」改成「自由问答测智能」：随便问问题试本地模型的智能，带示例问题引导，不再只限定改一段话
- 推广页的「下载安装包」按钮始终指向最新版本：发布时额外生成一份固定名安装包，以后发新版不用再改推广页链接，别人点开永远下到最新版
- 推广页整体重做：高级产品感视觉、AI 数据大屏演示窗口与更丰富的交互
- 设置页「升级档位」现在打开产品推广页（含档位对比、下载与升级引导），用系统浏览器看；应用内那份离线档位对比表保留在 AI 助手的「看档位对比」里
- 本地模型问答真正接上能力：自由问答、数据查询、规划按任务类型走不同的引导，3B / 7B 模型能答出完整有条理的答案，不再只回简短几句

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.2.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
