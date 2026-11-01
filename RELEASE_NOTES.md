# 辅导员工作平台 v5.5.0 发布说明

- 版本：5.5.0
- 构建时间：2026/11/2 01:14:45

## 班内同步验收状态
- 预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md）

## 安装包
- 不含模型：edu-workbench-5.5.0-setup.exe（约 222MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-5.5.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；统一包装的机器**继续用统一包更新**（latest-unified.yml → edu-workbench-unified-setup.exe，安装器保留已选角色），独立包装的机器走各自产品更新包。

## 本次变更
- 班干部工作平台新增首次引导：先说明单班工作区、局域网协作和辅导员交接边界，再进入固定班级绑定；支持跳过、进度切换和键盘方向键
- 班级评议总览改为由上而下的长条时间线，最新评议优先展示，并把尚未关联评议的记录集中到可直接处理的后续工作区
- 首页和全部管理型页面统一铺开到 1600px，设置与批量导入页放宽到 1480px，左侧导航随窗口在 208–236px 间调整并保留 64px 折叠态
- 演示数据扩展为辅导员端 8 个班、每班 40 人共 320 名学生，并覆盖全部主要业务类型；班干部端保持当前班 40 人

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、两个固定名安装包和 SHA256SUMS 六项资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v5.5.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-5.5.0-setup.exe release/latest.yml release/edu-workbench-5.5.0-setup.exe.blockmap \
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
gh release create v5.5.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.5.0" \
  release-cadre/class-cadre-workbench-5.5.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.5.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
