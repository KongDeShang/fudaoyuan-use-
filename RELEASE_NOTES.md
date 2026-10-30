# 辅导员工作平台 v5.3.0 发布说明

- 版本：5.3.0
- 构建时间：2026/10/30 18:09:55

## 班内同步验收状态
- 预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md）

## 安装包
- 不含模型：edu-workbench-5.3.0-setup.exe（约 221MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-5.3.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 统一包按安装时选择的角色创建「辅导员工作平台」或「班干部工作平台」快捷方式，不再保留通用入口
- 班干部端绑定班级后永久保持单班工作区，换班只能通过恢复出厂；设置、首次引导和恢复流程口径统一
- 主节点与班长职务彻底解耦：任何一台班委电脑都可申请成为主节点，已有主节点时需原主节点确认接管
- 班内协作可记住成员对应的局域网设备名称并显示在线状态，同一设备不会重复绑定多名成员
- 学生档案与多类名单页统一按学号排序和列表展示，重做档案页头、成绩页结构和评议时间线
- 心理摸排支持按时间节点查看正常、关注、高危状态；考勤课表与异常热力合并为一张网格
- AI 助手空态、同步入口、设置页与关于页完成收口，减少重复卡片、重复入口和旧版导入提示
- 缓存与临时文件清理会先释放 Electron 会话再重试占用文件，重新统计会显示时间、项目数、体积和实际释放量
- 恢复出厂改为清空本机全部应用数据，包括授权、试用、缓存、备份与本地模型；退出后继续补删被占用文件
- 主动卸载默认彻底删除本机应用数据与本地模型，并提供二次确认；覆盖安装和自动更新仍保留数据

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、两个固定名安装包和 SHA256SUMS 六项资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v5.3.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-5.3.0-setup.exe release/latest.yml release/edu-workbench-5.3.0-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/edu-workbench-unified-setup.exe release/SHA256SUMS.txt
```

- 缺最新版本的 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（约 221MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 班委端更新源（独立，不合并）
把班委端安装包同样上传到 KongDeShang/fudaoyuan-cadre-releases 的 Release（存量班委端安装靠它更新）：

```
gh release create v5.3.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.3.0" \
  release-cadre/class-cadre-workbench-5.3.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.3.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
