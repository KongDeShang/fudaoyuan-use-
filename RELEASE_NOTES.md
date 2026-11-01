# 辅导员工作平台 v5.4.0 发布说明

- 版本：5.4.0
- 构建时间：2026/11/1 22:31:30

## 班内同步验收状态
- 预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md）

## 安装包
- 不含模型：edu-workbench-5.4.0-setup.exe（约 222MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 统一包（首次安装）
- 统一包：`release-unified/edu-workbench-5.4.0-setup.exe`（品牌「教育工作台」，安装时选角色）。
- 首次安装用统一包；统一包装的机器**继续用统一包更新**（latest-unified.yml → edu-workbench-unified-setup.exe，安装器保留已选角色），独立包装的机器走各自产品更新包。

## 本次变更
- 班干部端学生列表、搜索、统计和导出统一锁定当前绑定班，导入时明确跳过其他班级的行，避免单班工作区混入跨班数据
- 班干部端点击学生进入独立档案页，支持刷新、深链和前进后退；辅导员端继续使用原有档案抽屉
- 学生、处分、重点学生等列表在班干部端改为紧凑视图，隐藏重复班级列、班级层级和旧视图残留
- 班级评议、资助与心理摸排统一为横向时间线，点击节点直接查看对应批次或周期结果
- 评优榜样支持自定义荣誉类型和活动获奖，评议关联改为选填；历史记录与旧备份保持兼容
- 心理摸排只统计当前班，移除跨班覆盖率图，并默认定位最近摸排周期
- 恢复班干部端授权状态、档位与激活码入口，激活码继续按产品身份隔离
- 侧栏班干部身份改为「班级 · 职务」，示例空态使用「示例同学」，不再显示重复的当前班管理提示

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、两个固定名安装包和 SHA256SUMS 六项资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v5.4.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-5.4.0-setup.exe release/latest.yml release/edu-workbench-5.4.0-setup.exe.blockmap \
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
gh release create v5.4.0-cadre --repo KongDeShang/fudaoyuan-cadre-releases --title "班干部工作平台 v5.4.0" \
  release-cadre/class-cadre-workbench-5.4.0-setup.exe release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-5.4.0-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt
```

## 网页下载链接
- 推广页「下载统一安装包」固定指向 `releases/latest/download/edu-workbench-unified-setup.exe`（本脚本生成的统一包固定名副本）—— 永远是最新版。
- 辅导员更新包固定名副本 `edu-workbench-setup.exe` 仍保留，供存量辅导员的下载入口使用。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
