# 辅导员工作平台 v2.4.0 发布说明

- 版本：2.4.0
- 构建时间：2026/10/12

## 安装包
- 不含模型：edu-workbench-2.4.0-setup.exe（约 216MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 助手真正「读库回答」：问学生、问班级、问栏目时，先把本机相关记录捞出来交给本地模型，模型基于真实数据思考后回答 —— 数字、日期、姓名都来自你的数据，不会凭空编（回答里的长数字会做溯源校验，对不上就弃用）
- 本地模型升级到 Qwen3（4B / 8B）：模型会先给出逐步思考过程再逐段输出结论，思考过程真实可见、每次不同，不再是固定模板；思考与结论在面板上先思考后结论展示，回答更有条理
- 模型档位重排：轻量档仍是 0.5B（只做润色），标准档改为 Qwen3-4B、专业档改为 Qwen3-8B，都带真实思考能力；下载页已同步新的模型文件与校验值
- 已下载旧档位模型（Qwen2.5 3B / 7B）会给出提示：安装新版后可按提示删除释放空间（约 4~5GB），文件由你自己决定去留，程序不自动删
- AI 查询能力扩展：课程表、主题班会、制度政策、科创竞赛、毕业生、日程等栏目从「模型查不了」改为可直接查询，学生姓名、奖项作者等字段也纳入检索；科创竞赛等栏目的查询按真实表单字段开放
- 数据问答路径重排：优先让模型直接读库回答（带思考），够不着或档位不够时再回退到规则引擎与润色，AI 的回答更接近「自然对话」而不是「模板套话」

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.4.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
