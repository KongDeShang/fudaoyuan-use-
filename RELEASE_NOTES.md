# 辅导员工作平台 v2.5.1 发布说明

- 版本：2.5.1
- 构建时间：2026/10/18 11:36:52

## 安装包
- 不含模型：edu-workbench-2.5.1-setup.exe（约 205MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 小窗口也能完整使用：窗口较窄时侧边栏收成抽屉，顶栏出现菜单按钮，点遮罩、按 Esc 或选完页面都会自动收起
- 首次打开 AI 助手、命令面板、学生档案时不再出现空白：补上加载中提示、失败重试和重复点击保护
- 键盘与读屏更顺：设置页身份卡按回车不再展开两次，侧栏分组和启动加载状态对读屏更清楚
- 命令面板升级：读屏能读出当前选中第几项，搜到谈话记录点进去会直接带关键词定位，示例数据统一改叫演示数据
- 首页的「生成演示数据」只在还没有学生数据时出现，避免误清空真实名单
- 命令面板在窄屏下自动留出边距，不再顶到屏幕边缘

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.5.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
