/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

// 独立主进程入口只负责固定产品形态；共享主进程实现仍只有 src/main/index.js 一份。
//
// 两个变量缺一不可（见 main/edition.js 的文件头）：
//   `EDU_APP_EDITION`        —— 开发/CI 的构建期身份，也是这个入口的唯一身份来源；
//   `EDU_APP_EDITION_LOCKED` —— 声明"上面那行是本进程自己写的"。打包后主进程只在
//   看到这个标记时才认环境变量，否则一律以安装目录的 edition.json 为准。
// 这样外部用 `set EDU_APP_EDITION=counselor` 启动班委包时，翻面不会发生。
process.env.EDU_APP_EDITION = 'cadre'
process.env.EDU_APP_EDITION_LOCKED = '1'
require('./index')
