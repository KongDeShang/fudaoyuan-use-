# 记录材料 v3：班级荣誉

> 分支：`feat/record-materials-v3`  
> 基线：`3797cc3`（v2 评议批次 + 党团会议）

## 目标

把“优秀班集体 / 先进班级”等**班级集体荣誉**真正登记进评优模块，而不是只能存成个人荣誉。

## 数据模型

沿用 `honor` 集合，新增两个字段：

```js
{
  subjectType: 'personal' | 'class',
  className: '计算机1班' // subjectType === 'class' 时必填
}
```

- 旧荣誉没有 `subjectType`，v6→v7 迁移统一补 `personal`。
- 班级荣誉没有 `studentName`，不进入学生个人时间线、学生画像、个人荣誉统计。
- 材料仍用 `ownerType: 'honor'`，挂在班级荣誉记录本身，不复制到学生。

## UI

- 评优页工具栏增加“班级荣誉（N）”入口，打开 `ClassHonorsDrawer`。
- 班级荣誉抽屉：
  - 按班级、荣誉类型、级别、日期、学期、颁发单位维护；
  - 支持优秀班集体/先进班级/文明班级/优良学风班等；
  - 上传班级荣誉材料；
  - 删除时材料进入记录回收站。
- 个人荣誉流程保持不变；个人时间线和分组明确排除 `subjectType === 'class'`。

## 备份与迁移

- schema 升到 **v7**；`SCHEMA_MIGRATIONS[6]` 只给旧荣誉补 `subjectType=personal`。
- 不新增集合，完整 ZIP 备份自动包含班级荣誉和材料。

## 验收

- `npm run verify`：417 文件 / 5765 测试（19 skipped）。
- `npm run test:e2e`：31 条通过。
- `npm run visual:check`：140 张快照一致。
- 新增单测：`tests/components/classHonorsDrawer.test.js`、v6→v7 迁移断言。

## 边界

- v3 不把班级荣誉自动关联到评议批次；
- 不做班级荣誉导入模板（先手动登记）；
- 不把班级荣誉材料复制到学生个人材料。
