# 辅导员工作平台 v5.2.0 发布说明

- 版本：5.2.0
- 构建时间：2026/10/30 10:17:07

## 班内同步验收状态
- 预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md）

## 安装包
- 不含模型：edu-workbench-5.2.0-setup.exe（约 221MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-5.2.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 班委同步状态更清楚：上次成功同步、班长正式水位、本机落后、等待班长确认、其他成员正在同步和班长电脑离线分别提示
- 后台会定期读取班长同步状态，不必等到下一轮业务同步才知道是否有新数据；协议主版本不兼容时会明确拒绝连接
- 非班长设备的同字段冲突统一进入人工裁定，不再按时间戳静默覆盖；同步诊断可导出为本地记录
- 加密数据换机与恢复流程补齐：导出前提醒口令交接，恢复前检查口令与备份完整性，失败时给出可执行的下一步
- 隐私说明补齐查看范围、保留周期、卸载清理和未成年人场景；异常退出提示可直接导出诊断包
- AI 检索黄金集扩到 204 条并按评测结果继续使用 BM25 默认路线，避免在召回收益不足时增加安装体积
- 设置、导入、学生档案等高频界面统一进行中反馈、表单错误定位与焦点管理，减少重复点击和无效等待
- 发布质量门禁、ADR 编号守卫与双产品能力边界检查纳入自动化，降低两端更新包和发布资产错位的风险

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v5.2.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-5.2.0-setup.exe release/latest.yml release/edu-workbench-5.2.0-setup.exe.blockmap \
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
gh release create v5.2.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.2.0" \
  release-cadre/class-cadre-workbench-5.2.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.2.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
