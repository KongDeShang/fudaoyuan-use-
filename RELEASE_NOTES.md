# 辅导员工作平台 v2.3.0 发布说明

- 版本：2.3.0
- 构建时间：2026/10/11 21:18:16

## 安装包
- 不含模型：edu-workbench-2.3.0-setup.exe（约 248MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 产品更名：『教育工作台』正式改名为『辅导员工作平台』—— 界面、开机动画、安装包与快捷方式全部同步（英文标识 edu-workbench 与仓库、更新源不变，旧链接不断）
- 全新开机动画与炫酷图标：冷启动 / 热启动两种节奏，动画可在设置里关闭
- 界面锁：设置 4-6 位 PIN，软件重开后先过锁屏，离开电脑也不怕别人动数据
- 首次引导：装好后有向导带你认一遍软件，并推荐下载哪一档本地模型
- 授权防破解：激活码支持吊销名单，失效的档位会自动降级并给出提示
- 版权保护：全量代码打上开发者信息（石家庄铁道大学 · 机械工程学院 · 孔德尚），设置页产品详情可查
- 首页改版：『今日概览』→『工作台』，玻璃拟态 AI 主视觉，去掉繁琐的 KPI 与图表，更简约高级
- AI 对话面板升级：高度随内容自适应、自动滚到最新、支持回滚到任意一轮、会话内搜索、一键导出对话
- 入口调整：侧边栏撤掉「AI 助手」菜单，右下角悬浮球常驻，随时唤起
- AI 问答增强：本机记忆让 AI 记住常问的班级与关注的学生；回答过程可见，能看 AI 每一步在做什么
- 修复：批量导入学生 ID 碰撞、获奖标签读错、下载本地模型后识别不到、档位对比还显示旧版等问题

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.3.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
