# 班干部工作平台 v6.1.1 发布说明

- 版本：6.1.1
- 构建时间：2026/11/19 22:50:38
- 安装包：class-cadre-workbench-6.1.1-setup.exe（约 222MB）

## 本次变更
- 班委端 AI 助手面板只读本班：主动建议与回答里的姓名链接不再出现其他班级的学生
- 假期时间线在窄窗口下自动对准今天，不用横向拖动去找「现在」
- 演示数据规模调整：辅导员端 10 个班 400 人，班委端保持单班 40 人
- 班内同步会话校验加严（安全加固），配对与同步行为不变

## 更新方式
- 统一安装包选「班干部工作平台」安装的机器，继续通过 latest-unified.yml 更新，并保留已选角色。
- 独立班干部安装包通过 KongDeShang/fudaoyuan-cadre-releases 的 latest.yml 更新。
- 更新与覆盖安装保留本机班级、成员、业务数据、授权和本地模型。

## 上传命令
```
gh release create v6.1.1-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v6.1.1" \
  release-cadre/class-cadre-workbench-6.1.1-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-6.1.1-setup.exe.blockmap \
  release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```
