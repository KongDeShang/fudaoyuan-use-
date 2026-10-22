/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
        <!-- 授权与升级（批次六压缩）。
             原先卡面是：状态块三行 + 四个按钮（含"提前结束试用"与"查看专业版能力"）
             + 一个折叠的档位矩阵 + 一行版本号。现在压成"一行状态 + 两个按钮"：
               · 「提前结束试用」删掉（那件事一年点不到一次，两个入口都删，见 TrialBadge）；
               · 「查看专业版能力」删掉，档位矩阵也删掉 —— 它们与「升级档位」说的是
                 同一件事，而"哪一档有什么"的唯一正确来源是代码里的档位定义，
                 由 utils/tierDoc.js 现算一份给浏览器看（那是唯一不会手抄错的做法）；
               · 版本号那一行并进卡底（原「应用信息」卡整卡撤掉）。
             激活码的输入框与验签流程原样保留：它是这一卡真正要干的事。 -->
        <el-card id="sec-license" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">授权与升级</span>
              <span class="card-badge" :class="licenseBadgeClass">{{ licenseBadgeText }}</span>
            </div>
          </template>

          <div class="about-mini-row">
            <div class="about-mini-main">
              <span class="about-mini-title">{{ tierLabel }}</span>
              <span class="about-mini-meta">{{ licenseLineMeta }}</span>
            </div>
            <el-button type="primary" size="small" @click="licenseDialogVisible = true">
              <el-icon><Key /></el-icon> 输入激活码
            </el-button>
          </div>

          <el-collapse class="data-details about-details">
            <el-collapse-item name="license">
              <template #title>
                <span class="details-title">升级与档位说明</span>
              </template>
              <p class="card-hint">{{ licenseHint }}</p>
              <div class="about-secondary-actions">
                <el-button size="small" plain @click="goUpgrade">升级档位</el-button>
              </div>
            </el-collapse-item>
          </el-collapse>

          <el-dialog v-model="licenseDialogVisible" title="激活授权" width="460px" append-to-body>
            <p class="license-dialog__tip">粘贴激活码（可含空格与换行，自动清理）。激活码离线验签，不会上传任何数据。</p>
            <el-input
              v-model="licenseCode"
              type="textarea"
              :rows="5"
              placeholder="粘贴激活码…"
              @input="licenseCode = licenseCode.replace(/\s+/g, '')"
            />
            <div v-if="licenseError" class="license-dialog__error">{{ licenseError }}</div>
            <template #footer>
              <el-button @click="licenseDialogVisible = false">暂时不激活，使用基础版</el-button>
              <el-button type="primary" :loading="licenseActivating" @click="submitLicense">激活</el-button>
            </template>
          </el-dialog>
        </el-card>

        <!-- 帮助与反馈（批次四 · 4B / 4C；批次六只留「意见反馈」）：
             原先这里还有一个「一键导出诊断包」，它与反馈对话框里的「附带诊断信息」
             勾选是同一件事，又与「导出诊断信息(txt)」是第三处 —— 三处都在做"把
             环境信息打包发出去"。留下用户真正会点的那一个。
             「接收反馈的邮箱」搬进了反馈对话框：它只影响那个「用邮件发送」按钮，
             摆在按钮旁边才说得通（设置页这边只负责存）。 -->
        <el-card id="sec-help" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">支持与诊断</span>
            </div>
          </template>
          <div class="about-mini-row">
            <div class="about-mini-main">
              <span class="about-mini-title">导出诊断包</span>
              <span class="about-mini-meta">版本、存储位置与数据统计；排查问题时发给支持</span>
            </div>
            <el-button size="small" @click="exportDiagnosticsInfo"><el-icon><Download /></el-icon> 导出</el-button>
          </div>

          <div class="about-mini-row">
            <div class="about-mini-main">
              <span class="about-mini-title">复制环境信息</span>
              <span class="about-mini-meta">版本、运行环境、数据位置；报障时粘贴给支持</span>
            </div>
            <el-button size="small" @click="copyEnvInfo"><el-icon><DocumentCopy /></el-icon> 复制</el-button>
          </div>

          <div class="about-mini-row">
            <div class="about-mini-main">
              <span class="about-mini-title">意见反馈</span>
              <span class="about-mini-meta">接收邮箱：{{ feedbackEmail || '未设置' }}</span>
            </div>
            <el-button type="primary" size="small" @click="openFeedback"><el-icon><ChatDotRound /></el-icon> 意见反馈</el-button>
          </div>

          <div class="about-mini-row">
            <div class="about-mini-main">
              <span class="about-mini-title">使用指南</span>
              <span class="about-mini-meta">第一次导入、记谈话、备份换机、模型下载、AI 提问</span>
            </div>
            <el-button size="small" @click="router.push('/help')"><el-icon><QuestionFilled /></el-icon> 打开指南</el-button>
          </div>

          <!-- v2.5.6：收件邮箱与 AI 回答反馈移入「关于本程序 → 详细信息」，
               设置页首屏不再出现开发者专用内容。 -->
        </el-card>

        <!--
          关于本程序（v2.5.6 由「软件更新」升级为独立信息入口）。
          卡面只留"当前版本 + 有新版时才出现的按钮" —— 其余（更新通道状态、更新方式、
          更新记录、那句"更新不动数据"）收进详情。
          但**「不能自动更新」那句提醒留在卡面**：没有内置更新地址的安装包（离线交付
          的常态）必须当面说清，否则用户点一下"检查更新"没反应、或者永远显示"已是最新"，
          会以为自己站在最新版上。
        -->
        <el-card id="sec-update" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">软件更新</span>
              <el-tag size="small" :type="updateStatusType(updateS)" effect="plain">
                {{ updateStatusLabel }}
              </el-tag>
            </div>
          </template>

          <div class="about-mini-row">
            <div class="about-mini-main">
              <span class="about-mini-title">v{{ updateS.currentVersion || appVersion }}</span>
              <span class="about-mini-meta">
                {{ updateStatusLabel }}
                <template v-if="updateS.available"> · 新版 v{{ updateS.available.version }}</template>
                <template v-if="updateS.checkedAt"> · 上次检查 {{ relativeTime(updateS.checkedAt) }}</template>
              </span>
            </div>
            <el-button
              size="small"
              :type="updatePrimaryType"
              :loading="updatePrimaryLoading"
              :disabled="updatePrimaryDisabled"
              @click="runUpdatePrimary"
            >{{ updatePrimaryLabel }}</el-button>
          </div>

          <!-- 配了自建更新源但写错了，被忽略（审计 L6）。原先这件事完全不可见：
               部署的人看到的现象是"怎么还是旧地址"，而真因一个字都没有。 -->
          <el-alert
            v-if="isElectronMode && updateS.source.ignoredOverride"
            class="upd-alert"
            type="warning"
            :closable="false"
            show-icon
          >
            <template #title>你配置的自建更新源被忽略了</template>
            {{ updateS.source.ignoredOverride.error }}（这次用的是安装包内置的更新源；改好后重启应用生效）
          </el-alert>

          <!-- 没有更新源：原样引用主进程给的那句话（它已经写清楚了"怎么办"），
               这里不再自己编一套说法，免得两处措辞分家。 -->
          <el-alert
            v-else-if="isElectronMode && !updateS.source.ok && updateS.source.detail"
            class="upd-alert"
            type="warning"
            :closable="false"
            show-icon
          >
            <template #title>不能自动更新</template>
            {{ updateS.source.detail }}
          </el-alert>

          <el-alert
            v-else-if="updateErrorText"
            class="upd-alert"
            type="error"
            :closable="false"
            show-icon
          >
            <template #title>{{ updateStatusLabel }}</template>
            {{ updateErrorText }}
          </el-alert>

          <!-- 下载进度：只有真在下载时才出现，百分比与速度都来自主进程 -->
          <div v-if="updateS.status === 'downloading' && updateS.progress" class="upd-progress">
            <el-progress :percentage="Math.round(updateS.progress.percent || 0)" :stroke-width="10" />
            <div class="upd-progress__meta">
              <span>{{ formatBytes(updateS.progress.transferred) }} / {{ formatBytes(updateS.progress.total) }}</span>
              <span v-if="updateS.progress.bytesPerSecond">{{ formatBytes(updateS.progress.bytesPerSecond) }}/s</span>
            </div>
          </div>

          <el-collapse class="data-details about-details">
            <el-collapse-item name="upd">
              <template #title>
                <span class="details-title">去哪查更新 / 怎么查 / 更新记录</span>
              </template>
              <div v-if="updateS.available" class="info-row">
                <span class="info-label">新版本</span>
                <span class="info-value">
                  v{{ updateS.available.version }}
                  <span v-if="updateS.available.releaseDate" class="upd-date">（{{ updateS.available.releaseDate }}）</span>
                </span>
              </div>

              <!-- 这一行叫「更新通道」（去哪儿查），下面那组单选叫「更新方式」（怎么查）——
                   两个都叫"更新方式"的话，同一张卡上有两行同名、值却是两码事。 -->
              <div class="info-row">
                <span class="info-label">更新通道</span>
                <span class="info-value">
                  <template v-if="!isElectronMode">网页预览版不提供自动更新</template>
                  <template v-else-if="updateS.source.ok">随安装包内置的更新地址</template>
                  <template v-else>没有内置更新地址</template>
                </span>
              </div>

              <!-- 更新方式三档。改完立刻落到主进程（写 update-pref.json），不是等"保存"。 -->
              <div class="upd-strategy">
                <div class="upd-strategy__label">更新方式</div>
                <el-radio-group
                  :model-value="updateS.strategy"
                  :disabled="!isElectronMode || strategyBusy"
                  @change="changeStrategy"
                >
                  <el-radio-button v-for="opt in STRATEGY_LABELS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </el-radio-button>
                </el-radio-group>
                <div class="upd-strategy__hint">{{ strategyHint }}</div>
              </div>

              <!-- 更新历史（最近 5 条）。空的时候说清楚"还没有记录"，而不是留一片空白。 -->
              <div class="upd-history">
                <div class="upd-history__label">更新记录</div>
                <ul v-if="updateS.history.length" class="upd-history__list">
                  <li v-for="(h, i) in updateS.history" :key="h.at + i">
                    <span class="upd-history__time">{{ relativeTime(h.at) }}</span>
                    <span class="upd-history__action">{{ h.action }}</span>
                    <span v-if="h.version" class="upd-history__version">v{{ h.version }}</span>
                  </li>
                </ul>
                <div v-else class="upd-history__empty">还没有更新记录。</div>
              </div>

              <el-alert class="upd-alert" type="info" :closable="false" show-icon>
                <template #title>更新只换程序本体，不动您的数据</template>
                学生档案、谈话记录、设置都在用户目录里，升级不会碰它们。
                AI 模型也不随更新走 —— 那是几个 GB 的文件，请在设置页「模型与联网」里单独下载和管理。
              </el-alert>
            </el-collapse-item>
          </el-collapse>

          <!-- v2.5.6：详细信息（开发者 / 版权 / 反馈数据）默认收起。
               v2.5.7：这段模板已独立成 SettingsDetailsPanel，设置页只负责传状态。 -->
          <SettingsDetailsPanel
            :app-version="String(appVersion || '')"
            :is-electron-mode="isElectronMode"
            :advanced-unlocked="advancedUnlocked"
            :feedback-email="feedbackEmail"
            :feedback-list="feedbackList"
            @tap-version="tapVersion"
            @open-feedback="openFeedback"
            @save-email="saveFeedbackEmailDirect"
            @update:feedback-email="feedbackEmail = $event"
            @remove-feedback="removeFeedback"
            @copy-feedback-json="copyFeedbackJson"
          />
        </el-card>
