# 辅导员工作平台 v2.5.7 发布说明

- 版本：2.5.7
- 构建时间：2026/10/18 22:40:03

## 安装包
- 不含模型：edu-workbench-2.5.7-setup.exe（约 205MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 设置页按「个人与安全 / AI 与模型 / 数据 / 关于本程序」四栏重新收口：常用入口更好找，开发者与版权信息收进「详细信息」，栏目切换与搜索高亮保持原行为
- 批量导入预演新增前五行映射结果：在真正写入之前就能看出姓名、学号、班级等列有没有对错，减少导入后再回滚
- AI 回答的数据依据可以展开查看：能看到参考了哪些记录摘要，但手机号、身份证号、家庭住址仍不会进入依据
- 全局标签与状态色统一，深色模式下同样可辨；所有视图都纳入语义色源码守卫，避免局部颜色漂移
- 空库、演示数据、真实数据三种状态完成一次完整走查：生成、演练、清除与正式使用的路径都保持清晰

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.5.7 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
