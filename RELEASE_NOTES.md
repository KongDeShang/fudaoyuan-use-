# 辅导员工作平台 v5.3.1 发布说明

- 版本：5.3.1
- 构建时间：2026/10/30 22:33:30

## 班内同步验收状态
- 预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md）

## 安装包
- 不含模型：edu-workbench-5.3.1-setup.exe（约 222MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-5.3.1-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；统一包装的机器**继续用统一包更新**（latest-unified.yml → edu-workbench-unified-setup.exe，安装器保留已选角色），独立包装的机器走各自产品更新包。

## 本次变更
- 修复统一安装包装的班委端在应用内更新时下载辅导员安装包、装完变成辅导员工作平台的问题；统一包装的机器现在用统一包更新，并保留已选角色
- 修复班委端更新/重装后桌面出现辅导员工作平台快捷方式的问题；统一包按真实角色重建快捷方式，独立包清理另一角色的残留入口
- 更新源按「安装形态 × 角色」路由：统一包走 latest-unified，独立班委端走班委仓库，独立辅导员走辅导员仓库，自建更新源优先级不变
- 安装器新增跨产品覆盖拦截：辅导员包不能覆盖班委版、独立包不能覆盖统一包装的机器
- 安装器与更新器双重防降级：旧版本安装包不能覆盖新版本，更新源给旧版本时拒绝下载安装

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、两个固定名安装包和 SHA256SUMS 六项资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v5.3.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-5.3.1-setup.exe release/latest.yml release/edu-workbench-5.3.1-setup.exe.blockmap \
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
gh release create v5.3.1-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.3.1" \
  release-cadre/class-cadre-workbench-5.3.1-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.3.1-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
