/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
        <!-- 账户与授权（批次六压缩成一行）搬去了第 4 栏「授权与帮助」，见文末那张卡；
             这一栏从「换机与备份」开始。 -->
        <!-- 毕业归档卡 2026-10-06 整卡搬去「往届毕业生」页（见
             components/student/GraduateArchiveDialog.vue）——归档与看归档结果
             本来就该在同一页，设置页不再保留入口。 -->

        <!-- 换机与备份（批次六：由「数据管理」改名并压缩）。
             用户的原话是"很多地方没法修改信息、无法批量导入"，而这张卡原先六个
             平级按钮 + 一段五行图例 + 两个备份区块 + 22 项统计 + 一行日志保留 ——
             真正日常要用的只有「备份到文件 / 从文件恢复」两个。
             现在：卡面两个动词 + 一行备份状态；其余收进「详情与更多操作」。
             「更新前备份」例外：它的「回滚到这份」是更新出问题时唯一的救命入口，
             所以卡面留一行可点的"有 N 份更新前备份"，展开才是列表。 -->
        <el-card id="sec-backup" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💾 换机与备份</span>
              <span class="card-badge">{{ store.students.length }} 名学生</span>
            </div>
          </template>

          <div class="data-actions data-actions--primary">
            <el-button type="primary" @click="exportData"><el-icon><Download /></el-icon> 备份到文件</el-button>
            <el-button @click="importData"><el-icon><Upload /></el-icon> 从文件恢复</el-button>
          </div>

          <div class="backup-status" :class="`backup-status--${backupState.tone}`">
            <span class="backup-status__dot" aria-hidden="true"></span>
            <span class="backup-status__text">{{ backupState.text }}</span>
          </div>

          <div class="import-center-entry">
            <span>学生、成绩、课表、奖助等栏目需要批量录入？</span>
            <el-button link type="primary" @click="router.push('/import-center')">
              打开批量导入中心
            </el-button>
          </div>

          <!-- 更新前备份（批次六 · 8a）：安装更新之前应用会自动留一份，
               新版本有问题时可以一键回到更新之前。 -->
          <div v-if="isElectronMode" class="pre-update-line">
            <el-button link type="primary" class="pre-update-line__btn" @click="togglePreUpdate">
              {{ preUpdateLabel }}
            </el-button>
            <el-button size="small" plain :disabled="preUpdateBusy" @click="loadPreUpdateBackups">
              {{ preUpdateBusy ? '读取中…' : '刷新' }}
            </el-button>
          </div>

          <div v-if="isElectronMode && preUpdateOpen" class="pre-update-list">
            <div v-if="preUpdateError" class="storage-error">{{ preUpdateError }}</div>
            <template v-else>
              <!-- 三个分支都按"手上到底有什么"来判，而不是按"缺什么"：
                   列表只在**真有这份数据**时渲染（写成 `v-else` 的否定式，空/null
                   就会掉进渲染列表那一支，抛 reading 'items' of null）；
                   "还没有"只在**查完了**（不是读取中）才敢说 —— 读取中显示它，
                   等于替一个还没查过的结果下结论，刷新时会闪一下，像备份丢了。 -->
              <div v-if="preUpdate && preUpdate.items.length">
                <div v-for="it in preUpdate.items" :key="it.name" class="backup-row">
                  <span class="backup-row__label backup-row__label--stamp">{{ preUpdateDateText(it.date) }}</span>
                  <span class="backup-row__value" :title="it.name">
                    {{ preUpdateVersionText(it.version) }} · {{ formatBytes(it.bytes) }}
                  </span>
                  <el-button
                    size="small"
                    type="warning"
                    plain
                    :loading="rollingBack === it.name"
                    :disabled="!!rollingBack"
                    @click="rollbackTo(it)"
                  >恢复到更新前</el-button>
                </div>
              </div>
              <div v-else-if="!preUpdateBusy" class="form-tip">
                还没有更新前备份。每次在弹窗里点「重启安装」之前，应用会先把当前数据
                存一份到这里；更新之后觉得哪里不对，可以在这里回到更新之前。
              </div>

              <!-- 位置那一行同样要有守卫：首次渲染时 preUpdate 还是 null
                   （少了它，设置页一打开就抛 reading 'dir' of null）。 -->
              <div v-if="preUpdate" class="backup-row">
                <span class="backup-row__label">位置</span>
                <span class="backup-row__value" :title="preUpdate.dir">{{ preUpdate.dir }}</span>
              </div>
              <div v-if="preUpdate && preUpdate.items.length" class="form-tip">
                点「恢复到更新前」会先列出这一份里各个栏目有多少条记录，确认后才替换当前数据；
                恢复之前还会自动把<b>当前</b>数据另存一份，那一步没成功会再问你一次。
              </div>
              <div v-if="preUpdate" class="form-tip">
                只保留最近 <b>{{ preUpdate.keepMax }}</b> 份；已经换过版本、且超过
                {{ preUpdate.pruneAfterDays }} 天的会自动清理。
                这个目录固定在应用数据目录下（<b>不受</b>下面「备份目录」设置的影响）——
                更新前的那一份必须写在本机数据旁边，才谈得上"一定有"。
              </div>
            </template>
          </div>

          <!-- 批次九：原先一个「详情与更多操作」里塞了 8 个按钮 + 5 行图例 +
               自动备份块 + 22 项统计 + 日志保留 + 恢复出厂，展开了也不知道从哪看起。
               拆成三个**有名字**的折叠（导出 / 自动备份 / 维护与高级）。
               为什么仍是**一个**折叠里三个 item：`tests/settingsPanes.test.js`
               那两条守卫断言是按"从这一栏折叠的起点到它自己的结束标签"截片段来的
               （写法见测试），换成三个并列的折叠会让「立即备份一次在折叠里」
               这类断言莫名变红。三个 name 必须互不相同（都写同一个会被 EP
               当成一个开关，点一个三块一起弹），也不加 accordion（三块要能同时
               开着看）。三个 item 里**不许**再嵌折叠：会提前结束上面那个片段。 -->
          <el-collapse v-model="openDetails" class="data-details">
            <!-- ① 导出与模板：三个"把数据拿出去"的按钮 + 逐条解释它们的图例 -->
            <el-collapse-item name="export" id="sec-export">
              <template #title>
                <span class="details-title">导出与模板</span>
              </template>

              <div class="data-actions data-actions--grid">
                <el-button @click="exportEncryptedData"><el-icon><Lock /></el-icon> 导出加密备份</el-button>
                <el-button @click="downloadTemplate"><el-icon><Document /></el-icon> 下载导入模板</el-button>
                <el-button :disabled="!isElectronMode" @click="exportDiagnosticsInfo"><el-icon><FirstAidKit /></el-icon> 导出运行报告</el-button>
              </div>

              <div class="data-export-pref">
                <div class="data-export-pref__text">
                  <span class="data-export-pref__title">演示模式（导出的档案打码）</span>
                  <span class="data-export-pref__desc">打开后，导出的 Markdown / JSON 会给姓名、学号、电话、身份证、住址打码；界面上的数据不变。</span>
                </div>
                <el-switch :model-value="demoMode" @update:model-value="$emit('update:demoMode', $event)" aria-label="导出档案时给敏感信息打码" />
              </div>

              <!-- F3：这几个按钮以前只有一句"备份与迁移功能已整合于此"，
                   用户分不清"导出全部数据"和"导出加密备份"有什么区别、
                   更不知道"导入模板"根本不是备份（拿它去恢复只会得到一张空表）。 -->
              <ul class="data-legend">
                <li><b>备份到文件</b>：明文 JSON，含全部记录。<span class="data-legend__use">换机、留档</span></li>
                <li><b>导出加密备份</b>：口令加密后的 JSON，可放 U 盘/网盘。<span class="data-legend__use">口令丢失无法恢复</span></li>
                <li><b>从文件恢复</b>：从上面两种文件恢复，<span class="data-legend__use">整体替换</span>当前数据（导入前会列出将被清空的栏目）</li>
                <li><b>下载导入模板</b>：批量录入学生用的 <b>CSV 空表</b>，不是备份，不能用来恢复</li>
                <li><b>导出运行报告</b>：出问题时给开发者看。生成一份 <b>txt</b>，只记版本、占用和报错，<span class="data-legend__use">没有任何学生信息，可以放心发出去</span></li>
              </ul>
            </el-collapse-item>

            <!-- ② 自动备份与目录：三个按钮 + 目录 + 固定入口 + 两段说明 + 明文告警，
                 全都围绕"备份副本写去哪儿"这一个话题 -->
            <el-collapse-item name="autobackup" id="sec-autobackup">
              <template #title>
                <span class="details-title">自动备份与目录</span>
              </template>

              <!-- 自动备份：F1 目录可配置 + F2 固定入口 + F5 失败可见 -->
              <div class="backup-block">
                <div class="backup-block__head">
                  <span class="backup-block__title">自动备份</span>
                  <div class="backup-block__actions">
                    <el-button size="small" :disabled="backupBusy" @click="runBackupNow">立即备份一次</el-button>
                    <el-button size="small" :disabled="!isElectronMode || backupBusy" @click="chooseBackupDir">选择目录</el-button>
                    <el-button size="small" plain :disabled="!hasCustomBackupDir || backupBusy" @click="resetBackupDir">
                      恢复默认目录
                    </el-button>
                  </div>
                </div>

                <div class="backup-row">
                  <span class="backup-row__label">备份目录</span>
                  <span class="backup-row__value" :title="backupDirDisplay">{{ backupDirDisplay }}</span>
                </div>
                <div class="backup-row">
                  <span class="backup-row__label">最新的一份</span>
                  <span class="backup-row__value">
                    这个文件夹里有个固定名字的文件（<code>最新备份.json</code>），永远指向刚备份好的那一份，不用去认时间
                  </span>
                </div>

                <div class="form-tip">
                  每 7 天自动备份一次，最多留 <b>20 份</b>。只会清理本应用自己写出的备份文件
                  （<code>辅导员工作平台-自动备份-*.json</code>），这个文件夹里你自己的文件不会动。
                  数据本体仍存在应用数据目录里 —— 这里改的只是"备份副本放在哪儿"。
                </div>

                <!--
                  自动备份刻意**不加密**，这里必须说清为什么、以及该怎么办。
                  加密得有个密钥：自动备份是静默的、没人能当场输口令，只能把密钥交给
                  系统凭据服务（DPAPI）存在本机 —— 那等于把备份绑死在"这台电脑的这个
                  Windows 账户"上，换机、重装、重建账户都解不开。而"电脑坏了，把备份
                  拿到新机器上恢复"恰恰是备份存在的首要理由；为了防泄露把这件首要的事
                  做废，是拿用户真正需要的东西去换他未必遇到的场景。
                  于是取舍定为：本地自动备份保持明文（**可恢复性优先**），
                  往外带的需求交给带口令的「导出加密备份」—— 那里用户在场、能输口令，
                  密钥来自他的记忆，而不是这台机器。
                -->
                <el-alert class="backup-pii-tip" type="warning" :closable="false" show-icon>
                  <template #title>自动备份是<b>明文</b>文件</template>
                  里面含学号、身份证号、心理摸排等学生信息，请指向本机磁盘或只有你能看到的位置。
                  要放进 U 盘 / 网盘或发给别人，请改用上面的<b>「导出加密备份」</b>——
                  它带口令，口令丢失则无法恢复。
                </el-alert>
              </div>
            </el-collapse-item>

            <!-- ③ 维护与高级：平时不看、要看时找得到的那一类
                 （各类记录条数 / 操作记录保留多久 / 恢复出厂） -->
            <el-collapse-item name="maintenance" id="sec-maintenance">
              <template #title>
                <span class="details-title">维护与高级</span>
              </template>

              <div class="data-stats">
                <div class="data-stat-item" v-for="(count, key) in dataStats" :key="key">
                  <span class="data-stat-item__label">{{ key }}</span>
                  <span class="data-stat-item__value">{{ count }}</span>
                </div>
              </div>

              <!-- 操作日志保留天数（批次四 · 4A）：日志页会一直攒，得有个上限，
                   而且上限该由用户定 —— 有的人要"查半年"，有的人嫌占地方。 -->
              <div class="log-retention">
                <span class="log-retention__label">操作记录保留多久</span>
                <el-select :model-value="logsRetentionDays" @update:model-value="$emit('update:logsRetentionDays', $event)" size="small" style="width: 120px" aria-label="日志保留天数" @change="saveLogsRetention">
                  <el-option v-for="d in LOG_RETENTION_OPTIONS" :key="d" :label="`${d} 天`" :value="d" />
                </el-select>
                <span class="log-retention__hint">
                  超过 {{ logsRetentionDays }} 天的操作记录会自动清掉（最多留 {{ MAX_LOGS }} 条）。
                </span>
              </div>

              <!-- 破坏性操作单独放在最底下，不跟"备份到文件"并排 ——
                   恢复厂离备份按钮一个手滑的距离，是最不该发生的误触。 -->
              <div class="danger-block">
                <el-button type="danger" plain @click="factoryReset"><el-icon><Delete /></el-icon> 恢复出厂</el-button>
                <span class="danger-block__tip">清空所有学生与记录，不可撤销。清空前请先「备份到文件」留一份。</span>
              </div>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <!-- 数据与存储（批次五 · 7b / 批次六压缩）。
             它要回答的只有两个问题："数据在哪、有多大"和"卸载会不会丢" ——
             原先一块卡面把这两句 + 一份子目录明细全摊开，现在压成一行 + 详情。
             块本身保留：这是全页唯一的**只读**块（app:storageInfo 不写任何数据，
             与备份、与迁移都无关）。 -->
        <el-card id="sec-storage" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💽 数据与存储</span>
              <span v-if="storageInfo" class="card-badge">共 {{ formatBytes(storageInfo.totalBytes) }}</span>
            </div>
          </template>

          <div class="storage-row">
            <span class="storage-row__label">数据位置</span>
            <span class="storage-row__value" :title="storagePathText">{{ storagePathText || '读取中…' }}</span>
            <el-button
              size="small"
              :disabled="!isElectronMode || storageBusy || !storagePathText"
              @click="openDataDir"
            >打开文件夹</el-button>
          </div>

          <!-- 网页预览版没有本地文件夹通道：如实说一句，而不是显示一份 0 B 明细 -->
          <div v-if="!isElectronMode" class="form-tip">
            网页预览版的数据保存在浏览器本地，暂不显示文件明细；安装版可查看。
          </div>
          <div v-else-if="storageError" class="storage-error">
            {{ storageError }}
          </div>

          <div v-if="showMigrationBackupRow" class="storage-row migration-backup-line">
            <span class="storage-row__label">升级留底</span>
            <span class="storage-row__value migration-backup-line__text">{{ migrationBackupText }}</span>
            <el-button
              v-if="migrationBackup?.ok"
              size="small"
              :disabled="migrationBackupBusy"
              @click="exportMigrationBackup"
            >{{ migrationBackupBusy ? '处理中…' : '导出' }}</el-button>
            <el-button
              size="small"
              plain
              :disabled="migrationBackupBusy || migrationBackup?.reason === 'unavailable'"
              @click="clearMigrationBackupAsk"
            >清除</el-button>
          </div>

          <el-collapse class="data-details">
            <el-collapse-item name="storage">
              <template #title>
                <span class="details-title">各文件夹占多大</span>
              </template>

              <div class="storage-row">
                <span class="storage-row__label">统计</span>
                <span class="storage-row__value">按文件夹分开算（模型文件一般占得最多）</span>
                <el-button size="small" plain :disabled="!isElectronMode || storageBusy" @click="loadStorageInfo">
                  {{ storageBusy ? '统计中…' : '重新统计' }}
                </el-button>
              </div>

              <div v-if="storageInfo" class="storage-breakdown">
                <div v-for="e in storageInfo.entries" :key="e.name" class="storage-item">
                  <span class="storage-item__name" :title="e.name">{{ storageLabel(e.name) }}</span>
                  <span class="storage-item__size">{{ e.readable === false ? '—' : formatBytes(e.bytes) }}</span>
                </div>
                <div v-if="!storageInfo.entries.length" class="form-tip">
                  目录还是空的 —— 录入第一条数据后这里就会出现明细。
                </div>
              </div>

              <div class="backup-row" style="margin-top: 12px">
                <span class="backup-row__label">备份目录</span>
                <span class="backup-row__value" :title="backupDirDisplay">{{ backupDirDisplay }}</span>
              </div>

              <el-alert class="storage-keep-tip" type="info" :closable="false" show-icon>
                <template #title>卸载软件<b>不会</b>删除数据</template>
                学生档案、谈话记录、设置全部存在上面这个「数据位置」里，它是系统给每个用户分开的用户目录，
                不在安装目录内。卸载、重装、换新版本安装包都不会动它。
                真要清空数据，请用上一张卡「维护与高级」里的「恢复出厂」（有二次确认）；
                清空前建议先「备份到文件」留一份。
              </el-alert>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <!-- 数据体检（批次六：从侧边栏搬来，第 3 栏）。
             与 /health 那一页是同一个组件（components/settings/DataCheckPanel.vue）——
             一条 Alt+9 之外的入口。三条既有入口（Alt+9、通知中心的跳转、AI 问答的
             体检意图）都还指着 /health 那条路由，所以这里嵌一份，而不是把路由挪过来。
             批次九：设置页这一份传 `collapsed`（收成一行摘要，点开才画圆环），
             `/health` 那一页不传 ⇒ 保持完整展开 —— 默认值 false 就是这条边界。 -->
        <DataCheckPanel collapsed />

