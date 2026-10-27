# 辅导员工作平台 v4.2.0 发布说明

- 版本：4.2.0
- 构建时间：2026/10/28 00:15:32

## 安装包
- 不含模型：edu-workbench-4.2.0-setup.exe（约 230MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-4.2.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 班内同步大附件改为分块断点续传：中断后从断点接着下载，下完校验一致性，不再把整份塞进一次传输
- 崩溃报告与诊断包补齐提交号、Chrome 版本与运行环境，并给出人话摘要，问题更容易定位到版本与调用点
- 花名册与班级档案包的学生排序统一为「学号自然序、缺学号垫底」，与档案列表保持一致
- 全量 TypeScript 严格类型检查清零，并修复完整备份恢复流程的两条自测用例

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v4.2.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-4.2.0-setup.exe release/latest.yml release/edu-workbench-4.2.0-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/edu-workbench-unified-setup.exe release/SHA256SUMS.txt
```

- 缺最新版本的 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（约 230MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 班委端更新源（独立，不合并）
把班委端安装包同样上传到 KongDeShang/fudaoyuan-cadre-releases 的 Release（存量班委端安装靠它更新）：

```
gh release create v4.2.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v4.2.0" \
  release-cadre/class-cadre-workbench-4.2.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-4.2.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
