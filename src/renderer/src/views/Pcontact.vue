/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="pcontact-view">
    <PageHeader title="家长联系" />
    <ListToolbar>
      <template #filters>
          <!-- 同往届毕业生页：占位文案不是可访问名 -->
          <el-input v-model="ui.searchName" placeholder="搜索学生姓名" aria-label="搜索学生姓名" clearable size="small" style="width: 180px">
                    <template #prefix><el-icon aria-hidden="true"><Search /></el-icon></template>
                  </el-input>
          <el-select v-if="canPickClass" v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
                    <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
                  </el-select>
      </template>
      <template #actions>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增记录
                  </el-button>
      </template>
    </ListToolbar>

    <!-- P11：批量登记家长联系（多选学生 → 同一次沟通记录） -->
    <BatchBar
      :student-options="batchStudents"
      :fields="batchFields"
      title="批量登记家长联系"
      @submit="onBatchSubmit"
    />

    <!-- 班级卡片 -->
    <div v-if="classGroups.length" class="pcontact-groups">
      <div
        v-for="g in classGroups"
        :key="g.className"
        class="pcontact-card"
        v-activate @click="openClass(g.className)"
      >
        <div class="pcontact-card__head">
          <span class="pcontact-card__name">{{ g.className }}</span>
        </div>
        <div class="pcontact-card__stats">
          <span class="pcontact-card__stat">联系 {{ g.records.length }} 次</span>
          <span class="pcontact-card__stat">学生 {{ g.students.length }} 人</span>
        </div>
        <div class="pcontact-card__last">最近联系 {{ g.lastDate }}</div>
      </div>
    </div>
    <EmptyState v-else icon="Phone" title="暂无家长联系记录" description="点击上方按钮新增记录">
      <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
    </EmptyState>

    <!-- 班级抽屉：该班学生列表 -->
    <el-drawer v-model="classDrawer" :title="classDrawerName" size="420px">
      <div v-if="classStudents.length" class="pcontact-student-list">
        <div
          v-for="s in classStudents"
          :key="s.studentName"
          class="pcontact-student"
          :class="{ 'pcontact-student--hit': s.hit }"
          v-activate @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" size="small" />
          <div class="pcontact-student__info">
            <div class="pcontact-student__meta">联系 {{ s.count }} 次 · 最近 {{ s.lastDate }}</div>
          </div>
          <el-icon class="pcontact-student__arrow"><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-else icon="Phone" title="该班暂无记录" description="点击上方「新增记录」录入" />
    </el-drawer>

    <!-- 学生抽屉：联系记录时间线 -->
    <el-drawer v-model="studentDrawer" size="520px">
      <template #header>
        <div class="pcontact-student-drawer-head">
          <AvatarChip :name="studentDrawerName" size="small" />
          <div class="pcontact-student-drawer-head__info">
            <div class="pcontact-student-drawer-head__meta">共联系 {{ studentRecords.length }} 次</div>
          </div>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">
            <el-icon><Plus /></el-icon> 新增记录
          </el-button>
        </div>
      </template>
      <div v-if="studentRecords.length" class="pcontact-timeline">
        <el-timeline>
          <el-timeline-item
            v-for="r in studentRecords"
            :key="r.id"
            :timestamp="r.date"
            placement="top"
            :type="r.result === '已解决' ? 'success' : r.result === '待跟进' ? 'warning' : 'primary'"
          >
            <div class="tl-card">
              <div class="tl-card__head">
                <span class="tl-tag">{{ r.way || '电话' }}</span>
                <StatusBadge :label="r.result || '已联系'" :variant="r.result === '已解决' ? 'success' : r.result === '待跟进' ? 'warning' : 'info'" />
                <span class="tl-card__topic">{{ r.topic || '未填写话题' }}</span>
                <div class="tl-card__actions">
                  <el-button link size="small" @click="openEdit(r)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
                </div>
              </div>
              <div v-if="r.content" class="tl-card__content">
                <SensitiveText :value="r.content" field="content" label="联系内容" module="pcontact" module-label="家长联系" sensitive />
              </div>
              <div v-if="r.feedback" class="tl-card__feedback">
                家长反馈：<SensitiveText :value="r.feedback" field="feedback" label="家长反馈" module="pcontact" module-label="家长联系" sensitive />
              </div>
              <div v-if="r.notes" class="tl-card__notes">
                备注：<SensitiveText :value="r.notes" field="notes" label="联系备注" module="pcontact" module-label="家长联系" sensitive />
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="Phone" title="该生暂无联系记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">新增记录</el-button></template>
      </EmptyState>
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceClassSync } from '../utils/workspaceContext'
import { PCONTACT_WAYS, PCONTACT_RESULTS } from '../utils/constants/status'
import { useCrud } from '../utils/useCrud'
import { useGroupDrill } from '../utils/useGroupDrill'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import BatchBar from '../components/batch/BatchBar.vue'
import { uid } from '../utils/dates'
import { applyBatchEntry, batchStudentOptions } from '../utils/batchEntry'
import EditorModal from '../components/modal/EditorModal.vue'
import SensitiveText from '../components/common/SensitiveText.vue'