</template>
<script setup>
import { onBeforeUnmount, onMounted, ref, toRefs } from 'vue'
import { useRouter } from 'vue-router'
import { formatBytes } from '../../utils/formatBytes'
import { MAX_LOGS } from '../../utils/operationLog'
import DataCheckPanel from './DataCheckPanel.vue'

const props = defineProps({ ctx: { type: Object, required: true } })

/**
 * 搜索命中折叠项时自动展开：Settings.vue 的 goSection 会派发 settings:expand。
 * 只映射三个折叠 name；其它 section 不需要展开。
 */
const openDetails = ref([])
const COLLAPSE_BY_SECTION = {
  'sec-export': 'export',
  'sec-autobackup': 'autobackup',
  'sec-maintenance': 'maintenance'
}
function onExpandRequest(event) {
  const name = COLLAPSE_BY_SECTION[event && event.detail]
  if (name && !openDetails.value.includes(name)) openDetails.value = [...openDetails.value, name]
}
onMounted(() => window.addEventListener('settings:expand', onExpandRequest))
onBeforeUnmount(() => window.removeEventListener('settings:expand', onExpandRequest))
const router = useRouter()
const {
  store, isElectronMode, backupState, preUpdateLabel, preUpdateBusy, preUpdateOpen,
  preUpdateError, preUpdate, rollingBack, backupBusy, hasCustomBackupDir,
  backupDirDisplay, dataStats, logsRetentionDays, storageInfo, storagePathText,
  storageBusy, storageError, showMigrationBackupRow, migrationBackupText,
  migrationBackup, migrationBackupBusy, demoMode, exportData, importData,
  togglePreUpdate, loadPreUpdateBackups, preUpdateDateText, preUpdateVersionText,
  rollbackTo, exportEncryptedData, downloadTemplate, exportDiagnosticsInfo,
  runBackupNow, chooseBackupDir, resetBackupDir, saveLogsRetention, factoryReset,
  openDataDir, exportMigrationBackup, clearMigrationBackupAsk, loadStorageInfo,
  storageLabel
} = toRefs(props.ctx)

