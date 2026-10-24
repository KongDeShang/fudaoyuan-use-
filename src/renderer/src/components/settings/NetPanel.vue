/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-card id="sec-net" shadow="never" class="settings-card net-card">
    <template #header>
      <div class="net-card__head">
        <span class="net-card__title">连接外部网络</span>
        <el-tag :type="on ? 'success' : 'info'" size="small" effect="light">
          {{ on ? '已允许' : '已关闭' }}
        </el-tag>
      </div>
    </template>

    <div class="net-row">
      <el-switch
        :model-value="on"
        :loading="busy"
        active-text="允许"
        inactive-text="不连接"
        aria-label="允许连接外部网络"
        @change="toggle"
      />
      <span class="net-row__hint">
        {{ on
          ? '需要联网的功能会直接执行，不再逐次询问。本机功能不受影响。'
          : '需要联网的功能会在执行前先问你一次，你可以只放行这一次。' }}
      </span>
    </div>

    <!-- 写不进去时如实说：界面显示"已允许"，重启后又回到关闭 —— 不说的话
         用户会觉得这个开关自己有毛病。 -->
    <div v-if="on && !persisted" class="net-warn">
      这台机器上没能把这项设置存下来，所以本次运行结束后它会回到「已关闭」，需要再打开一次。
    </div>

    <!--
      批次九：卡面只留"一个开关 + 一句话"（原先这一张卡配了两百多字说明，
      开关反而被埋在里面）。多出来的两段折进「详情」，默认收起 ——
      类名与文案**原样保留**（批次八探针按类名与文字断言，改类名会白白弄红），
      只是位置挪到了折叠里。
      `net-details` 是这一张卡自己的类名：**不要**复用 `data-details`
      （设置页那边有几条守卫断言是按 `indexOf('data-details')` 截片段的）。
    -->
    <el-collapse class="net-details">
      <el-collapse-item name="uses">
        <template #title>
          <span class="net-details__title">哪些功能会用到网络、关掉后会怎样</span>
        </template>

        <div class="net-sec">
          <div class="net-sec__label">会用到网络的功能</div>
          <ul class="net-list">
            <li v-for="it in USES" :key="it.k">
              <span class="net-list__k">{{ it.k }}</span>
              <span class="net-list__v">{{ it.v }}</span>
            </li>
          </ul>
        </div>

        <div class="net-sec">
          <div class="net-sec__label">关闭后会怎样</div>
          <p class="net-note">
            上面那几件事都不会自动发生；信息采集的「自动检查」也会暂停，开关一打开就立刻把欠下的检查补上。
            手动点「立即检查」「下载」这类按钮时，会先弹一次框问你要不要只放行这一次。
          </p>
          <p class="net-note net-note--calm">
            AI 问答、成绩计算、备份与恢复都在本机完成，不需要联网，不受这个开关影响。
          </p>
        </div>
      </el-collapse-item>
    </el-collapse>
  </el-card>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { netEnabled, refreshNetState, netState, setNetEnabled } from '../../utils/netAccess'
import { useAppStore } from '../../stores/appStore'
import { logChangeTo } from '../../utils/operationLog'

/**
 * 设置页「模型与联网」栏里的第一张卡（批次八 · 8A 立，批次九并栏后搬到这里）。
 *
 * 单独一个组件而不是塞进 Settings.vue（那已经两千多行）：这张卡要自己
 * 读开关状态、自己处理写失败，与别的栏目没有任何共享状态。
 *
 * 状态的**唯一来源**是主进程（main/netGuard.js）。这里的 `netEnabled()`
 * 读的是 netAccess 里那个响应式量，它由 `net:changed` 推送保持更新 ——
 * 所以主进程自己改了开关（外链弹窗里选「打开并继续」）时这一栏会跟着动。
 */
const USES = [
  { k: '下载本地模型', v: '把模型文件从外部地址取回来' },
  { k: '检查软件更新', v: '连到更新地址看一眼有没有新版本' },
  { k: '资讯与外部链接', v: '抓取你填的网页、把链接交给系统浏览器' },
  { k: '发送反馈建议', v: '调起系统邮件把内容发出去' }
]

const on = computed(() => netEnabled())
const persisted = computed(() => netState().persisted)
const busy = ref(false)
const store = useAppStore()

onMounted(() => { refreshNetState() })

async function toggle(next) {
  busy.value = true
  try {
    const ok = await setNetEnabled(next === true)
    if (!ok) ElMessage.error('没能改过来，请再试一次')
    else {
      logChangeTo(store, {
        collection: 'settings',
        action: '配置',
        source: 'settings',
        before: { networkEnabled: on.value !== true },
        after: { networkEnabled: on.value === true },
        detail: `${next === true ? '允许' : '关闭'}连接外部网络`
      })
    }
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.net-card__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.net-card__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.net-row {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.net-row__hint {
  font-size: 13px;
  color: var(--text-2);
}

.net-warn {
  margin-top: 12px;
  padding: 8px 12px;
  font-size: 13px;
  color: var(--text-1);
  background: var(--card-2);
  border-left: 3px solid var(--line-strong);
  border-radius: var(--r-sm);
}

.net-details {
  margin-top: 14px;
}
/* 与 Settings.vue 里 `.details-title` 同一套写法（插槽内容带父组件的 scoped 属性，
   不需要 :deep） */
.net-details__title {
  font-size: 13px;
  color: var(--text-2);
  font-weight: var(--weight-md);
}

.net-sec {
  margin-top: 4px;
}
.net-sec + .net-sec {
  margin-top: 20px;
}
.net-sec__label {
  font-size: 11px;
  letter-spacing: 0.06em;
  color: var(--text-3);
  margin-bottom: 8px;
}

.net-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.net-list li {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px solid var(--line);
}
.net-list li:last-child {
  border-bottom: none;
}
.net-list__k {
  flex: 0 0 118px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
}
.net-list__v {
  font-size: 13px;
  color: var(--text-2);
}

.net-note {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
}
.net-note--calm {
  color: var(--text-3);
}
</style>
