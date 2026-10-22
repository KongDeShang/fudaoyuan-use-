# 辅导员工作平台 v2.14.0 发布说明

- 版本：2.14.0
- 构建时间：2026/10/22 13:25:25

## 安装包
- 不含模型：edu-workbench-2.14.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 全局视觉换新：冷蓝灰画布、深海蓝品牌色、暖白纸感表面，统一页面宽度、圆角、边界、阴影和字阶
- 侧栏、顶栏和工作区重新收口：导航点击与悬停不再位移，分组、选中态和用户信息更稳定
- 首页改为“今天先做什么”的工作面；首次使用只保留一条主路径，班级入口最多展示 4 个紧凑项
- 设置页改为单列五分区，班级与学期可折叠；关于本程序统一收纳版本、开发者、更新、反馈和诊断
- 学生档案改为紧凑班级导航 + 名单/卡片；工作任务使用圆润月历与当天议程；成绩视图统一左侧班级导航
- 批量导入首屏收敛为推荐入口与全部类型，常用导入不再被 28 张同权重卡片淹没
- AI 助手改为纯色宽屏工作区、圆润整块回答气泡和单一输入框；证据与过程默认收起，复制等操作只在需要时出现
- 深浅色对比度和 8 个核心页面可访问性完成修复；新增 1024–2560 五档宽度与 125%/150% 缩放回归

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.14.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.14.0-setup.exe release/latest.yml release/edu-workbench-2.14.0-setup.exe.blockmap \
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
