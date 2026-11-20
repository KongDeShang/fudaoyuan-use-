# 辅导员工作平台 v6.2.0 发布说明

- 版本：6.2.0
- 构建时间：待发布构建时回填

## 班内同步验收状态
- 预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md；
  自动化预检 `npm run precheck:sync` 已纳入硬门禁）

## 安装包
- 不含模型：edu-workbench-6.2.0-setup.exe（约 222MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-6.2.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；统一包装的机器**继续用统一包更新**（latest-unified.yml → edu-workbench-unified-setup.exe，安装器保留已选角色），独立包装的机器走各自产品更新包。

## 本次变更
- 体验体检 19 项全部落地：AI 面板与模型页改说人话（快速问答免模型、AI 加速更快/较慢），班委端冲突提示改为「两台设备改了同一条」
- 学生页搜索支持整名拼音首字母（zw 找到张伟）与姓氏全拼（zhang）、复姓（ouyang）；对列步骤明示自动匹配了几项
- 首页「记谈话」标注一条直达 AI 的最短路径；今日待办勾选后标题显示「已完成 2/5」，办完给一句收尾
- 考勤批量条首次出现给一句按法说明，批量登记完成按类型回显；所有录入弹窗支持回车提交（多行输入除外）
- 模型下载显示预计剩余时间；备份成功提示带体积与「另存一份」建议；恢复口令输错可重试，并说明没有找回通道
- AI 新增家长电话、心理摸排、家庭困难三个查询工具，模型回答这些问题不再只能放弃
- 开发工具链升级到 Vitest 5 与 Electron 45 等 8 个大版本；开发依赖漏洞从 17 项（含 2 个高危）降到 10 项低风险、0 高危
- 新增可勾选的发布检查单与升级、同步自动化预检，发布后的补证材料有固定模板

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、两个固定名安装包和 SHA256SUMS 六项资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v6.1.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-6.1.1-setup.exe release/latest.yml release/edu-workbench-6.1.1-setup.exe.blockmap \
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
gh release create v6.1.1-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v6.1.1" \
  release-cadre/class-cadre-workbench-6.1.1-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-6.1.1-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
