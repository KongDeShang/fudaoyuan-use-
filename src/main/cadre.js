/* ==================================================
 * 本地班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

// 独立主进程入口只负责固定产品形态；共享主进程实现仍只有 src/main/index.js 一份。
process.env.EDU_APP_EDITION = 'cadre'
require('./index')
