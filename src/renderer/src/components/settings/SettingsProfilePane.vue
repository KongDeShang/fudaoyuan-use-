/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
      <!-- 身份信息：摘要条常驻，编辑表单折叠展开 -->
        <el-card id="sec-profile" shadow="never" class="settings-card profile-card">
          <button type="button" class="profile-brief profile-brief--clickable" :aria-expanded="profileFormOpen.includes('form')" aria-controls="profile-form-panel" @click="toggleProfileForm">
            <div class="profile-brief__avatar">{{ briefInitial }}</div>
            <div class="profile-brief__info">
              <div class="profile-brief__name">{{ settingsForm.userName || '未设置姓名' }}</div>
              <div class="profile-brief__meta">
                {{ [settingsForm.school, settingsForm.department].filter(Boolean).join(' · ') || '学校 · 学院' }}
              </div>
              <div class="profile-brief__scope">
                管理：{{ gradeText || '—' }} {{ classesText || '—' }}
              </div>
            </div>
            <span class="profile-brief__edit">{{ profileFormOpen.includes('form') ? '收起 ▴' : '编辑 ▸' }}</span>
          </button>
          <div class="profile-facts">
            <div class="profile-facts__item">
              <span>学校</span>
              <strong>{{ settingsForm.school || '未填写' }}</strong>
            </div>
            <div class="profile-facts__item">
              <span>学院</span>
              <strong>{{ settingsForm.department || '未填写' }}</strong>
            </div>
            <div class="profile-facts__item">
              <span>管理年级</span>
              <strong>{{ gradeText || '未填写' }}</strong>
            </div>
            <div class="profile-facts__item">
              <span>管理班级</span>
              <strong>{{ classesText || '未填写' }}</strong>
            </div>
          </div>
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
                  <span class="form-readonly" style="margin-left: 12px; font-size: 12px; color: var(--text-3)">
                    决定对话里你的动画头像
                  </span>
                </el-form-item>
                <el-form-item label="管理年级">
                  <el-select v-model="settingsForm.grade" multiple filterable allow-create default-first-option placeholder="选择管理年级（可多选）" style="width: 100%">
                    <el-option v-for="g in GRADES" :key="g" :label="g" :value="g" />
                  </el-select>
                </el-form-item>
                <el-form-item label="管理班级">
                  <!-- 这里原先是一个多选下拉（选项来自 store.classList，即"学生表里
                       出现过的班名"）—— 那个下拉**只能选已经存在的班**，新建的班
                       根本选不出来，allow-create 存进去之后也没有任何地方能改它。
                       改成只读一行 + 指向下面的「班级清单」：新建、改名、登记班主任
                       都归那一张卡管，一处编辑。 -->
                  <span class="form-readonly">
                    {{ classesText || '还没有登记班级' }}
                    <el-button link type="primary" size="small" @click="focusClassCard">去班级清单 ▸</el-button>
                  </span>
                </el-form-item>
                <el-form-item>
                  <span class="form-autosave">改动自动保存，无需点按钮</span>
                </el-form-item>
              </el-form>
            </el-collapse-item>
          </el-collapse>

        </el-card>
        <!-- ── 班级与学期（M4）──
             班级清单、班级档案、当前学期、摸排周期都是同一组"我正在带哪批学生"
             的上下文；分成两张卡只会让常用栏显得更长。 -->
        <el-card id="sec-class" ref="classCardEl" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🏫 班级概览</span>
              <span class="card-badge">{{ classRows.length }} 个班 · {{ studentTotal }} 名学生</span>
            </div>
          </template>

          <!-- 批次九：三行压成一句。原先那三行里，「未登记」「认领」这两个词
               在下面那份班级清单的按钮上本来就会写，卡面先说一遍等于让人先学一遍术语。 -->
          <p class="card-hint">
            这里登记的班级会出现在首页和全站的班级筛选里；从学生名单带进来的班名会自动出现在这里。
          </p>

          <div class="class-rows">
            <div v-for="c in visibleClassRows" :key="c.className" class="class-row">
              <div class="class-row__main">
                <span class="class-row__name">{{ c.className }}</span>
                <span v-if="!c.registered" class="class-row__tag">未登记</span>
              </div>
              <span class="class-row__count">{{ c.total }} 人</span>
              <div class="class-row__ops">
                <el-button link type="primary" size="small" @click="openClassInfo(c)">
                  {{ c.registered ? '档案' : '登记' }}
                </el-button>
                <el-button
                  v-if="c.registered"
                  link
                  type="info"
                  size="small"
                  @click="unregisterClass(c.className)"
                >取消登记</el-button>
              </div>
            </div>
            <div v-if="!classRows.length" class="class-rows__empty">
              还没有班级。在下面输入班名添加，或者直接导入学生名单。
            </div>
          </div>
          <div v-if="classRows.length > CLASS_PREVIEW_LIMIT" class="class-more">
            <el-button link type="primary" @click="classListOpen = true">
              查看全部 {{ classRows.length }} 个班
            </el-button>
          </div>

          <div class="class-add">
            <el-input
              v-model="newClassName"
              placeholder="班名，如 2024级计算机1班"
              maxlength="40"
              class="class-add__input"
              @keyup.enter="addClass"
            />
            <el-button type="primary" @click="addClass">
              <el-icon><Plus /></el-icon> 添加班级
            </el-button>
          </div>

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

          <el-drawer v-model="classListOpen" title="全部班级" size="420px" append-to-body>
            <el-input
              v-model="classQuery"
              clearable
              placeholder="搜索班级名称"
              aria-label="搜索班级名称"
              class="class-drawer__search"
            >
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
            <div class="class-drawer__list">
              <div v-for="c in drawerClassRows" :key="c.className" class="class-drawer__row">
                <div class="class-drawer__main">
                  <span class="class-row__name">{{ c.className }}</span>
                  <span v-if="!c.registered" class="class-row__tag">未登记</span>
                </div>
                <span class="class-row__count">{{ c.total }} 人</span>
                <el-button link type="primary" size="small" @click="openClassInfo(c)">
                  {{ c.registered ? '档案' : '登记' }}
                </el-button>
              </div>
              <div v-if="!drawerClassRows.length" class="class-rows__empty">没有匹配的班级</div>
            </div>
          </el-drawer>
        </el-card>

        <el-card id="sec-semester" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">📅 学期与摸排</span>
              <span class="card-term-note">改动自动保存</span>
            </div>
          </template>
          <el-form label-width="76px" size="default" class="settings-form class-term-form">
            <el-form-item label="当前学期">
              <el-select v-model="settingsForm.semesterLabel" placeholder="选择学年学期" style="width: 100%">
                <el-option v-for="opt in semesterOptions" :key="opt" :label="opt" :value="opt" />
              </el-select>
            </el-form-item>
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
        <el-card id="sec-lock" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🔒 界面锁</span>
              <span class="card-badge">{{ lockState.pinSet ? '已开启' : '未开启' }}</span>
            </div>
          </template>

          <p class="form-readonly" style="display:block; line-height:1.7">
            启用后，启动 / 休眠唤醒 / 离开一段时间时会要求输 4~6 位 PIN —— 挡的是
            "顺手点开这台电脑的人"。它不加密数据（本机数据库文件仍可被 SQLite 工具直接打开），
            所以忘了 PIN 也丢不了数据：用设置时签发的「找回码」清掉锁即可。
          </p>

          <!-- 自动上锁（J2）：策略存主进程 lock.json，触发判定在 main/startup/lockTriggers.js；
               没设 PIN 时不显示（策略此时无意义） -->
          <template v-if="lockState.pinSet">
            <div class="pref-row">
              <span class="pref-row__label">启动时要求解锁</span>
              <el-switch v-model="lockPolicy.startupLock" @change="saveLockPolicy" />
            </div>
            <div class="pref-row">
              <span class="pref-row__label">休眠 / 唤醒后锁定</span>
              <el-switch v-model="lockPolicy.lockOnResume" @change="saveLockPolicy" />
            </div>
            <div class="pref-row">
              <span class="pref-row__label">离开后自动锁定</span>
              <el-select v-model="lockPolicy.idleMinutes" style="width: 130px" @change="saveLockPolicy">
                <el-option :value="0" label="关闭" />
                <el-option :value="5" label="5 分钟" />
                <el-option :value="10" label="10 分钟" />
                <el-option :value="15" label="15 分钟" />
                <el-option :value="30" label="30 分钟" />
              </el-select>
            </div>
          </template>

          <!-- 启动画面上的称呼（原先只能在首启那一次填，写错了没处改） -->
          <div class="pref-row">
            <span class="pref-row__label">启动画面上的称呼</span>
            <el-input
              v-model="lockNameDraft"
              maxlength="20"
              placeholder="可留空"
              style="width: 200px"
              @change="saveLockName"
            />
          </div>

          <div class="lock-actions-row">
            <el-button v-if="!lockState.pinSet" type="primary" @click="openLockForm('set')">
              启用界面锁
            </el-button>
            <template v-else>
              <el-button @click="openLockForm('change')">修改 PIN</el-button>
              <el-button @click="openLockForm('clear')">关闭界面锁</el-button>
            </template>
            <span v-if="lockState.pinSet && !lockState.hasRecovery" class="form-readonly" style="display:inline">
              这台的锁是旧版本设的，没有找回码 —— 改一次 PIN 就会补发一张。
            </span>
          </div>

          <!-- 找回码：只在主进程刚签发的那一次显示（之后只剩哈希，取不回来） -->
          <div v-if="lockIssuedCode" class="lock-issued">
            <p>新的找回码（<strong>只显示这一次</strong>，请抄下来放好）：<code>{{ lockIssuedCode }}</code></p>
            <p>忘记 PIN 时用它清掉界面锁，学生数据、谈话记录一条都不会动。</p>
            <el-button link size="small" @click="lockIssuedCode = ''">我已抄下，收起</el-button>
          </div>

          <!-- 表单：三种模式共用一套字段（set / change / clear） -->
          <div v-if="lockForm.mode" class="lock-form">
            <div v-if="lockForm.mode !== 'set'" class="lock-field-row">
              <el-input
                v-model="lockForm.currentPin"
                type="password"
                inputmode="numeric"
                maxlength="6"
                placeholder="当前 PIN"
                style="width: 160px"
              />
              <span class="form-readonly" style="display:inline">
                {{ lockForm.mode === 'clear' ? '确认身份后才会摘掉这把锁' : '换 PIN 要先验旧 PIN' }}
              </span>
            </div>
            <div v-if="lockForm.mode !== 'clear'" class="lock-field-row" style="margin-top:8px">
              <el-input
                v-model="lockForm.pin"
                type="password"
                inputmode="numeric"
                maxlength="6"
                placeholder="新 PIN（4~6 位数字）"
                style="width: 160px"
              />
              <el-input
                v-model="lockForm.pin2"
                type="password"
                inputmode="numeric"
                maxlength="6"
                placeholder="再输一次"
                style="width: 160px"
              />
            </div>
            <p class="lock-form__err">{{ lockForm.error }}</p>
            <div class="lock-actions-row">
              <el-button size="small" type="primary" :loading="lockForm.busy" @click="submitLockForm">
                确认
              </el-button>
              <el-button size="small" :disabled="lockForm.busy" @click="closeLockForm">取消</el-button>
              <span v-if="lockForm.mode !== 'clear'" class="form-readonly" style="display:inline">
                确认后会给你一张新的找回码
              </span>
            </div>
          </div>
        </el-card>