const store = useAppStore()

// 筛选状态走共享存储（模块 E）：切页回来筛选不丢。一律用 ui.xxx（reactive 属性）。
const ui = useViewState('pcontact', { filterClass: '', searchName: '' })
const { canPickClass } = useWorkspaceClassSync(ui)

// date 默认取当天 —— **必须是函数、每次调用现算**。写成模块级常量时，`today()`
// 只在 import 那次求值，软件开着不关，隔天新增出的记录日期仍停在"开机那天"。
const baseDefaults = () => ({ studentName: '', date: today(), way: '电话', topic: '', content: '', feedback: '', result: '已联系', notes: '' })
const { editorRef, editingId, formData, openAdd, openAddFor, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'pcontact',
  idPrefix: 'pct',
  touch: true,
  messages: { added: '记录已添加', updated: '记录已更新' },
  subject: '家校联系记录',
  describe: (r) => [r.studentName, r.way].filter(Boolean).join(' · '),
  defaults: () => baseDefaults()
})

// 预填学生新增统一走 useCrud 的 openAddFor（按 defaults 重置后再覆盖姓名）。

// 方式 / 结果的选项从 constants/status.js 取 —— 学生档案抽屉里的编辑框用同一份
// （以前各写一份，抽屉那份是「面谈/电话/线上」和「已联系/未接通/已反馈」，
// 既选不到这里写的「已解决/待跟进」，存进去的值这里的颜色判定也不认识）
// ---- P11 批量登记 ----
const batchStudents = computed(() => batchStudentOptions(store))

