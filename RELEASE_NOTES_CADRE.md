# 班干部工作平台 v6.1.0 发布说明

- 版本：6.1.0
- 构建时间：2026/11/4 18:55:56
- 安装包：class-cadre-workbench-6.1.0-setup.exe（约 222MB）

## 本次变更
- AI 深度回答上线：查询先秒出统计结果，本地模型（8B/智能档）随后写出完整回答替换正文；数字经对账，对不上就保留原结论，原文可切回
- 模型回答速度提升约 5 倍（工具调用步骤不再走思考模式），对账支持模型算出的派生数字（平均得分率等）
- 班委端 AI 锁定本班：其他班级的学生与数据不再出现在回答里
- 智能档（30B）补入正文白名单与下载授权闸门，修复智能档机器模型文本不能当正文、基础版可误下大模型的问题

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
