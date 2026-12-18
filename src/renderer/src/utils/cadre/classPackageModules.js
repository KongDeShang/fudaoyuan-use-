/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * `.ewclass` 可交接模块清单（渲染层唯一出处）。
 *
 * M-10：导出界面的模块清单必须与主进程 `src/main/cadre/classPackage.js` 的
 * `ALLOWED_MODULES` 一致，否则「能导出的模块」会长期小于「协议允许的模块」。
 * 两份清单的一致性由 `tests/classPackageModules.test.js` 守住（比谁忘了同步）。
 */
export const CLASS_PACKAGE_MODULES = [
  'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
  'warnhelp', 'courses', 'scores', 'zongce', 'timetable', 'finance', 'honor',
  'comp', 'comp_awards', 'comp_works', 'party', 'org', 'focus', 'psych', 'meeting',
  'safety', 'tasks', 'talks', 'node', 'graduate', 'alumni', 'workSummaries',
  'reviewRounds'
]

/**
 * M-11：导出时必须口令加密的模块。这些内容一旦以明文进 U 盘/微信文件，
 * 等于把整班隐私交出去 —— 加密范围按「内容敏感度」定，不按模块名好不好看定。
 */
export const CLASS_PACKAGE_SENSITIVE_MODULES = [
  'psych', 'talks', 'warnhelp', 'finance', 'discipline', 'pcontact'
]

/** 模块中文名（导出/导入两处共用，避免各写一份）。 */
export const CLASS_PACKAGE_MODULE_LABELS = {
  students: '学生档案',
  attendance: '考勤',
  dorm: '宿舍',
  leave: '假期动向',
  pcontact: '家长联系',
  stay: '校外住宿',
  discipline: '处分',
  warnhelp: '学业预警',
  courses: '课程',
  scores: '成绩',
  zongce: '综测',
  timetable: '课表',
  finance: '家庭困难',
  honor: '评优',
  comp: '科创',
  comp_awards: '科创获奖',
  comp_works: '科创作品',
  party: '党团',
  org: '班团组织',
  focus: '重点学生',
  psych: '心理摸排',
  meeting: '主题班会',
  safety: '安全事件',
  tasks: '工作任务',
  talks: '谈心谈话',
  node: '班级画像',
  graduate: '毕业生就业',
  alumni: '往届毕业生',
  workSummaries: '工作总结',
  reviewRounds: '班级评议'
}
