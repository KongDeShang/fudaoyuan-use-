/* ==================================================
 * 辅导员工作平台 · 系统管理
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<!--
  系统管理（B3-3 · 2026-12-17）。
  试点期只设一个管理员账号（辅导员本机），本页把账号、角色、班级与系统配置
  四块收在一处巡检；所有修改都会写「系统管理」操作日志，不静默落库。
-->
<template>
  <div class="system-admin">
    <PageHeader title="系统管理" subtitle="账号、角色、班级与系统配置巡检；所有修改都会留痕">
      <template #actions>
        <div class="system-admin__actions">
          <el-button size="small" @click="router.push('/cadre-appointments')">班干部管理</el-button>
          <el-button size="small" @click="router.push('/logs')">操作日志</el-button>
          <el-button size="small" @click="router.push('/settings')">系统设置</el-button>
        </div>
      </template>
    </PageHeader>

    <section class="system-admin__grid" aria-label="系统概览">
      <div class="system-card">
        <h2>账号</h2>
        <dl class="system-card__stats">
          <div><dt>账号总数</dt><dd>{{ accountStats.total }}</dd></div>
          <div><dt>在任</dt><dd>{{ accountStats.active }}</dd></div>
          <div><dt>已停用</dt><dd>{{ accountStats.revoked }}</dd></div>
          <div><dt>已删除</dt><dd>{{ accountStats.removed }}</dd></div>
          <div><dt>任期已到</dt><dd>{{ accountStats.expired }}</dd></div>
        </dl>
        <p class="system-card__hint">账号的新增、停用、重置密码等操作统一在「班干部管理」完成并留痕。</p>
      </div>

      <div class="system-card">
        <h2>角色</h2>
        <ul class="system-card__roles">
          <li><strong>辅导员</strong>：本机管理员，全部模块可用</li>
          <li><strong>班干部</strong>：按职务矩阵放行（共 {{ matrixCount }} 个登记模块）</li>
          <li><strong>普通学生</strong>：只读公开信息 + 本人综测/任务/申请</li>
          <li><strong>系统管理员（预留）</strong>：试点期由辅导员兼任，不单独建号</li>
        </ul>
      </div>

      <div class="system-card">
        <h2>班级</h2>
        <p class="system-card__value">{{ classNames.length }} 个班级</p>
        <div class="system-card__tags">
          <el-tag v-for="name in classNames" :key="name" size="small" effect="plain">{{ name }}</el-tag>
          <span v-if="!classNames.length" class="system-card__hint">还没有导入学生名单</span>
        </div>
      </div>
    </section>

    <section class="system-card system-card--wide" aria-labelledby="system-contact-title">
      <h2 id="system-contact-title">系统负责人 / 班级联系人</h2>
      <p class="system-card__hint">
        这里填写的联系人会显示在「使用指南 → 故障降级与联系人」，故障时按指南先导出 Excel 与花名册档案包。
      </p>
      <el-form label-position="top" class="system-contact-form" @submit.prevent>
        <el-form-item label="系统负责人（信息中心 / 平台管理员）">
          <el-input v-model="contactForm.systemOwner" maxlength="60" placeholder="例如：信息中心 李老师 · 0311-00000000" />
        </el-form-item>
        <el-form-item label="班级联系人（辅导员）">
          <el-input v-model="contactForm.classContact" maxlength="60" placeholder="例如：辅导员 王老师 · 138xxxx0000" />
        </el-form-item>
        <el-form-item label="故障降级说明（选填）">
          <el-input v-model="contactForm.downgradeNote" type="textarea" :rows="2" maxlength="200" placeholder="例如：系统故障期间先导出 Excel / 花名册档案包线下办公" />
        </el-form-item>
      </el-form>
      <div class="system-contact-form__actions">
        <el-button type="primary" @click="saveContacts">保存联系人</el-button>
        <el-button @click="resetContacts">还原</el-button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHeader from '../components/common/PageHeader.vue'
import { useAppStore } from '../stores/appStore'
import { ACCESS_MATRIX } from '../features/accessControl'
import { ACCOUNT_STATUS, isTermExpired, readCadreAccounts } from '../utils/cadreAccounts'

const store = useAppStore()
const router = useRouter()

const accounts = computed(() => readCadreAccounts(store.settings).accounts)
const accountStats = computed(() => {
  const list = accounts.value
  return {
    total: list.length,
    active: list.filter((a) => a.status === ACCOUNT_STATUS.ACTIVE).length,
    revoked: list.filter((a) => a.status === ACCOUNT_STATUS.REVOKED).length,
    removed: list.filter((a) => a.status === ACCOUNT_STATUS.REMOVED).length,
    expired: list.filter((a) => a.status === ACCOUNT_STATUS.ACTIVE && isTermExpired(a)).length
  }
})

const matrixCount = computed(() => Object.keys(ACCESS_MATRIX).length)

const classNames = computed(() => {
  const names = new Set()
  for (const s of store.students || []) {
    const name = String(s?.class || '').trim()
    if (name) names.add(name)
  }
  for (const a of accounts.value) {
    const name = String(a.className || '').trim()
    if (name) names.add(name)
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
})

const contactForm = reactive({
  systemOwner: '',
  classContact: '',
  downgradeNote: ''
})

function loadContacts() {
  const saved = store.settings?.supportContacts || {}
  contactForm.systemOwner = String(saved.systemOwner || '')
  contactForm.classContact = String(saved.classContact || '')
  contactForm.downgradeNote = String(saved.downgradeNote || '')
}
loadContacts()

function resetContacts() {
  loadContacts()
}

function saveContacts() {
  const next = {
    systemOwner: String(contactForm.systemOwner || '').trim(),
    classContact: String(contactForm.classContact || '').trim(),
    downgradeNote: String(contactForm.downgradeNote || '').trim(),
    updatedAt: new Date().toISOString()
  }
  store.settings = { ...(store.settings || {}), supportContacts: next }
  store.markDirty?.('settings')
  store.addLog?.({
    module: '系统管理',
    action: '配置',
    target: '系统负责人 / 班级联系人',
    detail: `系统负责人：${next.systemOwner || '未填写'}；班级联系人：${next.classContact || '未填写'}`
  })
  ElMessage.success('联系人与降级说明已保存')
}
</script>

<style scoped>
.system-admin {
  max-width: var(--content-max-wide);
  margin: 0 auto;
  padding: var(--sp-4) var(--sp-5) var(--sp-8);
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}
.system-admin__actions {
  display: flex;
  gap: var(--sp-2);
  flex-wrap: wrap;
}
.system-admin__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sp-3);
}
.system-card {
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  padding: var(--sp-4);
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.system-card--wide { width: 100%; }
.system-card h2 {
  margin: 0;
  font-size: var(--fs-h3);
  color: var(--text-1);
}
.system-card__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-2);
  margin: 0;
}
.system-card__stats dt {
  font-size: var(--fs-2xs);
  color: var(--text-3);
}
.system-card__stats dd {
  margin: 2px 0 0;
  font-size: 22px;
  font-weight: 600;
  color: var(--text-1);
}
.system-card__roles {
  margin: 0;
  padding-left: 18px;
  line-height: 1.8;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.system-card__value {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
  color: var(--text-1);
}
.system-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.system-card__hint {
  margin: 0;
  font-size: var(--fs-2xs);
  line-height: 1.6;
  color: var(--text-mute);
}
.system-contact-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-3);
}
.system-contact-form :deep(.el-form-item:nth-child(3)) {
  grid-column: 1 / -1;
}
.system-contact-form__actions {
  display: flex;
  gap: var(--sp-2);
}
@media (max-width: 900px) {
  .system-admin__grid { grid-template-columns: 1fr; }
  .system-contact-form { grid-template-columns: 1fr; }
}
</style>
