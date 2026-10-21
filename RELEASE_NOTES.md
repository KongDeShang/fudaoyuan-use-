# 辅导员工作平台 v2.13.0 发布说明

- 版本：2.13.0
- 构建时间：2026/10/21 22:01:32

## 安装包
- 不含模型：edu-workbench-2.13.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 设置页支持折叠、搜索自动展开与错误保持可见；新增应用内使用指南，首次导入、记谈话、备份、下载模型和 AI 提问都能从顶栏直接打开
- 数据存储改为按集合分别写入，只更新变化的集合；保留旧版整库副本，升级失败可回滚，3000 / 10000 条大样本和写入失败路径已覆盖
- 学生关联统一使用 studentId：编辑、导入、批量录入和 AI 写工具都会带唯一 ID；同名同姓时必须按学生选择，不再默认取第一个
- 批量录入会记录每位学生各自的 ID，同名同姓也能准确分开；数据体检继续提供缺 ID、重名和无主记录的回填与定位入口
- AI 助手底层拆成可独立测试的 headless 核心，规则问答、查询、写确认和会话续写行为保持不变
- 视觉回归基线扩到 30 个页面，覆盖常规与宽屏、浅色与深色；Windows 核心 E2E 和安装包构建已接入持续集成
- 修复 Windows 路径在跨平台测试环境下的识别差异，备份目录与附件读取对反斜杠路径更稳健

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.13.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.13.0-setup.exe release/latest.yml release/edu-workbench-2.13.0-setup.exe.blockmap \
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
