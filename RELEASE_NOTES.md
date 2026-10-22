# 辅导员工作平台 v2.13.8 发布说明

- 版本：2.13.8
- 构建时间：2026/10/22 10:48:40

## 安装包
- 不含模型：edu-workbench-2.13.8-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 批量导入不再占侧栏：首次引导、首页、学生页导入、命令面板和顶栏更多仍可进入，学生空态直接打开导入
- 首页空库把演示数据收成文字链，隐藏全 0 统计和四块空面板；有数据后再恢复工作台
- AI 回答首行不再加粗；失败文案改成缺什么问什么，不再出现“没太听懂”“换个说法”“下一步：换个问法”
- 学生、成绩、谈话统一页头与工具栏：搜索、筛选、主操作、导入、更多在固定位置；导入统一走同一个入口

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.8 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.8-setup.exe release/latest.yml release/edu-workbench-2.13.8-setup.exe.blockmap \
  release/edu-workbench-setup.exe release/SHA256SUMS.txt
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- 缺固定名安装包 → 落地页“始终下载最新”链接 404；
- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
