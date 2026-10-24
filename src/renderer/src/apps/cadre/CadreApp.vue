/* ==================================================
 * 本地班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="cadre-app">
    <header class="cadre-app__header">
      <div>
        <div class="cadre-app__eyebrow">本地班干部工作平台</div>
        <h1>班干部工作台</h1>
      </div>
      <el-tag type="info" effect="plain">单班 · 本机</el-tag>
    </header>

    <main class="cadre-app__main">
      <section class="cadre-app__welcome">
        <h2>单班工作区</h2>
        <p>产品骨架已经启动。班级创建、成员设备、交接包和同步将按计划分批接入。</p>
        <el-alert
          title="当前批次只验证独立产品外壳与构建身份"
          description="不会创建真实班级数据，也不会启动局域网同步。"
          type="info"
          :closable="false"
          show-icon
        />
      </section>
    </main>
  </div>
</template>

<style scoped>
.cadre-app {
  min-height: 100dvh;
  background: var(--bg);
  color: var(--text-1);
}
.cadre-app__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 24px;
  border-bottom: 1px solid var(--line);
  background: var(--card);
}
.cadre-app__eyebrow {
  color: var(--text-3);
  font-size: var(--fs-2xs);
}
.cadre-app__header h1 {
  margin: 3px 0 0;
  font-size: 20px;
  line-height: 1.25;
}
.cadre-app__main {
  max-width: 900px;
  margin: 0 auto;
  padding: 32px 24px;
}
.cadre-app__welcome {
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
  box-shadow: var(--sh-xs);
}
.cadre-app__welcome h2 {
  margin: 0;
  font-size: 19px;
}
.cadre-app__welcome p {
  margin: 8px 0 18px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  line-height: var(--lh-body);
}
</style>
