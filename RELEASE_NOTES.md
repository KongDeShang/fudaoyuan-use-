# 辅导员工作平台 v2.12.0 发布说明

- 版本：2.12.0
- 构建时间：2026/10/20 23:05:22

## 安装包
- 不含模型：edu-workbench-2.12.0-setup.exe（约 204MB）
- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到
  `%APPDATA%\edu-workbench\models\<档位>\` 手动安装（目录名是 package.json 的 name）。

## 本次变更
- 授权码和 30 天试用进入到期前 7 天后，主界面顶部会提醒剩余天数；关闭后当天不再打扰，跨天或续期后自动重新出现
- 永久授权不会显示到期提醒，已过期或已吊销授权仍按原有降级提示处理；试用到期提示不再与弹窗重复
- 班级档案包升级为完整记录包：成绩、考勤与离校、荣誉、谈话、处分、资助、心理七类记录默认全部导出
- 记录类别可逐项勾选；身份证号、家庭住址、家长联系方式仍由“敏感内容”开关单独控制
- 档案记录优先按学生 ID 和学号关联本班，同名歧义、其他班和无法确认归属的数据不会混入；表尾单独列出本班未匹配学生
- 每张记录表最多导出 10000 行，超出会截断并在说明文件中注明；Excel 内容强制按文本写入，防止公式注入

## 更新源（GitHub Releases）
把版本化安装包、blockmap、latest.yml、固定名安装包和 SHA256SUMS 五个资产一起上传到 KongDeShang/fudaoyuan-releases 的 Release：

```
gh release create v2.12.0 --repo KongDeShang/fudaoyuan-releases --notes-file RELEASE_NOTES.md \
  release/edu-workbench-2.12.0-setup.exe release/latest.yml release/edu-workbench-2.12.0-setup.exe.blockmap \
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