const batchFields = [
  { key: 'date', label: '日期', type: 'date' },
  { key: 'way', label: '方式', type: 'select', options: PCONTACT_WAYS },
  { key: 'topic', label: '话题', type: 'input', placeholder: '沟通话题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '沟通内容（批量共用）' },
  { key: 'feedback', label: '家长反馈', type: 'textarea', rows: 2 },
  { key: 'result', label: '结果', type: 'select', options: PCONTACT_RESULTS },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

function onBatchSubmit ({ names, ids, values }) {
  const created = applyBatchEntry(store, {
    collection: 'pcontact',
    names,
    ids,
    values,
    make: (v) => ({ ...v, id: uid('pct'), createdAt: new Date().toISOString() })
  })
  ElMessage.success(`已为 ${created.length} 名学生登记家长联系`)
}

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'way', label: '方式', type: 'select', options: PCONTACT_WAYS },
  { key: 'topic', label: '话题', type: 'input', placeholder: '沟通话题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '沟通内容' },
  { key: 'feedback', label: '家长反馈', type: 'textarea', rows: 2 },
  { key: 'result', label: '结果', type: 'select', options: PCONTACT_RESULTS },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 班级卡片 → 班级抽屉 → 学生抽屉：骨架在 useGroupDrill 里
const {
  classGroups, classDrawer, classDrawerName, classStudents, openClass,
  studentDrawer, studentDrawerName, studentRecords, openStudent
} = useGroupDrill(store, {
  collection: 'pcontact',
  filterGroups: (g) => {
    if (ui.filterClass && g.className !== ui.filterClass) return false
    const q = ui.searchName.trim()
    return !q || g.records.some(r => r.studentName.includes(q))
  },
  // 本页卡片按班级名升序排（记过处分 / 学业预警是按最近日期倒序）
  groupSort: (a, b) => a.className.localeCompare(b.className),
  // 搜索命中的学生排在最前面，其次按记录条数
  studentExtra: (_desc, name) => {
    const q = ui.searchName.trim()
    return { hit: !!q && name.includes(q) }
  },
  studentSort: (a, b) => (b.hit ? 1 : 0) - (a.hit ? 1 : 0) || b.count - a.count,
  // 学生名单从**当前筛选后的分组**里取：搜索框一变，抽屉里的名单跟着变
  classStudentsSource: 'group',
  // 时间线按日期倒序（处分 / 预警那两页是升序）
  recordsAscending: false
})

// 学生抽屉（时间线）也在上面 useGroupDrill 里，模板没动
</script>


<style scoped>
.pcontact-view { max-width: var(--content-max-wide); margin: 0 auto; }
/* 班级卡片 */
.pcontact-groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; }
.pcontact-card { padding: 14px 16px; background: var(--card, #fff); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-lg, 12px); cursor: pointer; transition: box-shadow .15s, border-color .15s; }
.pcontact-card:hover { box-shadow: 0 6px 18px rgba(0,0,0,.07); border-color: var(--accent, #6B8AFF); }
.pcontact-card__head { display: flex; align-items: center; justify-content: space-between; }
.pcontact-card__name { font-size: 15px; font-weight: 700; color: var(--text-1); }
.pcontact-card__stats { display: flex; gap: 12px; margin-top: 10px; }
.pcontact-card__stat { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 3px 10px; border-radius: 999px; }
.pcontact-card__last { margin-top: 10px; font-size: 12px; color: var(--text-mute); }
/* 班级抽屉学生列表 */
.pcontact-student-list { display: flex; flex-direction: column; gap: 6px; }
.pcontact-student { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--r-sm, 8px); cursor: pointer; border: 1px solid transparent; }
.pcontact-student:hover { background: var(--card-2, #f6f5f2); }
.pcontact-student--hit { background: rgba(107,138,255,.1); border-color: var(--accent, #6B8AFF); }
.pcontact-student__info { flex: 1; min-width: 0; }
.pcontact-student__meta { font-size: 13px; color: var(--text-2); }
.pcontact-student__arrow { color: var(--text-mute); }
/* 学生抽屉头部 */
.pcontact-student-drawer-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.pcontact-student-drawer-head__info { flex: 1; min-width: 0; }
.pcontact-student-drawer-head__meta { font-size: 14px; color: var(--text-2); }
/* 联系时间线 */
.pcontact-timeline { padding: 4px 2px; }
.tl-card { background: var(--card-2, #f8f7f5); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-sm, 10px); padding: 10px 12px; }
.tl-card__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-tag { font-size: 11px; color: var(--accent-ink); background: rgba(107,138,255,.1); padding: 1px 8px; border-radius: 999px; white-space: nowrap; }
.tl-card__topic { font-size: 13px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.tl-card__actions { display: flex; gap: 2px; }
.tl-card__content { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.tl-card__feedback { font-size: 12px; color: var(--warn-ink); margin-top: 5px; background: var(--warn-soft); padding: 3px 8px; border-radius: 6px; }
.tl-card__notes { font-size: 12px; color: var(--text-3); margin-top: 5px; }
</style>
