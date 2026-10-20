# 辅导员工作平台 v2.9.0 发布说明

- 版本：2.9.0
- 构建时间：2026/10/20 16:34:20

## 安装包
- 不含模型：edu-workbench-2.9.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 回答周边继续降噪：复制与「更多」合成一个右下角动作簇，相关页面、报告、回滚、重试、继续写统一收进菜单；失败态只保留一个主动作
- 导入更放心：对列时显示原表头、目标字段、匹配依据和样例值；未识别列一次统一审批，取消或关闭对话框不会留下字段定义
- 导入前先看影响摘要：新增、更新、跳过、冲突、涉及班级、写入字段和本次新字段一起展示；导入后仍可整体撤销
- 撤销导入会回收本次新建且已无引用的自定义字段；若之后已有人手工使用该字段，则保留并明确提示
- 建立 300 名学生、8 个班、7400 条关联记录的测试基线；预警上下文从约 30ms 降到约 2.8ms，并加入 10% 性能回归门禁
- 视觉回归增加 1920×1080 宽屏基线，同时保留 1366×960；七个核心页面在深浅色下共 28 张快照
- 首页首屏收口：日期、问候、每日一句更轻，KPI 最多 4 项，班级默认最多 6 个；空库只留一个主导入动作，演示入口统一由管理块承担
- 返回列表时恢复滚动位置，筛选、搜索与已加载页数不再被重置；设置页自动保存显示单一“保存中 / 已保存”状态
- 删除谈话、移除模板项、清空操作日志统一使用说明后果的危险操作确认，避免按钮层级和提示口径不一致
- 设置页与 AI 对话的未发布收尾一并纳入：设置概览与班级清单精简、AI 每轮时间只出现一次、字号统一为四级

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.9.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.9.0-setup.exe release/latest.yml release/edu-workbench-2.9.0-setup.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
