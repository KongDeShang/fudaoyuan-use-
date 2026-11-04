# 班干部工作平台 v6.1.0 发布说明

- 版本：6.1.0
- 构建时间：（release 脚本生成时回填）· 2026/11/3 01:37:28
- 安装包：class-cadre-workbench-6.1.0-setup.exe（约 222MB）

## 本次变更
- 本地模型新增「智能档」：约 17.36GB（需 32GB 内存），体感速度接近 8B、能力对标 30B，面向高配电脑手动选择
- 模型上下文与输出上限放开（4B 8K / 8B 16K / 智能档 32K），长对话与长回答不再轻易截断
- 「本地模型」页新增 GPU 加速状态行，独显电脑可确认推理已移入显存
- 含学生姓名的回答首次进入本地模型润色：姓名占位符脱敏（真名不进模型），模型丢名或改数字时自动回退原文
- AI 回答从逐条复述升级为基于事实撰写，数字与事实边界由校验继续守住
- AI 分析进行中提交新问题改为自动排队，完成后自动回答，不再丢弃
- 工作总结新增「本地模型撰写版」：基于同样数据生成流畅段落，导出与历史仍以可编辑内容为准
- AI 长会话记忆随档位加强，「那个班」「上次那个学生」指代更接得住

## 更新方式
- 统一安装包选「班干部工作平台」安装的机器，继续通过 latest-unified.yml 更新，并保留已选角色。
- 独立班干部安装包通过 KongDeShang/fudaoyuan-cadre-releases 的 latest.yml 更新。
- 更新与覆盖安装保留本机班级、成员、业务数据、授权和本地模型。

## 上传命令
```
gh release create v6.1.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v6.1.0" \
  release-cadre/class-cadre-workbench-6.1.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-6.1.0-setup.exe.blockmap \
  release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```
