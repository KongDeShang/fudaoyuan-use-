# 辅导员工作平台 v2.7.1 发布说明

- 版本：2.7.1
- 构建时间：2026/10/19 19:38:25

## 安装包
- 不含模型：edu-workbench-2.7.1-setup.exe（约 205MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 先分清“我 / 你 / 我们 / 他 / 这个班”，再决定查什么；纠正对象时以最后一次确认为准，没有上下文时只追问一次
- 答不上来时不再背能力清单：先复述用户问的人或事，说明缺什么，再给一个最接近的下一步
- 回答更像正常同事：减少机械开场和工程术语，连续追问不重复同一句式；能力问法支持“你可以干什么”等口语说法
- AI 回答改成轻阅读面板：短回答不套气泡，长回答进入阅读面板；主对话列按窗口宽度在 920 / 880 / 820 之间收放
- 新增“证据与过程”答案工作台：宽屏右侧抽屉、窄屏底部抽屉，集中看依据、执行过程和相关页面，不复制整段正文
- 用户消息改为低饱和品牌底和单层磨砂；AI 面板与输入区同样使用轻磨砂，不支持滤镜时回退到不透明卡片
- 新增 AI 表达密度设置：关闭 / 轻量 / 适中；数据、失败、安全和写操作中不出现氛围表情，功能图标始终保留
- 对话测评扩展到 1000 条单轮问法和 100 段 / 340 轮脚本，并完成 1000 问 × 4B/8B 全量对照；外部人工盲测仍待执行
- 本地模型第一次只思考、不输出正文时，自动静默重试一次最终成品，减少开放式和写作问法的空回答

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.7.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