</template>

<script setup>
import { ref, computed, nextTick, toRefs } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SCHOOL_DEPARTMENTS } from '../../utils/constants/school'
import { GRADES } from '../../utils/constants/dict'

const props = defineProps({ ctx: { type: Object, required: true } })
const {
  settingsForm,
  profileFormOpen,
  toggleProfileForm,
  briefInitial,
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
  semesterOptions,
  lockState,
  lockPolicy,
  saveLockPolicy,
  lockNameDraft,
  saveLockName,
  lockIssuedCode,
  lockForm,
  openLockForm,
  closeLockForm,
  submitLockForm
} = toRefs(props.ctx)

const classCardEl = ref(null)
const CLASS_PREVIEW_LIMIT = 6
const classListOpen = ref(false)
const classQuery = ref('')
const studentTotal = computed(() =>
  classRows.value.reduce((sum, c) => sum + (Number(c.total) || 0), 0)
)
const visibleClassRows = computed(() => classRows.value.slice(0, CLASS_PREVIEW_LIMIT))
const drawerClassRows = computed(() => {
  const q = String(classQuery.value || '').trim().toLowerCase()
  if (!q) return classRows.value
  return classRows.value.filter(c => String(c.className || '').toLowerCase().includes(q))
})
const route = useRoute()
const router = useRouter()
async function focusClassCard() {
  await router.replace({ query: { ...route.query, tab: 'profile' } })
  await nextTick()
  const el = classCardEl.value?.$el || classCardEl.value
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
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
.profile-collapse { margin-top: 14px; }
.profile-collapse :deep(.el-collapse-item__header) { display: none; }
.profile-brief {
  display: flex; align-items: center; gap: 14px;
  padding: 14px 16px; margin-bottom: 16px;
  border-radius: 12px;
  background: var(--bg-sunken);
  border: 1px solid var(--line-2);
}
.profile-brief--clickable {
  cursor: pointer; transition: box-shadow .2s, border-color .15s;
  font: inherit; color: inherit; text-align: left; width: 100%;
}
.profile-brief--clickable:hover { box-shadow: 0 2px 10px rgba(0,0,0,.05); }
.profile-brief__avatar {
  width: 48px; height: 48px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--accent, #6B8AFF), var(--signal, #22D3EE));
  color: var(--accent-contrast); font-size: 20px; font-weight: 700;
}
.profile-brief__info { min-width: 0; }
.profile-brief__name { font-size: 16px; font-weight: 700; color: var(--text-1); }
.profile-brief__meta { font-size: 12.5px; color: var(--text-2); margin-top: 2px; }
.profile-brief__scope { font-size: 12px; color: var(--accent-ink); margin-top: 3px; }
.profile-brief__edit {
  margin-left: auto; font-size: 12.5px; color: var(--accent-ink);
  font-weight: 600; white-space: nowrap; flex-shrink: 0;
}
.profile-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 18px;
  padding: 2px 2px 12px;
}
.profile-facts__item { min-width: 0; }
.profile-facts__item span {
  display: block;
  font-size: 11.5px;
  color: var(--text-3);
  margin-bottom: 2px;
}
.profile-facts__item strong {
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.class-rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}
.class-row {
  display: flex; align-items: center; gap: 10px;
  min-height: 44px; padding: 8px 10px; border-radius: var(--r-sm, 10px);
  background: var(--card-2, #fafafa);
}
.class-row__main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.class-row__name { font-size: 14px; font-weight: 600; color: var(--text-1); }
.class-row__tag {
  font-size: 11px; padding: 1px 8px; border-radius: 99px;
  color: var(--warn-ink); background: var(--warn-soft);
}
.class-row__count { font-size: 12.5px; color: var(--text-2); white-space: nowrap; }
.class-row__ops { display: flex; align-items: center; gap: 2px; }
.class-rows__empty { font-size: 12.5px; color: var(--text-mute); padding: 10px 2px; }
.class-more { margin: -4px 0 12px; text-align: right; }
.class-drawer__search { margin-bottom: 12px; }
.class-drawer__list { display: flex; flex-direction: column; gap: 8px; }
.class-drawer__row {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 12px; border-radius: 10px;
  background: var(--card-2); border: 1px solid var(--line-2);
}
.class-drawer__main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.class-add { display: flex; gap: 8px; }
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
.class-term-note { font-size: 12px; color: var(--text-3); white-space: nowrap; }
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
.lock-actions-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.lock-field-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.lock-form { margin-top: 12px; padding: 12px; background: var(--card-2, #fafafa); border-radius: 10px; }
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
</style>
