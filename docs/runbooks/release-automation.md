# 发布自动化（O8）

## 触发

- push tag `v*`：构建 Windows 安装包并发布到 `KongDeShang/fudaoyuan-releases`；
- workflow_dispatch：默认 `dry_run=true`，只构建并上传 workflow artifact，不创建 Release；
- 发布失败不会删除旧 Release。

## 前置

1. 源码仓 secret `RELEASE_TOKEN`：对发布仓有 `repo` 权限的 PAT；
2. 版本号已写入 `package.json` / `CHANGELOG.md` / `scripts/release-changes.js`；
3. tag 指向已提交的版本提交（工作区不要带未提交改动）。

没有 `RELEASE_TOKEN` 时：

- build job 仍会产出 5 个资产；
- publish job 打印 warning 后跳过；
- 由维护者按 `RELEASE_GUIDE.md` 手动 `gh release create`。

## 本地 dry-run

```bash
RELEASE_SKIP_TAG=1 npm run release
```

会构建并生成 `release/latest.yml`、`SHA256SUMS.txt`、`RELEASE_NOTES.md`，但**不打 tag**。
检查 5 个资产后再手动发布。

## 回滚

- 不删除任何旧 Release；
- 如果自动发布资产不全，先补传缺失资产，再排查 workflow；
- 不对已发布 tag 重新打 tag，除非确认只是文档提交（参考 M3 发布记录）。
