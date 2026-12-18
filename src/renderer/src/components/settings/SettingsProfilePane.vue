/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-card v-if="section !== 'lock' && !isCadre" id="sec-profile" shadow="never" class="settings-card profile-card">
    <SettingsRow
      label="个人资料"
      :description="profileMeta"
      :value="settingsForm.userName || '未填写姓名'"
      :action-label="profileFormOpen.includes('form') ? '收起' : '编辑'"
      :expanded="profileFormOpen.includes('form')"
      action-aria-label="编辑个人资料"
      @action="toggleProfileForm"
    />

    <el-collapse id="profile-form-panel" v-model="profileFormOpen" class="profile-collapse">
      <el-collapse-item name="form">
        <el-form label-width="76px" size="default" class="settings-form">
          <el-form-item label="学校">
            <el-input v-model="settingsForm.school" placeholder="学校名称" />
          </el-form-item>
          <el-form-item label="学院">
            <el-select v-model="settingsForm.department" filterable clearable placeholder="选择学院" style="width: 100%">
              <el-option v-for="d in SCHOOL_DEPARTMENTS" :key="d" :label="d" :value="d" />
            </el-select>
          </el-form-item>
          <el-form-item label="姓名">
            <el-input v-model="settingsForm.userName" placeholder="您的姓名" />
          </el-form-item>
          <el-form-item label="性别">
            <el-radio-group v-model="settingsForm.userGender">
              <el-radio value="男">男</el-radio>
              <el-radio value="女">女</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="管理年级">
            <el-select v-model="settingsForm.grade" multiple filterable allow-create default-first-option placeholder="选择管理年级（可多选）" style="width: 100%">
              <el-option v-for="g in GRADES" :key="g" :label="g" :value="g" />
            </el-select>
          </el-form-item>
          <el-form-item label="管理班级">
            <!-- 班级的新建、登记和档案维护统一由下方「班级概览」负责，这里只做入口。 -->
            <span class="form-readonly">
              {{ classesText || '还没有登记班级' }}
              <el-button link type="primary" size="small" @click="focusClassCard">去班级概览 ▸</el-button>
            </span>
          </el-form-item>
        </el-form>
      </el-collapse-item>
    </el-collapse>
  </el-card>
  <!-- 班干部端：个人资料只有班级/姓名/学号/班级职务，与工作区同一份事实源 -->
  <el-card v-if="section !== 'lock' && isCadre" id="sec-profile" shadow="never" class="settings-card profile-card">
    <SettingsRow
      label="个人资料"
      description="本机身份会随班内同步一起标记到数据来源。"
      :value="cadreProfile.name || '未填写姓名'"
      :action-label="profileFormOpen.includes('form') ? '收起' : '编辑'"
      :expanded="profileFormOpen.includes('form')"
      action-aria-label="编辑个人资料"
      @action="toggleProfileForm"
    />
    <el-collapse v-model="profileFormOpen" class="profile-collapse">
      <el-collapse-item name="form">
        <el-form label-width="76px" size="default" class="settings-form">
          <el-form-item label="班级">
            <span class="form-readonly">{{ cadreClassName || '未绑定班级' }}</span>
          </el-form-item>
          <el-form-item label="姓名">
            <span v-if="cadreIdentityLocked" class="form-readonly">{{ cadreProfile.name || '未填写姓名' }}</span>
            <el-input
              v-else
              :model-value="cadreProfile.name"
              placeholder="你的姓名"
              @update:model-value="v => setCadreProfile({ ...cadreProfile, name: v })"
            />
          </el-form-item>
          <el-form-item label="学号">
            <span v-if="cadreIdentityLocked" class="form-readonly">{{ cadreProfile.studentNo || '未填写学号' }}</span>
            <el-input
              v-else
              :model-value="cadreProfile.studentNo"
              placeholder="你的学号"
              @update:model-value="v => setCadreProfile({ ...cadreProfile, studentNo: v })"
            />
          </el-form-item>
          <el-form-item label="班级职务">
            <span v-if="cadreIdentityLocked" class="form-readonly">{{ cadreProfile.position || '未设置职务' }}</span>
            <el-select
              v-else
              :model-value="cadreProfile.position"
              placeholder="选择职务"
              style="width: 100%"
              @update:model-value="v => setCadreProfile({ ...cadreProfile, position: v })"
            >
              <el-option v-for="p in CADRE_POSITIONS" :key="p" :label="p" :value="p" />
            </el-select>
          </el-form-item>
          <p v-if="cadreIdentityLocked" class="form-tip">
            班干部身份（姓名 / 学号 / 职务）由辅导员在「班干部管理」中指定，本机不能修改。
            如需调整，请联系辅导员在班级名单中修改。登录密码可在顶栏头像处自行修改。
          </p>
        </el-form>
      </el-collapse-item>
    </el-collapse>
  </el-card>
        <!-- ── 班级与学期（M4）──
             班级清单、班级档案、当前学期、摸排周期都是同一组"我正在带哪批学生"
             的上下文；分成两张卡只会让常用栏显得更长。 -->
        <el-card v-if="section !== 'lock' && !isCadre" id="sec-class" ref="classCardEl" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">班级概览</span>
              <span class="card-badge">{{ classRowsView.length }} 个班 · {{ studentTotal }} 名学生</span>
            </div>
          </template>

          <p class="card-hint">
            {{ isCadre ? '班委端只绑定当前班级；班级档案可查看，不能新增或取消登记。' : '点击班级打开档案；当前班级只从顶栏工作范围切换。' }}
          </p>

          <div class="class-grid">
            <div v-for="c in classRowsView" :key="c.className" class="class-chip">
              <button type="button" class="class-chip__main" @click="openClassInfo(c)">
                <span class="class-chip__status" :class="{ 'is-unregistered': !c.registered }" aria-hidden="true"></span>
                <span class="class-chip__name" :title="c.className">{{ c.className }}</span>
                <span class="class-chip__count">{{ c.total }} 人</span>
              </button>
              <el-dropdown
                v-if="c.registered && !isCadre"
                trigger="click"
                placement="bottom-end"
                @command="command => handleClassCommand(command, c)"
              >
                <button type="button" class="class-chip__more" :aria-label="`${c.className}的更多操作`">
                  <el-icon><MoreFilled /></el-icon>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="open">打开档案</el-dropdown-item>
                    <el-dropdown-item command="unregister" divided>取消登记</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
            <div v-if="!classRowsView.length" class="class-grid__empty">
              {{ isCadre ? '当前班级还没有学生；导入名单后会显示在这里。' : '暂无班级。可以从学生名单导入，或先添加一个空班。' }}
            </div>
          </div>

          <el-popover v-if="!isCadre" v-model:visible="addClassOpen" placement="bottom-start" :width="320" trigger="click">
            <template #reference>
              <el-button class="class-add-button" @click="addClassOpen = !addClassOpen">添加班级</el-button>
            </template>
            <div class="class-add-popover">
              <div class="class-add-popover__label">班级名称</div>
              <el-input
                v-model="newClassName"
                placeholder="如 2024级计算机1班"
                maxlength="40"
                @keyup.enter="submitAddClass"
              />
              <div class="class-add-popover__actions">
                <el-button size="small" @click="addClassOpen = false">取消</el-button>
                <el-button size="small" type="primary" :disabled="!newClassName.trim()" @click="submitAddClass">添加</el-button>
              </div>
            </div>
          </el-popover>

          <!-- 班级档案：备注 / 标签。成员**不在**这里维护 ——
               班级成员永远从学生实时算（见 utils/classList.js 顶部），
               落一份到档案里就会出现两份真相。 -->
          <el-dialog v-model="classInfoOpen" :title="classInfoForm.className + ' · 班级档案'" width="440px">
            <el-form label-width="70px" size="default" class="settings-form">
              <el-form-item label="标签">
                <el-select
                  v-model="classInfoForm.tags"
                  multiple
                  filterable
                  allow-create
                  default-first-option
                  placeholder="如：重点班 / 校企合作"
                  style="width: 100%"
                >
                  <el-option v-for="t in classTagOptions" :key="t" :label="t" :value="t" />
                </el-select>
              </el-form-item>
              <el-form-item label="备注">
                <el-input v-model="classInfoForm.notes" type="textarea" :rows="3" placeholder="班级情况、需要长期盯的事（可留空）" />
              </el-form-item>
            </el-form>
            <template #footer>
              <el-button @click="classInfoOpen = false">取消</el-button>
              <el-button type="primary" @click="saveClassInfo">保存</el-button>
            </template>
          </el-dialog>

        </el-card>

        <el-card v-if="section !== 'lock'" id="sec-semester" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">学期与摸排</span>
            </div>
          </template>
          <el-form label-width="76px" size="default" class="settings-form class-term-form">
            <SettingsRow
              label="当前学期"
              description="由页面顶部的「工作范围」统一切换"
              :value="settingsForm.semesterLabel || '未设置'"
            />
            <el-form-item label="开学日期">
              <el-date-picker
                v-model="settingsForm.semesterStart"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="本学期开学日期（用于计算课表周次）"
                style="width: 100%"
              />
            </el-form-item>
            <el-form-item label="心理摸排">
              <el-radio-group v-model="settingsForm.psychPeriod" class="psych-options">
                <el-radio-button value="month">📅 按月摸排</el-radio-button>
                <el-radio-button value="week">📆 按周摸排</el-radio-button>
              </el-radio-group>
              <div class="form-tip class-term-hint">每个周期全员摸排一次</div>
            </el-form-item>
          </el-form>
        </el-card>
        <!-- ── 显示（批次九：原独立一栏，并进「基本信息」）──
             它只有一个三选一，占一整栏九成是留白。 -->
        <!--
          🚨 预警规则卡在批次六**整卡撤掉**（原模板 :190-240、逻辑 :1160-1231）。
          它不是"太啰嗦"，是**那些开关根本不生效**：
            · 写入的 `settings.alertRules.disabled` 全项目没有一个读者
              —— scanAlerts 只认规则定义里的 `rule.enabled`（utils/alertRules.js）；
            · 阈值改完看着"即时生效"，可那 5 个键的默认值本来就写在各 condition
              里（`?? 2.0 / 7 / 14 / 3 / 80`，riskRadar 里同理），页面上那份是
              第二次抄写。一个改不动的开关比一句啰嗦的话更伤信任。
          老用户库里已存的 `settings.alertRules` 仍然被读取（阈值照旧生效），
          这里只是不再提供"改"的界面：不迁移、不清理、不写 SCHEMA_VERSION。
        -->
        <!-- ── 界面锁（2.4）──
             这张卡是"跳过设锁就永远没法再开""设了没法改/没法关""忘了 PIN 无解"
             三件事的唯一出口（原先一件都没有，只剩 LockScreen 里那句
             「跳过后随时可在『设置 → 应用锁』里再开」的空承诺）。
             状态一律以主进程的 lock.json 为准（哈希只在那边算），这里只显示布尔。 -->
        <el-card v-if="section !== 'profile'" id="sec-lock" shadow="never" class="settings-card">
          <SettingsRow
            label="界面锁"
            description="启动、唤醒或离开电脑后要求输入 4~6 位 PIN；只保护本机访问，不加密数据。"
            :value="lockState.pinSet ? '已开启' : '未开启'"
            :action-label="lockState.pinSet ? '管理' : '开启'"
            action-aria-label="管理界面锁"
            @action="openLockManager"
          />

          <el-dialog
            v-model="lockManageOpen"
            :title="lockForm.mode === 'set' ? '开启界面锁' : '界面锁'"
            width="520px"
            append-to-body
            destroy-on-close
            @closed="resetLockManager"
          >
            <div class="lock-manager">
              <div class="lock-manager__status" :class="{ 'is-on': lockState.pinSet }">
                <span class="lock-manager__icon"><el-icon><Lock /></el-icon></span>
                <div>
                  <strong>{{ lockState.pinSet ? '本机访问已受保护' : '尚未设置访问 PIN' }}</strong>
                  <p>{{ lockState.pinSet ? '输入正确 PIN 后才能进入工作台。' : '设置后，启动或唤醒电脑时会先看到锁屏。' }}</p>
                </div>
              </div>

              <section v-if="lockState.pinSet" class="lock-manager__section">
                <div class="lock-manager__section-title">锁定时机</div>
                <div class="pref-row">
                  <span class="pref-row__label">启动时要求解锁</span>
                  <el-switch v-model="lockPolicy.startupLock" aria-label="启动时要求解锁" @change="saveLockPolicy" />
                </div>
                <div class="pref-row">
                  <span class="pref-row__label">休眠 / 唤醒后锁定</span>
                  <el-switch v-model="lockPolicy.lockOnResume" aria-label="休眠或唤醒后锁定" @change="saveLockPolicy" />
                </div>
                <div class="pref-row">
                  <span class="pref-row__label">离开后自动锁定</span>
                  <el-select v-model="lockPolicy.idleMinutes" style="width: 130px" aria-label="离开后自动锁定时间" @change="saveLockPolicy">
                    <el-option :value="0" label="关闭" />
                    <el-option :value="5" label="5 分钟" />
                    <el-option :value="10" label="10 分钟" />
                    <el-option :value="15" label="15 分钟" />
                    <el-option :value="30" label="30 分钟" />
                  </el-select>
                </div>
              </section>

              <section v-if="lockState.pinSet && !lockForm.mode" class="lock-manager__section">
                <div class="lock-manager__section-title">PIN 与恢复</div>
                <div class="lock-manager__actions">
                  <el-button @click="startLockMode('change')">修改 PIN</el-button>
                  <el-button type="danger" plain @click="startLockMode('clear')">关闭界面锁</el-button>
                </div>
                <p v-if="!lockState.hasRecovery" class="lock-manager__hint">
                  当前锁由旧版本设置，没有找回码。修改一次 PIN 后会补发一张。
                </p>
                <p v-else class="lock-manager__hint">
                  找回码只在设置或修改 PIN 时显示一次。忘记 PIN 时可据此解除界面锁，学生数据不会受影响。
                </p>
              </section>

              <section v-if="lockForm.mode" class="lock-form">
                <div class="lock-manager__section-title">
                  {{ lockForm.mode === 'set' ? '设置访问 PIN' : lockForm.mode === 'change' ? '修改 PIN' : '关闭界面锁' }}
                </div>
                <div v-if="lockForm.mode !== 'set'" class="lock-field-row">
                  <el-input
                    v-model="lockForm.currentPin"
                    type="password"
                    inputmode="numeric"
                    maxlength="6"
                    placeholder="当前 PIN"
                  />
                </div>
                <div v-if="lockForm.mode !== 'clear'" class="lock-field-row">
                  <el-input
                    v-model="lockForm.pin"
                    type="password"
                    inputmode="numeric"
                    maxlength="6"
                    placeholder="新 PIN（4~6 位数字）"
                  />
                  <el-input
                    v-model="lockForm.pin2"
                    type="password"
                    inputmode="numeric"
                    maxlength="6"
                    placeholder="再输一次"
                    @keyup.enter="submitLockForm"
                  />
                </div>
                <p class="lock-form__err" role="alert">{{ lockForm.error }}</p>
              </section>

              <div v-if="lockIssuedCode" class="lock-issued">
                <p>新的找回码（<strong>只显示这一次</strong>，请抄下来放好）：<code>{{ lockIssuedCode }}</code></p>
                <p>忘记 PIN 时用它清掉界面锁，学生数据、谈话记录一条都不会动。</p>
                <el-button link size="small" @click="lockIssuedCode = ''">我已抄下，收起</el-button>
              </div>
            </div>

            <template #footer>
              <el-button :disabled="lockForm.busy" @click="lockManageOpen = false">关闭</el-button>
              <template v-if="lockForm.mode">
                <el-button :disabled="lockForm.busy" @click="closeLockForm">取消</el-button>
                <el-button type="primary" :loading="lockForm.busy" @click="submitLockForm">
                  {{ lockForm.mode === 'clear' ? '确认关闭' : '确认保存' }}
                </el-button>
              </template>
            </template>
          </el-dialog>
        </el-card>
