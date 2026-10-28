# 辅导员工作平台 v4.2.1 发布说明

- 版本：4.2.1
- 构建时间：2026/10/28 13:32:54

## 安装包
- 不含模型：edu-workbench-4.2.1-setup.exe（约 230MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-4.2.1-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 班内协作正式打通：普通班委凭 6 位配对码加入班长班级，同步历史落盘保存，新设备加入可补齐全部历史，离开同步页后对端推送不再超时
- 班级交接包的材料附件真正随包往返：按哈希逐字节核对、导入时去重落回附件库；导入建议删除只针对包内模块，成绩、综测等未带模块不再被误删
- 同步会话与冲突快照加密落盘；配对码连续输错自动锁定；一个班只允许一个班长节点
- AI 多轮对话修复收尾语与代词指代：评测多轮 340/340，数字正确率与回答出处率纳入发布门禁
- 演示数据补齐毕业就业、校友、政策、信息采集、工作总结、评议与党团会议；班委演示班禁止同步、仍可用 Excel 导出
- 批量登记支持整批撤销；成绩页签懒加载、设置分区按需挂载，名单页动态聚合只算当前页
- 班委端移除「按班级」视图，考勤异常热力图单遍计算，顶栏新增班内同步状态入口
- 首页关键指标两端常驻四卡，空态一律给出下一步动作，备份超期与失败在首页提醒

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v4.2.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-4.2.1-setup.exe release/latest.yml release/edu-workbench-4.2.1-setup.exe.blockmap \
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
gh release create v4.2.1-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v4.2.1" \
  release-cadre/class-cadre-workbench-4.2.1-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-4.2.1-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
