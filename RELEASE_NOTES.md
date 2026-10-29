# 辅导员工作平台 v5.0.0 发布说明

- 版本：5.0.0
- 构建时间：2026/10/29 12:34:16

## 安装包
- 不含模型：edu-workbench-5.0.0-setup.exe（约 221MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-5.0.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 班内协作附件传输升级：加密分块、断点续传、内容寻址去重，多个小附件批量传输，失败自动回退逐文件续传
- 离开班内协作页后仍会在后台接收记录与附件，并按真实字节显示总进度、速度和预计时间
- 附件传输增加四档灰度开关，默认预览模式；关闭后自动回退旧链路，旧附件与旧交接包继续可读
- 备份安全收口：锁定态不再自动备份，恢复时对缺少敏感记录的旧备份给出提示，完整备份清单声明是否携带加密凭据
- 本地模型提示词按 token 预算保留头尾，模型状态显示实际上下文大小与 GPU offload 层数
- 政策与帮助检索更换为 MiniSearch；专业成绩排名改为虚拟滚动，大数据量下更流畅
- 演示模式下的电话、身份证等敏感字段在进入 AI 前先脱敏；安装包只保留中文语言包，体积更小

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v5.0.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-5.0.0-setup.exe release/latest.yml release/edu-workbench-5.0.0-setup.exe.blockmap \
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
gh release create v5.0.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.0.0" \
  release-cadre/class-cadre-workbench-5.0.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.0.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
