# 班干部工作平台 v5.4.0 发布说明

- 版本：5.4.0
- 构建时间：2026/11/1 22:31:30
- 安装包：class-cadre-workbench-5.4.0-setup.exe（约 222MB）

## 本次变更
- 班干部端学生列表、搜索、统计和导出统一锁定当前绑定班，导入时明确跳过其他班级的行，避免单班工作区混入跨班数据
- 班干部端点击学生进入独立档案页，支持刷新、深链和前进后退；辅导员端继续使用原有档案抽屉
- 学生、处分、重点学生等列表在班干部端改为紧凑视图，隐藏重复班级列、班级层级和旧视图残留
- 班级评议、资助与心理摸排统一为横向时间线，点击节点直接查看对应批次或周期结果
- 评优榜样支持自定义荣誉类型和活动获奖，评议关联改为选填；历史记录与旧备份保持兼容
- 心理摸排只统计当前班，移除跨班覆盖率图，并默认定位最近摸排周期
- 恢复班干部端授权状态、档位与激活码入口，激活码继续按产品身份隔离
- 侧栏班干部身份改为「班级 · 职务」，示例空态使用「示例同学」，不再显示重复的当前班管理提示

## 更新方式
- 统一安装包选「班干部工作平台」安装的机器，继续通过 latest-unified.yml 更新，并保留已选角色。
- 独立班干部安装包通过 KongDeShang/fudaoyuan-cadre-releases 的 latest.yml 更新。
- 更新与覆盖安装保留本机班级、成员、业务数据、授权和本地模型。

## 上传命令
```
gh release create v5.4.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.4.0" \
  release-cadre/class-cadre-workbench-5.4.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.4.0-setup.exe.blockmap \
  release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```