const LOG_RETENTION_OPTIONS = [30, 90, 180, 365, 3650]
defineEmits(['update:demoMode', 'update:logsRetentionDays'])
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
/* .card-title 同样由全局提供（本页此前把字重写成了 700，与全局的 600 不一致）。 */
.card-badge {
  font-size: 11px; color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,.1));
  border-radius: 99px; padding: 2px 10px;
}
/* 徽章只在"这次启动确实动过数据"或"没迁成"时才变脸。
   默认那条中性底色就是"检查过、什么也不用做" —— 它不需要再换一种说法。 */
.card-badge--warn { color: var(--warn-ink); background: var(--warn-soft); }
.card-badge--danger { color: var(--danger-ink); background: var(--danger-soft); }

.form-tip { font-size: 12px; color: var(--text-3); margin-top: 6px; line-height: 1.6; }

.import-center-entry {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--text-3);
}

.data-actions { display: flex; gap: 8px; flex-wrap: wrap; }
/* 卡面那两个动词（备份到文件 / 从文件恢复）：并排等宽、按钮本身大一号 ——
   这是这一栏唯一"闭着眼点也不会错"的两个动作，不该和别的按钮长得一样。 */
.data-actions--primary { margin-bottom: 12px; }
.data-actions--primary :deep(.el-button) { flex: 1 1 160px; margin: 0; }
.data-actions--grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 14px; }
.data-actions--grid :deep(.el-button) { margin: 0; width: 100%; }
.data-export-pref {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 14px; padding: 10px 12px;
  border: 1px solid var(--line-2); border-radius: 10px;
  background: var(--bg-sunken);
}
.data-export-pref__text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.data-export-pref__title { font-size: 13px; font-weight: var(--weight-md); color: var(--text-1); }
.data-export-pref__desc { font-size: 12px; color: var(--text-3); line-height: 1.6; }

