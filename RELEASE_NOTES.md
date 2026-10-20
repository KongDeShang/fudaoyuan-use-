# 辅导员工作平台 v2.8.0 发布说明

- 版本：2.8.0
- 构建时间：2026/10/20 12:15:50

## 安装包
- 不含模型：edu-workbench-2.8.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 版本体系收敛为四档：基础版、标准版、专业版、旗舰版；原团队版自动迁移到专业版，旧授权不受影响
- 首次安装提供 30 天标准版试用；试用状态由主进程校验，到期后回到基础版，数据不迁移、不删除
- 基础版只保留完整的管理与数据工具，不再显示 AI 页面、悬浮入口和模型下载；标准版提供完整 AI 能力
- 移除 0.5B 模型，只保留 Qwen3-4B / 8B；模型页会单独提示旧模型文件占用空间，用户确认后才清理
- 通知把“已读”和“已处理”拆开：打开面板不再自动清空，已读未处理的预警仍留在待处理里
- 删除“2 分钟演练清单”，演示数据区域只保留生成、重新生成与清除三个明确动作
- AI 助手改为纯色背景和单一圆角输入框，发送键缩为右下角图标；回答结束后自动回到输入状态
- AI 助手与设置页在宽屏下铺满侧边栏之外的空间；设置卡片按可用宽度自动分栏，正文仍保持舒适阅读宽度
- 设置页新增当前身份/班级/学期/界面锁概览；班级清单默认只展示 6 个班，其余进入可搜索的「全部班级」抽屉
- 设置页改为轻量横页签 + 单块内容画布 + 非对称分区，去掉重复侧栏与卡片拼图感
- 锁屏改为静态晨光氛围背景：左侧悬浮项目图标与“让每一次关注，都有迹可循”，右侧磨砂身份卡；移除视频背景
- 开机动画、锁屏和工作台统一品牌蓝与青绿色调；视觉回归覆盖七页深浅色，并修复浏览器预览下的启动遮罩

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.8.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.8.0-setup.exe release/latest.yml release/edu-workbench-2.8.0-setup.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
