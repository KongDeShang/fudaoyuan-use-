# 辅导员工作平台 v3.1.1 发布说明

- 版本：3.1.1
- 构建时间：2026/10/24 14:18:55

## 安装包
- 不含模型：edu-workbench-3.1.1-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 侧栏设置入口收进左下角齿轮，侧栏切换增加滑动选中指示；设置仍可用 Ctrl+K 或深链打开
- 谈心谈话把「按班级浏览」移到「优先跟进」上方，并压成一行横向班级条
- 成绩排名表高度跟随窗口大小，不再固定为 560 像素
- 反馈合并问题与建议，可附最多 5 张截图；设置页与错误反馈弹窗共用同一截图入口，截图随反馈包导出
- 移除顶栏通知铃铛和通知弹层；预警在首页工作台查看，数据体检在设置-数据查看，采集失败在信息采集页查看
- 不改变现有业务字段和数据口径，升级后原数据继续可用

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v3.1.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-3.1.1-setup.exe release/latest.yml release/edu-workbench-3.1.1-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/SHA256SUMS.txt
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（约 204MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
