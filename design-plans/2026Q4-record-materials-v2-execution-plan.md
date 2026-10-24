# 记录材料 v2：班级评议批次与党团会议

> 分支：`feat/record-materials-v2`  
> 基线：`217bd55`（v1 + 单份完整备份）  
> 本文记录 v2 的实现范围、数据形状和验收口径。

## 目标

v2 只补“事件级材料”的两条真实工作流，不扩班级荣誉（v3），也不做 OCR/AI 读材料：

1. **班级评议批次**：评优/资助一次评议是一个事件，材料挂在批次上，学生记录通过 `roundId` 归属批次。
2. **党团会议记录**：支部/团员会议作为事件记录，材料挂在会议上；党团页增加页内“会议记录”页签。

## 数据模型

### `reviewRounds`

```js
{
  id, module: 'honor' | 'finance',
  className, term, title, reviewDate,
  status: 'draft' | 'reviewed' | 'archived',
  committeeMembers: [{ name, role }],
  notes, scope: 'class',
  createdAt, updatedAt
}
```

- 荣誉/资助记录新增可选 `roundId`。
- 批次材料 ownerType 为 `reviewRound`，分类：评议照片、小组签到/签名、评议记录、公示材料、其他；前三种默认必填。
- 删除批次时关联记录的 `roundId` 清空；批次材料进入当前记录材料回收站（30 天）。

### `partyMeetings`

```js
{
  id, type, title, date, branch, host,
  expectedCount, actualCount, attendeeNames,
  agenda, resolution, notes,
  createdAt, updatedAt
}
```

- 材料 ownerType 为 `partyMeeting`，分类：会议照片、签到表、会议记录、决议/纪要、其他；照片与会议记录默认必填。

## 入口

- 评优/资助班级钻取页增加“评议批次”按钮，打开 `ReviewRoundsDrawer`。
- 批次抽屉内可新建/编辑/删除批次、维护小组成员、上传材料、查看关联学生记录。
- 荣誉/资助编辑弹窗新增“所属评议”下拉框。
- 党团页增加“发展记录 / 会议记录”页内切换；会议记录支持新建、编辑、删除、材料上传。

## 备份与迁移

- schema 升到 **v6**；`SCHEMA_MIGRATIONS[5]` 只补空数组，不改旧数据。
- `reviewRounds` / `partyMeetings` 进入 `BACKUP_COLLECTIONS`、store snapshot、启动装载、演示数据清理清单。
- 完整 ZIP 备份通过 `backup.json` 自动包含两个新集合，不需要新增文件目录。

## 验收

- `npm run verify`：416 文件 / 5763 测试（19 skipped）。
- `npm run test:e2e`：31 条（含 v2 党团会议重启保留）。
- `npm run visual:check`：140 张快照。
- `npm run smoke`：两次启动通过。
- 单测新增：`tests/reviewRounds.test.js`、`tests/components/reviewRoundsDrawer.test.js`。
- E2E 新增：`tests/e2e/v2-meetings.e2e.ts`。

## v3 以后

- 班级荣誉 `honor.subjectType` / `className`；
- 评议批次模板、批量关联、公示导出；
- 党团会议模板、参会学生选择器、会议纪要导出。
