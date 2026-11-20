# 班干部工作平台 v6.2.0 发布说明

- 版本：6.2.0
- 构建时间：2026/11/20 17:02:04
- 安装包：class-cadre-workbench-6.2.0-setup.exe（约 232MB）

## 本次变更
- 体验体检 19 项全部落地：AI 面板与模型页改说人话（快速问答免模型、AI 加速更快/较慢），班委端冲突提示改为「两台设备改了同一条」
- 学生页搜索支持整名拼音首字母（zw 找到张伟）与姓氏全拼（zhang）、复姓（ouyang）；对列步骤明示自动匹配了几项
- 首页「记谈话」标注一条直达 AI 的最短路径；今日待办勾选后标题显示「已完成 2/5」，办完给一句收尾
- 考勤批量条首次出现给一句按法说明，批量登记完成按类型回显；所有录入弹窗支持回车提交（多行输入除外）
- 模型下载显示预计剩余时间；备份成功提示带体积与「另存一份」建议；恢复口令输错可重试，并说明没有找回通道
- AI 新增家长电话、心理摸排、家庭困难三个查询工具，模型回答这些问题不再只能放弃
- 开发工具链升级到 Vitest 5 与 Electron 45 等 8 个大版本；开发依赖漏洞从 17 项（含 2 个高危）降到 10 项低风险、0 高危
- 新增可勾选的发布检查单与升级、同步自动化预检，发布后的补证材料有固定模板

## 更新方式
- 统一安装包选「班干部工作平台」安装的机器，继续通过 latest-unified.yml 更新，并保留已选角色。
- 独立班干部安装包通过 KongDeShang/fudaoyuan-cadre-releases 的 latest.yml 更新。
- 更新与覆盖安装保留本机班级、成员、业务数据、授权和本地模型。

## 上传命令
```
gh release create v6.2.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v6.2.0" \
  release-cadre/class-cadre-workbench-6.2.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-6.2.0-setup.exe.blockmap \
  release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```
