# 辅导员工作平台 v2.4.1 发布说明

- 版本：2.4.1
- 构建时间：2026/10/13 17:32:01

## 安装包
- 不含模型：edu-workbench-2.4.1-setup.exe（约 218MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 本版包含 v2.4.0 的全部新功能（AI 读库回答、Qwen3 思考模型、查询能力扩展等），并在其基础上修复了一轮全面代码审查发现的 43 个问题
- 修复工作总结「保存成功」却重启丢失的问题：总结历史现在真正写进本机数据，删除也不会再"复活"
- 界面锁补全：设置页新增「应用锁」卡，随时可开启、修改或关闭 PIN；忘记 PIN 有了明确的自助入口（按锁屏提示操作即可，数据不受任何影响）
- 修复「跳过这个版本」后仍在后台自动下载大安装包的问题；修复模型下载在特殊情况下卡住、永远无法重下的问题
- 试用期能正常使用「自然语言改数据」等全部 AI 能力（此前试用期会被档位误拦，点确认才提示升级）
- AI 回答更准：修复成绩小数（如 78.5）被错误改写、具体日期被扩大成整月两处口径问题；修复硬件检测把磁盘可用空间显示为 0、导致推荐档位偏低的问题
- 安全加固：导出的诊断报告不再包含学生个人信息；导出表格增加公式注入防护；修复意见反馈邮箱在部分情况下发送不了的问题

## 更新源（GitHub Releases）
把 **安装包 + latest.yml + .blockmap** 三样一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.4.1 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/*.exe release/latest.yml release/*.exe.blockmap
```

- 缺 latest.yml → 客户端查不到更新（状态变成 no-source）；
- 缺 .blockmap → 差分下载静默退化成全量下载（215MB，用户白下）；
- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。

## 网页下载链接
- 推广页固定指向 `releases/latest/download/edu-workbench-setup.exe`（本脚本生成的那份固定名副本）—— 永远是最新版。
- 自动更新仍走版本化安装包（`latest.yml` 指向），两者互不干扰。
