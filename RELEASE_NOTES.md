# 辅导员工作平台 v4.2.2 发布说明

- 版本：4.2.2
- 构建时间：2026/10/28 20:14:21

## 安装包
- 不含模型：edu-workbench-4.2.2-setup.exe（约 230MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-4.2.2-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；装后自动更新走各自产品更新包（辅导员/班干部），不再走统一包。

## 本次变更
- 班委端菜单收敛为「班内协作」一页：成员与设备、加入码、同步状态、连接自检一处完成，交接导出收成页内图标入口
- 协作全程口语化：班长电脑、班委电脑、同步进度、已连接的设备、有出入的记录、6 位加入码——不再出现中枢、节点、游标等词
- 加入码单次使用、连续输错自动锁定；本机地址自动选取并展示在绑定班级页与协作页（同一 WiFi 下）
- 加入后自动同步、失败自动重试并给出下一步；空态按班长/班委身份给三步指引，右上角常驻「怎么用」
- 班委端首次引导四步：认识你 → 导入本班名单 / 生成本班演示（40 人）/ 加入班长班级 → 首页一屏看懂 → AI 可选
- 界面不再出现「演示班/真实班」字样；演示管理卡两端同口径（首次空态可见，导入真实数据后隐藏）；成绩页与班团组织班委端只保留单班级维度
- 班委端恢复「恢复出厂设置」入口；记录详情显示最后修改人与时间，同步来的改动标注原作者

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v4.2.2 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-4.2.2-setup.exe release/latest.yml release/edu-workbench-4.2.2-setup.exe.blockmap \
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
gh release create v4.2.2-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v4.2.2" \
  release-cadre/class-cadre-workbench-4.2.2-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-4.2.2-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
