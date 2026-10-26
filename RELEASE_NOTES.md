# 辅导员工作平台 v4.1.0 发布说明

- 版本：4.1.0
- 构建时间：2026/10/27 04:23:43

## 安装包
- 不含模型：edu-workbench-4.1.0-setup.exe（约 207MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-4.1.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 班委端单班体验收口：开机动画与称呼按端区分，考勤、课表、宿舍、谈话均按单班口径展示
- 班内局域网同步载荷加密（AES-256-GCM），谈话、心理、处分等原文不再明文跨设备传输
- 学生照片存储迁到 IndexedDB，突破 5MB 配额限制；落地页「下载统一安装包」直连统一包
- 新增班委端单班业务词门禁，AI 单轮对话评测纳入 CI 常态化回归

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v4.1.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-4.1.0-setup.exe release/latest.yml release/edu-workbench-4.1.0-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/edu-workbench-unified-setup.exe release/SHA256SUMS.txt
```

- 缺最新版本的 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（约 207MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 班委端更新源（独立，不合并）
把班委端安装包同样上传到 KongDeShang/fudaoyuan-cadre-releases 的 Release（存量班委端安装靠它更新）：

```
gh release create v4.1.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v4.1.0" \
  release-cadre/class-cadre-workbench-4.1.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-4.1.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