</template>

<script setup>
import { toRefs } from 'vue'
import { useRouter } from 'vue-router'
import { relativeTime } from '../../utils/dates'
import { formatBytes } from '../../utils/formatBytes'
import { STRATEGY_LABELS } from '../../utils/updaterClient'
import SettingsDetailsPanel from './SettingsDetailsPanel.vue'

const props = defineProps({ ctx: { type: Object, required: true } })
const router = useRouter()
const {
  appVersion,
  isElectronMode,
  licenseBadgeClass,
  licenseBadgeText,
  tierLabel,
  licenseLineMeta,
  licenseDialogVisible,
  licenseHint,
  goUpgrade,
  licenseCode,
  licenseError,
  licenseActivating,
  submitLicense,
  feedbackEmail,
  openFeedback,
  exportDiagnosticsInfo,
  copyEnvInfo,
  updateS,
  updateStatusType,
  updateStatusLabel,
  updatePrimaryType,
  updatePrimaryLabel,
  updatePrimaryLoading,
  updatePrimaryDisabled,
  runUpdatePrimary,
  updateErrorText,
  strategyBusy,
  changeStrategy,
  strategyHint,
  advancedUnlocked,
  feedbackList,
  tapVersion,
  saveFeedbackEmailDirect,
  removeFeedback,
  copyFeedbackJson
} = toRefs(props.ctx)
</script>

