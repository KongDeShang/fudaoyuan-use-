# 辅导员工作平台 v3.6.0 发布说明

- 版本：3.6.0
- 构建时间：2026/10/26 20:25:14

## 安装包
- 不含模型：edu-workbench-3.6.0-setup.exe（约 207MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 一个安装包、安装时选角色：向导里选「辅导员工作平台」或「班干部工作平台」，装后各自独立数据目录与更新源
- 新增「班级评议」总览页：按评议/按班级双视图、未归入评议记录一目了然、批次材料缺项提示
- 荣誉、奖助、竞赛获奖与成果、党团、班会新增「详情」入口：字段、材料、所属评议、学生时间线一处看全
- 荣誉与奖助详情可直接跳到所属评议批次；评议批次可关联本班记录，删除批次自动解除关联
- 班级交接包（.ewclass）白名单加入评议批次，评议数据可随班交接
- 档位收敛为两档（基础版/标准版）：原专业版/旗舰版/团队版激活码自动归一化为标准版，功能不减
- 新增隐私政策弹窗（设置-关于），说明本地存储位置、联网点与数据权利
- 新增数据存储十万级基准与写入层属性测试（fast-check），存储与审计不变量持续钉住
- Windows 安装包支持测试证书签名（正式证书发布前过渡），自托管 CI 不再依赖 GitHub Actions 计费

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v3.6.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-3.6.0-setup.exe release/latest.yml release/edu-workbench-3.6.0-setup.exe.blockmap \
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
gh release create v3.6.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v3.6.0" \
  release-cadre/class-cadre-workbench-3.6.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-3.6.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
