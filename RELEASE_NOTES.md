# 辅导员工作平台 v2.7.2 发布说明

- 版本：2.7.2
- 构建时间：2026/10/19 22:35:10

## 安装包
- 不含模型：edu-workbench-2.7.2-setup.exe（约 205MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 4B/8B 回答策略收尾：8B 闲聊先走快速模式，4B 改用更短提示；空回答不再原样重发，改为把原问题预填回输入框，改一句再发
- 清掉模型漏出的英文自我盘算、复读、括号垃圾和半句尾巴；“怎么处理宿舍矛盾”这类方法问题不再被数据词误判成查询
- 本地模型小样本验证：8B 14/14 条形成回答；4B 模型接管的 12 条中 10 条有正文，其余进入温和兜底；外部人工盲测仍待执行

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.7.2 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.7.2-setup.exe release/latest.yml release/edu-workbench-2.7.2-setup.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