<style scoped>
.settings-card {
  margin-bottom: 16px;
  border-radius: 14px;
  border: 1px solid var(--line, rgba(0,0,0,.08));
  overflow: hidden;
}
.settings-card :deep(.el-card__header) {
  padding: 14px 18px;
  border-bottom: 1px solid var(--line-2, #f0f0f0);
  background: linear-gradient(180deg, var(--card-2, #fafafa), transparent);
}
.settings-card :deep(.el-card__body) { padding: 16px 18px 20px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-badge {
  font-size: 11px; color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,.1));
  border-radius: 99px; padding: 2px 10px;
}
.card-hint { font-size: 12.5px; color: var(--text-3); line-height: 1.7; margin: -4px 0 14px; }
.about-mini-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
.about-mini-main {
  display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap;
  flex: 1 1 260px; min-width: 0;
}
.about-mini-title { font-size: 16px; font-weight: var(--weight-sb); color: var(--text-1); }
.about-mini-meta {
  font-size: 12.5px; color: var(--text-2); min-width: 0; overflow-wrap: anywhere;
}
.about-details { margin-top: 10px; }
.about-secondary-actions { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0 4px; }
.badge-ok { color: var(--ok) !important; }
.license-dialog__tip { font-size: 12px; color: var(--text-3); margin-bottom: 10px; }
.license-dialog__error { font-size: 12px; color: var(--danger, #ea6668); margin-top: 8px; }
.data-details { margin-top: 12px; }
.details-title { font-size: 13px; color: var(--text-2); font-weight: var(--weight-md); }
.upd-date { font-size: 12px; color: var(--text-mute); }
.upd-alert { margin-top: 12px; }
.upd-alert :deep(.el-alert__title) { font-size: 12.5px; }
.upd-alert :deep(.el-alert__content) { font-size: 12.5px; line-height: 1.65; }
.upd-progress { margin-top: 12px; }
.upd-progress__meta {
  display: flex; justify-content: space-between; gap: 8px;
  margin-top: 4px; font-size: 12px; color: var(--text-mute);
}
.upd-strategy { margin-top: 14px; }
.upd-strategy__label { font-size: 13px; color: var(--text-2); margin-bottom: 6px; }
.upd-strategy__hint { margin-top: 6px; font-size: 12px; color: var(--text-mute); }
.upd-history { margin-top: 14px; }
.upd-history__label { font-size: 13px; color: var(--text-2); margin-bottom: 6px; }
.upd-history__list { list-style: none; margin: 0; padding: 0; }
.upd-history__list li {
  display: flex; align-items: baseline; gap: 10px;
  padding: 6px 0; border-bottom: 1px dashed var(--line-2, #f0f0f0);
  font-size: 12.5px;
}
.upd-history__list li:last-child { border-bottom: none; }
.upd-history__time { color: var(--text-mute); flex-shrink: 0; width: 68px; }
.upd-history__action { color: var(--text-1); min-width: 0; overflow-wrap: anywhere; }
.upd-history__version { margin-left: auto; color: var(--text-3); flex-shrink: 0; }
.upd-history__empty { font-size: 12px; color: var(--text-mute); }
.info-row {
  display: flex; justify-content: space-between; align-items: center;
  padding: 7px 2px; border-bottom: 1px dashed var(--line-2, #f0f0f0);
}
.info-row:last-child { border-bottom: none; }
.info-label { font-size: 13px; color: var(--text-3); }
.info-value { font-size: 13.5px; font-weight: 500; color: var(--text-1); }
</style>
