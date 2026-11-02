# 辅导员工作平台 v6.0.0 发布说明

- 版本：6.0.0
- 构建时间：2026/11/3 01:37:28

## 班内同步验收状态
- 预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md）

## 安装包
- 不含模型：edu-workbench-6.0.0-setup.exe（约 222MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-6.0.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；统一包装的机器**继续用统一包更新**（latest-unified.yml → edu-workbench-unified-setup.exe，安装器保留已选角色），独立包装的机器走各自产品更新包。

## 本次变更
- 本地模型新增「智能档」：约 17.36GB（需 32GB 内存），体感速度接近 8B、能力对标 30B，面向高配电脑手动选择
- 模型上下文与输出上限放开（4B 8K / 8B 16K / 智能档 32K），长对话与长回答不再轻易截断
- 「本地模型」页新增 GPU 加速状态行，独显电脑可确认推理已移入显存
- 含学生姓名的回答首次进入本地模型润色：姓名占位符脱敏（真名不进模型），模型丢名或改数字时自动回退原文
- AI 回答从逐条复述升级为基于事实撰写，数字与事实边界由校验继续守住
- AI 分析进行中提交新问题改为自动排队，完成后自动回答，不再丢弃
- 工作总结新增「本地模型撰写版」：基于同样数据生成流畅段落，导出与历史仍以可编辑内容为准
- AI 长会话记忆随档位加强，「那个班」「上次那个学生」指代更接得住

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、两个固定名安装包和 SHA256SUMS 六项资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v6.0.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-6.0.0-setup.exe release/latest.yml release/edu-workbench-6.0.0-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/edu-workbench-unified-setup.exe release/latest-unified.yml release/SHA256SUMS.txt
```

- 缺最新版本的 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（约 222MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 班委端更新源（独立，不合并）
把班委端安装包同样上传到 KongDeShang/fudaoyuan-cadre-releases 的 Release（存量班委端安装靠它更新）：

```
gh release create v6.0.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v6.0.0" \
  release-cadre/class-cadre-workbench-6.0.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-6.0.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
