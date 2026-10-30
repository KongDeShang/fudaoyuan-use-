# 2026-10-30 · v5.3.0 正式发布产物

- 代码基线：`acde64fcb1918909b71842f67011afca131efa71`
- 源码标签：`v5.3.0`
- 版本：`5.3.0`
- Electron：`44.10.0`
- 构建日期：2026-10-30
- 结论：两个 GitHub Release 均为公开、非草稿、非预发布，并分别成为对应发布仓的 Latest。

## 发布地址

- 辅导员 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v5.3.0
- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v5.3.0-cadre
- 落地页统一包直链：https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/edu-workbench-unified-setup.exe

## 产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-5.3.0-setup.exe` | 232,224,754 | `21e636e2ef8e6b0d6d27926242c1f8cbdb5057f9e2692c26f094a35e13ee1783` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-5.3.0-setup.exe` | 232,217,683 | `807c5797d77da74eddced551883cfec98f7ae0c359885b88e87de18f7546fbf7` |
| 统一安装包 | `release-unified/edu-workbench-5.3.0-setup.exe` | 232,224,047 | `36f63836d66e8f33e590efbbdfe347913355cf78084e83974731235c0ae5be6b` |

## 门禁与复核

- 全量单测：6402 通过 / 5 跳过；
- E2E：41 / 41 通过；
- 视觉回归：140 / 140 通过；
- 覆盖率棘轮：lines 92.67% / statements 92.73% / functions 84% / branches 81.05%；
- AI 辅导员门禁：单轮路由、失败原因、多轮脚本均为 100%；
- AI 单轮基线：133 / 133，数字正确率 100%；
- UX 与存储基准：通过；
- 生产依赖审计：0 vulnerabilities；
- 授权密钥配对：通过；
- 辅导员端、班干部端包的逐字节与更新源校验：通过；
- `check-release-assets.mjs`：版本、文件名、size、sha512、SHA256SUMS、固定名副本全部一致；
- 辅导员端、班干部端 Electron 冒烟：通过；
- 三个 GitHub 固定名下载直链：HTTP 200；
- 两端远端 `latest.yml`：均指向 5.3.0。

## 发布后仍需补证

- 干净 Windows 10/11 机器安装统一包并分别选择两个角色；
- 旧 5.2.0 实机触发两端自动更新；
- 真实双机同步 25 场景签字；
- 下载本地模型后验证恢复出厂与主动卸载无模型残留；
- SmartScreen 未知发布者引导确认与截图留档；
- 4B/8B 真实模型与人工盲测。

这些项目不改变 5.3.0 已发布事实，但仍是后续补证与体验复盘范围；同步能力继续按“预览”标注。