/* 详情折叠：卡面上只留最常用的，其余收进来。
   用 el-collapse 而不是自己写开合：键盘可达、有过渡、和页面其它折叠是同一个手感。 */
.data-details { margin-top: 12px; }
.details-title { font-size: 13px; color: var(--text-2); font-weight: var(--weight-md); }

/* 更新前备份那一行：一句可点的话 + 一个刷新。 */
.pre-update-line { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.pre-update-line__btn { margin: 0; padding: 0; height: auto; }
.pre-update-list {
  margin-top: 8px; padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: var(--bg-sunken);
}

/* 破坏性操作：底色与边框都换成危险色，和上面那排"备份"拉开距离 ——
   「恢复出厂」离「备份到文件」一个手滑的距离，是最不该发生的误触。 */
.danger-block {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  margin-top: 18px; padding: 12px 14px;
  border: 1px solid var(--danger-line);
  border-radius: 10px;
  background: var(--danger-soft);
}
.danger-block__tip { font-size: 12px; color: var(--text-3); line-height: 1.6; }

/* F3：五个按钮各是干什么的。以前只有一句笼统的话，用户分不清"加密备份"与"全部数据"、
   也分不清"导入模板"其实不是备份。 */
.data-legend { margin: 0 0 16px; padding-left: 18px; font-size: 12.5px; color: var(--text-3); line-height: 1.9; }
.data-legend b { color: var(--text-2); font-weight: 600; }
.data-legend__use { color: var(--accent-ink); }

/* ===== 自动备份 ===== */
.backup-block {
  border: 1px solid var(--line, rgba(0,0,0,.08));
  border-radius: 12px;
  padding: 14px 16px 16px;
  background: var(--card-2, #fafafa);
  margin-bottom: 14px;
}
.backup-block__head {
  display: flex; align-items: center; justify-content: space-between;
  gap: 10px; flex-wrap: wrap; margin-bottom: 12px;
}
.backup-block__title { font-size: 13.5px; font-weight: 600; color: var(--text-1); }
.backup-block__actions { display: flex; gap: 8px; flex-wrap: wrap; }
.backup-block__actions :deep(.el-button) { margin: 0; }

.backup-status {
  display: flex; align-items: center; gap: 8px;
  padding: 9px 12px; border-radius: 9px; margin-bottom: 12px;
  font-size: 12.5px; line-height: 1.5;
  background: var(--card, #fff);
  border: 1px solid var(--line, rgba(0,0,0,.08));
}
.backup-status__dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: var(--text-3); }
.backup-status__text { color: var(--text-2); min-width: 0; }
/* 颜色一律走 tokens.css 的成对令牌（--ok/--ok-line/--success-ink 等）：
   浅色深色各有一套，写死一个十六进制必然在其中一态下看不清。 */
.backup-status--ok { border-color: var(--ok-line); }
.backup-status--ok .backup-status__dot { background: var(--ok); }
.backup-status--ok .backup-status__text { color: var(--success-ink); }
.backup-status--fail { border-color: var(--danger-line); background: var(--danger-soft); }
.backup-status--fail .backup-status__dot { background: var(--danger); }
.backup-status--fail .backup-status__text { color: var(--danger-ink); }

.backup-row { display: flex; gap: 10px; align-items: baseline; padding: 5px 2px; font-size: 12.5px; }
.backup-row__label { color: var(--text-3); flex-shrink: 0; width: 60px; }
/* 日期那一列：「2026-10-05」比 60px 宽，被折断成"2026-10-"加"05"两行，看着像两个数。
   日期是定宽的一整段，给它按内容撑开、且永不换行。 */
.backup-row__label--stamp { width: auto; min-width: 60px; white-space: nowrap; }
/* 明文提醒：它是"要读"的内容，不是装饰，所以给正常行高与和上面一致的间距 */
.backup-pii-tip { margin-top: 10px; }
.backup-pii-tip :deep(.el-alert__title) { font-size: 12.5px; }
.backup-pii-tip :deep(.el-alert__content) { font-size: 12.5px; line-height: 1.65; }
.backup-row__value {
  color: var(--text-1); min-width: 0;
  overflow-wrap: anywhere;   /* 长路径必须能折行，否则把卡片撑破 */
}
.backup-row__value code,
.form-tip code {
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 12px; padding: 1px 5px; border-radius: 5px;
  /* 底 + 描边一起给：只给底色的话，深色下 --card 与 --card-2 只差 0.02 透明度，看着就是没底 */
  background: var(--card);
  border: 1px solid var(--line);
  color: var(--text-1);
}

.log-retention { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.log-retention__label { font-size: 13px; color: var(--text-2); }
.log-retention__hint { font-size: 12px; color: var(--text-mute); }

/* ===== 数据与存储（批次五 · 7b）===== */
.storage-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.storage-row__label { color: var(--text-3); flex-shrink: 0; width: 60px; font-size: 12.5px; }
.storage-row__value {
  flex: 1 1 260px; min-width: 0;
  /* 路径是这张卡的主角，用等宽体 + 可选中的文本 —— 用户要能把它复制出去 */
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 12.5px; color: var(--text-1);
  overflow-wrap: anywhere;   /* 长路径必须能折行，否则把卡片撑破 */
  user-select: text;
}
.migration-backup-line {
  margin-top: 10px; padding: 9px 10px;
  border: 1px solid var(--warn-line); border-radius: 10px;
  background: var(--warn-soft);
}
.migration-backup-line__text {
  font-family: inherit; color: var(--text-2); user-select: text;
}
.storage-error { margin-top: 8px; font-size: 12.5px; color: var(--danger-ink, var(--danger)); }
.storage-breakdown {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px; margin-top: 12px;
}
.storage-item {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 7px 10px; background: var(--card-2, #fafafa); border-radius: 8px;
}
.storage-item__name { font-size: 12px; color: var(--text-2); min-width: 0; overflow-wrap: anywhere; }
.storage-item__size { font-size: 12.5px; font-weight: 700; color: var(--text-1); flex-shrink: 0; }
.storage-keep-tip { margin-top: 12px; }
.storage-keep-tip :deep(.el-alert__title) { font-size: 12.5px; }
.storage-keep-tip :deep(.el-alert__content) { font-size: 12.5px; line-height: 1.65; }

.data-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin-top: 12px; }
.data-stat-item {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 10px; background: var(--card-2, #fafafa);
  border-radius: 8px;
}
.data-stat-item__label { font-size: 12px; color: var(--text-2); }
.data-stat-item__value { font-size: 15px; font-weight: 700; color: var(--text-1); }

</style>