</template>

<script setup>
import { ref, computed, nextTick, onBeforeUnmount, onMounted, toRefs } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SCHOOL_DEPARTMENTS } from '../../utils/constants/school'
import { GRADES } from '../../utils/constants/dict'
import { CADRE_POSITIONS } from '../../utils/constants/status'
import SettingsRow from './SettingsRow.vue'

const props = defineProps({
  ctx: { type: Object, required: true },
  /** all = 兼容旧用法；profile = 只看资料；lock = 只看安全 */
  section: { type: String, default: 'all' }
})
const {
  isCadre,
  cadreClassName,
  cadreProfile,
  cadreIdentityLocked,
  setCadreProfile,
  settingsForm,
  profileFormOpen,
  toggleProfileForm,
  gradeText,
  classesText,
  classRows,
  newClassName,
  addClass,
  unregisterClass,
  classInfoOpen,
  classInfoForm,
  classTagOptions,
  openClassInfo,
  saveClassInfo,
  lockState,
  lockPolicy,
  saveLockPolicy,
  lockIssuedCode,
  lockForm,
  openLockForm,
  closeLockForm,
  submitLockForm
} = toRefs(props.ctx)

const classCardEl = ref(null)
const addClassOpen = ref(false)
const lockManageOpen = ref(false)
const profileMeta = computed(() => {
  const place = [settingsForm.value.school, settingsForm.value.department].filter(Boolean).join(' · ')
  const scope = [gradeText.value, classesText.value].filter(Boolean).join(' · ')
  return [place, scope].filter(Boolean).join(' · ') || '补充学校、学院和负责范围'
})
const classRowsView = computed(() => {
  const rows = Array.isArray(classRows.value) ? classRows.value : []
  if (!isCadre.value) return rows
  const name = String(cadreClassName.value || '').trim()
  if (!name) return []
  const current = rows.filter(c => c.className === name)
  return current.length ? current : [{ className: name, registered: true, total: 0 }]
})
const studentTotal = computed(() =>
  classRowsView.value.reduce((sum, c) => sum + (Number(c.total) || 0), 0)
)
function submitAddClass() {
  const name = String(newClassName.value || '').trim()
  if (!name) return
  addClass.value()
  if (!String(newClassName.value || '').trim()) addClassOpen.value = false
}
function handleClassCommand(command, row) {
  if (command === 'open') openClassInfo.value(row)
  if (command === 'unregister') unregisterClass.value(row.className)
}
function openLockManager() {
  if (lockState.value.pinSet) closeLockForm.value()
  else openLockForm.value('set')
  lockManageOpen.value = true
}
function startLockMode(mode) {
  openLockForm.value(mode)
}
function resetLockManager() {
  closeLockForm.value()
}
const route = useRoute()
const router = useRouter()
async function focusClassCard() {
  await router.replace({ query: { ...route.query, tab: 'profile' } })
  await nextTick()
  const el = classCardEl.value?.$el || classCardEl.value
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function onSettingsAction(event) {
  const name = event?.detail?.name
  if (name === 'open-lock') openLockManager()
  if (name === 'focus-class') focusClassCard()
  if (name === 'add-class') {
    focusClassCard()
    addClassOpen.value = true
  }
}

onMounted(() => window.addEventListener('settings:action', onSettingsAction))
onBeforeUnmount(() => window.removeEventListener('settings:action', onSettingsAction))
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
.card-hint {
  font-size: 12.5px; color: var(--text-3); line-height: 1.7;
  margin: -4px 0 14px;
}
.profile-card :deep(.el-collapse) { border: none; }
.profile-card :deep(.el-collapse-item__wrap) { border: none; }
.profile-collapse { margin-top: 8px; padding-top: 4px; border-top: 1px solid var(--line-2); }
.profile-collapse :deep(.el-collapse-item__header) { display: none; }
.class-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 52px;
  color: var(--text-3);
  font-size: 12.5px;
}
.class-summary__actions { display: flex; align-items: center; gap: 8px; flex: none; }
.class-row__name { font-size: 14px; font-weight: 600; color: var(--text-1); }
.class-row__tag {
  font-size: 11px; padding: 1px 8px; border-radius: 99px;
  color: var(--warn-ink); background: var(--warn-soft);
}
.class-row__count { font-size: 12.5px; color: var(--text-2); white-space: nowrap; }
.class-rows__empty { font-size: 12.5px; color: var(--text-mute); padding: 10px 2px; }
.class-drawer__search { margin-bottom: 12px; }
.class-drawer__list { display: flex; flex-direction: column; gap: 8px; }
.class-drawer__row {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 12px; border-radius: 10px;
  background: var(--card-2); border: 1px solid var(--line-2);
}
.class-drawer__main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.class-add { display: flex; gap: 8px; }
.class-add--drawer { margin-bottom: 14px; }
.class-add__input { max-width: 320px; }
.class-term-panel {
  margin-top: 16px; padding-top: 14px;
  border-top: 1px solid var(--line-2);
}
.class-term-head {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  margin-bottom: 12px;
}
.class-term-title { font-size: 13.5px; font-weight: var(--weight-sb); color: var(--text-1); }
.class-term-form :deep(.el-form-item:last-child) { margin-bottom: 0; }
.class-term-hint { width: 100%; }
.form-readonly {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 13px; color: var(--text-2);
}
.settings-form :deep(.el-form-item) { margin-bottom: 16px; }
.settings-form :deep(.el-form-item__label) { font-size: 13px; color: var(--text-2); font-weight: 500; }
.form-tip { font-size: 12px; color: var(--text-3); margin-top: 6px; line-height: 1.6; }
.psych-options :deep(.el-radio-button__inner) { padding: 9px 14px; }
@media (max-width: 760px) {
  .class-rows { grid-template-columns: 1fr; }
}
.pref-row { display: flex; align-items: center; gap: 10px; margin-top: 16px; }
.pref-row__label { font-size: 13.5px; color: var(--text-2); }
.lock-field-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; }
.lock-field-row :deep(.el-input) { flex: 1 1 180px; }
.lock-form { margin-top: 4px; padding: 14px; background: var(--card-2); border-radius: var(--r-md); }
.lock-form__err { color: var(--danger-ink); font-size: 12.5px; margin: 6px 0 0; min-height: 17px; }
.lock-issued {
  margin-top: 12px; padding: 10px 12px; border-radius: 10px;
  background: var(--warn-soft); border: 1px solid var(--warn-line);
}
.lock-issued code {
  font-size: 18px; font-weight: 700; letter-spacing: 3px;
  user-select: all; -webkit-user-select: all;
}
.lock-issued p { margin: 0 0 4px; font-size: 12.5px; color: var(--text-2); }
.lock-issued p:last-child { margin-bottom: 0; }
.lock-manager { display: flex; flex-direction: column; gap: 14px; }
.lock-manager__status {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--card-2);
}
.lock-manager__status.is-on { border-color: var(--accent-line); background: var(--accent-soft); }
.lock-manager__icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--accent-ink);
}
.lock-manager__status strong { color: var(--text-1); font-size: var(--fs-sm); }
.lock-manager__status p { margin: 3px 0 0; color: var(--text-3); font-size: var(--fs-xs); line-height: 1.55; }
.lock-manager__section { padding-top: 2px; }
.lock-manager__section-title {
  color: var(--text-3);
  font-size: 11.5px;
  font-weight: var(--weight-sb);
  letter-spacing: .04em;
}
.lock-manager__actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.lock-manager__hint { margin: 10px 0 0; color: var(--text-3); font-size: var(--fs-xs); line-height: 1.6; }
.class-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px;
  margin: 6px 0 12px;
}
.class-chip {
  display: flex;
  align-items: stretch;
  min-width: 0;
  min-height: 42px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: var(--card-2);
  overflow: hidden;
  transition: border-color var(--dur-fast) var(--ease), background-color var(--dur-fast) var(--ease);
}
.class-chip:hover {
  border-color: var(--accent-line);
  background: var(--card);
}
.class-chip__main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  min-height: 40px;
  padding: 8px 10px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.class-chip__status {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ok);
  box-shadow: 0 0 0 3px var(--ok-soft);
}
.class-chip__status.is-unregistered {
  background: var(--warn);
  box-shadow: 0 0 0 3px var(--warn-soft);
}
.class-chip__name {
  min-width: 0;
  overflow: hidden;
  color: var(--text-1);
  font-size: var(--fs-xs);
  font-weight: var(--weight-sb);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.class-chip__count {
  color: var(--text-3);
  font-size: var(--fs-2xs);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.class-chip__more {
  display: grid;
  place-items: center;
  width: 34px;
  border: 0;
  border-left: 1px solid var(--line-2);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.class-chip__more:hover { color: var(--accent-ink); background: var(--accent-soft); }
.class-grid__empty {
  grid-column: 1 / -1;
  padding: 18px;
  border: 1px dashed var(--line);
  border-radius: var(--r-sm);
  color: var(--text-3);
  font-size: var(--fs-xs);
  text-align: center;
}
.class-add-button { margin-top: 2px; }
.class-add-popover__label {
  margin-bottom: 8px;
  color: var(--text-2);
  font-size: var(--fs-xs);
}
.class-add-popover__actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 10px;
}
</style>
