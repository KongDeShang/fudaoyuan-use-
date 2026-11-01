# 班干部工作平台 v5.5.0 发布说明

- 版本：5.5.0
- 构建时间：2026/11/2 01:14:45
- 安装包：class-cadre-workbench-5.5.0-setup.exe（约 222MB）

## 本次变更
- 班干部工作平台新增首次引导：先说明单班工作区、局域网协作和辅导员交接边界，再进入固定班级绑定；支持跳过、进度切换和键盘方向键
- 班级评议总览改为由上而下的长条时间线，最新评议优先展示，并把尚未关联评议的记录集中到可直接处理的后续工作区
- 首页和全部管理型页面统一铺开到 1600px，设置与批量导入页放宽到 1480px，左侧导航随窗口在 208–236px 间调整并保留 64px 折叠态
- 演示数据扩展为辅导员端 8 个班、每班 40 人共 320 名学生，并覆盖全部主要业务类型；班干部端保持当前班 40 人

## 更新方式
- 统一安装包选「班干部工作平台」安装的机器，继续通过 latest-unified.yml 更新，并保留已选角色。
- 独立班干部安装包通过 KongDeShang/fudaoyuan-cadre-releases 的 latest.yml 更新。
- 更新与覆盖安装保留本机班级、成员、业务数据、授权和本地模型。

## 上传命令
```
gh release create v5.5.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.5.0" \
  release-cadre/class-cadre-workbench-5.5.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.5.0-setup.exe.blockmap \
  release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```
