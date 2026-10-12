# 辅导员工作平台 v2.3.4 发布说明

- 版本：2.3.4
- 构建时间：2026/10/12 22:26:55

## 安装包
- 不含模型：edu-workbench-2.3.4-setup.exe（约 216MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 安全加固：反馈发信改为用你自己的邮箱（首次发反馈时按提示填一次发件邮箱，存在本机）；修复界面锁可被绕过关闭、验证码可无限次尝试两处安全问题
- 本地模型下载支持中途取消：误点大模型不再只能等它跑完，已下载的部分会保留、下次从断点继续
- 性能优化：学生档案页的保存与近期动态大幅减负（数据量上来后不再卡顿）、备份与旧数据检测不再冻结界面、AI 回答更流畅（输出合并推送）、启动更快
- 设置页更简洁：学期等改动自动保存（不再要点「保存」按钮）、显示模式卡的说明收进 ⓘ 悬浮提示、意见反馈卡收成一行
- 修复处分记录翻到第二页后分页失效、虚拟滚动日志滚动一屏后行错位、学生导出表格里「宿舍」「家庭住址」两列恒为空三个真 bug
- 名单/谈话记录/成绩支持直接打印（Ctrl+P 出纸带表格线）；深浅色切换加了 0.2 秒过渡不再生硬闪变
- 谈话筛选新增「今天 / 昨天 / 本周 / 本月」快捷项；空数据页新增分步引导；AI 对话按性别显示头像、每日名言扩到 300 条
- 启动更稳：初始化失败会弹出明确的错误报告（不再出现"进程在、窗口无"的假死）

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.3.4 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
