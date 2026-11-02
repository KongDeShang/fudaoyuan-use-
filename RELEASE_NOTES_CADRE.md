# 班干部工作平台 v5.6.0 发布说明

- 版本：5.6.0
- 构建时间：2026/11/2 19:30:06
- 安装包：class-cadre-workbench-5.6.0-setup.exe（约 222MB）

## 本次变更
- 修复班级交接导入：包内含多名学生时不再整批失败
- 班内同步冲突处理收口：不再每轮重发，冲突台账不再无界增长
- 宿舍卫生、安全与校外住宿记录统一进入操作记录，可同步、删除可撤销
- 学业预警在班委端可正常新增，学生须来自本班名册并明确提示，学期默认当前学期
- 新建评议升级为全屏界面：信息与材料分栏、小组成员可从现任班委一键带入
- 班委端移除毕业生就业入口；学业预警、谈心谈话与科创竞赛不再显示筛选标识
- 自动备份与恢复安全收口：只写可信目录、明文暂存即时清理、加密范围如实标注
- 新激活码必须绑定设备、试用到期由本机封顶；打印导出强制离线
- 学生档案基础信息视觉重做；考勤课表默认折叠；一批对比度、配色与提示文案修正
- 备份文件名随产品取名，班委端不再导出辅导员工作平台文件名

## 更新方式
- 统一安装包选「班干部工作平台」安装的机器，继续通过 latest-unified.yml 更新，并保留已选角色。
- 独立班干部安装包通过 KongDeShang/fudaoyuan-cadre-releases 的 latest.yml 更新。
- 更新与覆盖安装保留本机班级、成员、业务数据、授权和本地模型。

## 上传命令
```
gh release create v5.6.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.6.0" \
  release-cadre/class-cadre-workbench-5.6.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.6.0-setup.exe.blockmap \
  release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```
