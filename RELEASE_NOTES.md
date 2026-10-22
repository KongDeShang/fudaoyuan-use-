# 辅导员工作平台 v2.14.8 发布说明

- 版本：2.14.8
- 构建时间：2026/10/22 20:27:44

## 安装包
- 不含模型：edu-workbench-2.14.8-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- AI 回答长度/表达密度标注保存后立即生效，并给 5 秒撤销；设置搜索显示“分区 › 设置项”
- 导入中心显示最近导入与撤销入口；结果页可导出跳过行 CSV；对列页缺必填列时阻止预演
- 28 类导入模板全部跑通“下发 → 解析 → 对列”契约，网络卡标题去掉最后一个 emoji

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.14.8 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.14.8-setup.exe release/latest.yml release/edu-workbench-2.14.8-setup.exe.blockmap \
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
