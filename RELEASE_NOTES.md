# 辅导员工作平台 v2.7.0 发布说明

- 版本：2.7.0
- 构建时间：2026/10/19 09:40:34

## 安装包
- 不含模型：edu-workbench-2.7.0-setup.exe（约 205MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 先路由再回答：问候、能力、班级数量等问题直接走 0 模型快路径；缺学生或班级时只追问一个关键条件
- 单轮回答有总时间预算：模型卡住会自动取消，已算好的本机结果保留并明确标记为“已完成部分”
- 等待时显示真实执行步骤，例如“正在统计成绩 / 正在核对考勤”，不再用固定“深度思考”文案代替进度
- 答不上来时统一说明具体原因：没听懂、缺条件、暂无数据、模型未就绪、档位不足、工具失败或超时，并给出下一步
- 常见情绪先接住再给实际选择；问候、感谢、收尾和系统失败不会再被“麻烦 / 忙”等字样误判
- 复杂问题增加有边界的 PRA-lite：同一工具同一参数第二次出现立即停止，可恢复失败最多重规划一次，核对失败最多反思一次
- AI 助手欢迎块新增“今天值得关注”：基于现有预警规则取 top3，0 模型调用，可逐条不再提醒
- 发布级对话测评扩展到 325 条单轮问法与 60 段/180 轮多轮脚本，当前确定性路由全部通过；真实模型质量与人工体验继续分开展示

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.7.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
