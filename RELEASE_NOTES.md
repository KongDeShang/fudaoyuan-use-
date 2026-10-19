# 辅导员工作平台 v2.7.4 发布说明

- 版本：2.7.4
- 构建时间：2026/10/20 00:02:43

## 安装包
- 不含模型：edu-workbench-2.7.4-setup.exe（约 205MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 回答表达改为底线约束：先回应、事实可核对、不机械重复、长度跟问题走；设置页和输入区都能切换快答 / 标准 / 细看
- 对话阅读密度统一：正文 15px、抽屉 14px、元信息 12px、阅读列约 700px，段落与问答间距按 4/8/12/16/20/24/32 收口
- 过程只保留「证据与过程」一个入口，移除「深度思考」折叠块；简单问题不显示过程，复杂问题展示真实步骤
- 聚合统计补小样本提醒、缺失数据说明和“没有发现也是完整答案”；方法类问题不再被数据词误判
- 输入区常显当前班级/学期/学生上下文；超时、档位不足、部分结果只留一条状态和一个动作，失败时不再叠加无关下一步建议
- 表情只保留白名单轻量字符，数据/失败/安全场景为零；空回答「换个说法」预填原问题
- 回答长度控件改成清晰的“回答 · 标准”胶囊；存在“今天值得关注”时不再叠加示例问法，欢迎区更安静

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.7.4 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.7.4-setup.exe release/latest.yml release/edu-workbench-2.7.4-setup.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
