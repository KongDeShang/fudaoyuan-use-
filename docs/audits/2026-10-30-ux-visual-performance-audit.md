# A6 UX、视觉、无障碍与性能测评报告

- 日期：2026-10-30
- 基线：v5.1.0 / 当前 master
- 状态：自动化完成，真实用户走查待外部
- 对应任务：A6-1～A6-5

## 1. 视觉回归

命令：

```text
npm run visual:check
```

结果：

- 140 张快照与基线一致；
- 覆盖双端、浅/深色、1366/1920 等已有基线；
- 通过。

说明：

- 视觉快照证明“没有未解释的视觉变化”；
- 不证明“设计一定好看”，也不替代真实用户判断。

## 2. 响应式与无障碍

已有并通过：

- `a11y.e2e.ts`：辅导员端 8 个核心页 + 班委端核心面板，无 critical/serious；
- `responsive-layout.e2e.ts`：五档桌面宽度与 125%/150%；
- `axePageScan.test.js`：16 个核心页面；
- 键盘、焦点、aria 和主题 token 静态守卫；
- 41 条 E2E 中首启、设置、导入、学生、成绩、班委界面均通过。

`visual:check` 与 `test:e2e` 均无失败。

## 3. UX 任务证据

自动化任务覆盖：

- 首启引导；
- 创建单班；
- 导入学生；
- AI 查询；
- 成绩排名；
- 附件上传；
- 设置搜索；
- 恢复出厂；
- 备份恢复；
- 学生改名级联；
- 谈话、待办和撤销；
- 班委单班界面；
- 课表范围锁定；
- 同步协作基础入口。

未完成：

- 真实用户独立任务走查；
- 首次使用成功率、平均完成时间、误解文案统计；
- 真实用户对视觉质感的评分。

已登记 I-020（blocked-external）。

## 4. 性能基准

### UX 基准

命令：

```text
npm run bench:ux
```

数据规模：300 学生 / 8 班 / 7,400 记录。

| 场景 | Median | P95 | 相对基线 |
|---|---:|---:|---:|
| fixture build | 3.4 ms | 4.74 ms | -4.8% |
| student search + class filter | 0 ms | 0.01 ms | -100% |
| profile record aggregation | 0.02 ms | 0.03 ms | -50% |
| managed classes | 0.01 ms | 0.02 ms | -50% |
| alert context | 6.1 ms | 8.98 ms | -16.3% |
| 300-row import preview | 1.01 ms | 1.67 ms | -14.4% |
| backup serialization | 4.78 ms | 6.22 ms | +7.9% |

结论：

- 6/7 场景较基线改善；
- backup serialization +7.9%，但在门禁允许范围内；
- 没有出现超 10% 的回归。

### 存储基准

命令：

```text
npm run bench:data
```

结果：

- 10,000 records / 300 students；
- fullSave 6.7 ms；
- dirtySave 6.5 ms；
- load 6.4 ms；
- heapUsed 67.3 MB；
- 在基线 120% 以内。

## 5. 发现

- 没有新的视觉回归；
- 没有新的 a11y critical/serious；
- 关键路径 E2E 全绿；
- 性能没有明显退化；
- 真实用户走查和视觉主观评分仍缺失。

## 6. A6 结论

自动化 UX/视觉/性能层面通过，状态为 **E2/E3**。

不能据此宣布“用户一定觉得好用”，因为：

- 没有真实首次使用观察；
- 没有真实用户对同步状态的判断测试；
- 没有长文本、AI 自然度和视觉质感的人类盲评。

下一步进入 A7 安全、恢复与发布专项。

