# 辅导员工作平台 v4.0.0 发布说明

- 版本：4.0.0
- 构建时间：2026/10/27 03:22:52

## 安装包
- 不含模型：edu-workbench-4.0.0-setup.exe（约 207MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-4.0.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 班内局域网增量同步：配对码加设备会话，同班设备自动发现、增量推送，冲突按字段人工裁定，班长节点为班内权威
- 班委端建班引导补全本机身份：姓名、学号、班级职务与班长主节点，侧栏问候与锁屏称呼按端区分
- 预警引擎深度增强：缺勤按天不按条，每条预警给出归因，新增时序与组合预警，并按强度排序建议动作
- 新增班级画像：趋势看板与预警共用同一份计算结果，看板数字与结构化查询一致
- AI 语义检索：政策与帮助语料可检索，回答的每个数字都有出处，嵌入模型随安装包、检索按效果开关
- 附件按 SHA256 去重传输，班级交接支持逐条勾选，辅导员可主动下发名单与审核结果
- 学生照片与主数据分离，完整备份与导出改为流式打包，长列表统一按需渲染，降低内存与写入放大
- 考勤口径统一为「缺勤占比」，新增双产品边界门禁、推广页版本校验与性能基准进 CI

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v4.0.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-4.0.0-setup.exe release/latest.yml release/edu-workbench-4.0.0-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/SHA256SUMS.txt
```

- 缺最新版本的 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（约 207MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 班委端更新源（独立，不合并）
把班委端安装包同样上传到 KongDeShang/fudaoyuan-cadre-releases 的 Release（存量班委端安装靠它更新）：

```
gh release create v4.0.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v4.0.0" \
  release-cadre/class-cadre-workbench-4.0.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-4.0.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
