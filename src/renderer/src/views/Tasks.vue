/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="tasks-view">
    <div class="page-header">
      <h2 class="page-title">工作任务</h2>
      <el-tabs v-model="tab" class="page-tabs">
        <el-tab-pane label="日程表" name="schedule" />
        <el-tab-pane label="备忘录" name="memo" />
      </el-tabs>
      <div class="header-actions">
        <template v-if="tab === 'schedule'">
          <el-select v-model="scheduleFilter" placeholder="分类" aria-label="分类" clearable size="small" style="width: 120px">
            <el-option v-for="c in scheduleCategories" :key="c" :label="c" :value="c" />
          </el-select>
          <el-button type="primary" @click="openScheduleAdd">
            <el-icon><Plus /></el-icon> 新建日程
          </el-button>
        </template>
        <template v-else>
          <el-popover v-model:visible="taskFilterOpen" placement="bottom-end" :width="280" trigger="click">
            <template #reference>
              <el-button>筛选<span v-if="taskFilterCount" class="task-filter-count">{{ taskFilterCount }}</span></el-button>
            </template>
            <div class="task-filter-pop">
              <label class="task-filter-pop__label">优先级</label>
              <el-select v-model="filterPriority" placeholder="全部优先级" clearable size="small" style="width: 100%">
                <el-option v-for="p in PRIOS" :key="p.k" :label="p.n" :value="p.k" />
              </el-select>
              <label class="task-filter-pop__label">状态</label>
              <!-- 这个下拉与上面四张统计卡是**同一个**筛选变量：点卡片和在这里选，
                   筛的是同一件事，界面上不会出现"卡上写着逾期 3、下拉却空着" -->
              <el-select v-model="taskFilter" placeholder="全部状态" clearable size="small" style="width: 100%">
                <el-option v-for="o in STAT_CARDS" :key="o.value" :label="o.label" :value="o.value" />
              </el-select>
              <div class="task-filter-pop__foot">
                <el-button link size="small" :disabled="!taskFilterCount" @click="clearTaskFilters">清除筛选</el-button>
              </div>
            </div>
          </el-popover>
          <el-button type="primary" @click="openAdd">
            <el-icon><Plus /></el-icon> 新建备忘录
          </el-button>
        </template>
      </div>
    </div>

    <!-- ============ 日程表 ============ -->
    <template v-if="tab === 'schedule'">
      <div class="schedule-layout">
        <div class="schedule-layout__main">
      <!-- 日历（月视图，格子结构与事件来源只有一份，见 utils/calendarGrid.js） -->
      <el-card shadow="hover" class="schedule-calendar-card">
        <div class="calendar-header">
          <div class="calendar-header__nav">
            <el-button link aria-label="上一月" title="上一月" @click="stepRange(-1)"><el-icon aria-hidden="true"><ArrowLeft /></el-icon></el-button>
            <span class="calendar-title">{{ calendarTitle }}</span>
            <el-button link aria-label="下一月" title="下一月" @click="stepRange(1)"><el-icon aria-hidden="true"><ArrowRight /></el-icon></el-button>
          </div>
          <div class="calendar-header__tools">
            <el-button size="small" @click="goToday">回到今天</el-button>
          </div>
        </div>
        <div class="calendar-grid">
          <div
            v-for="day in WEEKDAY_LABELS"
            :key="day"
            class="calendar-day-header"
            :class="{ 'calendar-day-header--weekend': day === '六' || day === '日' }"
          >{{ day }}</div>
          <div
            v-for="cell in calendarCells"
            :key="cell.key"
            class="calendar-cell"
            :class="{
              'calendar-cell--today': cell.isToday,
              'calendar-cell--selected': cell.dateStr === selectedDate,
              'calendar-cell--weekend': cell.isWeekend,
              'calendar-cell--other': !cell.isCurrentMonth,
              'calendar-cell--has-event': cell.events.length
            }"
            v-activate @click="cell.isCurrentMonth && openDay(cell.dateStr)"
          >
            <div class="calendar-date-row">
              <div class="calendar-date" :class="{ 'calendar-date--today': cell.isToday }">{{ cell.day }}</div>
            </div>
            <div class="calendar-events">
              <div
                v-for="evt in cell.visibleEvents"
                :key="evt.key"
                class="calendar-event"
                :class="evt.kind === 'memo'
                  ? ['calendar-event--memo', `calendar-event--memo-${(evt.priority || 'p1').toLowerCase()}`, { 'calendar-event--memo-done': evt.done }]
                  : `calendar-event--${eventType(evt)}`"
                :title="evt.kind === 'memo' ? `备忘：${evt.title}（${evt.dueDate} 截止）` : `${evt.title}（${nodeRangeLabel(evt)}）`"
              >{{ evt.kind === 'memo' ? `备忘 ${evt.title}` : evt.title }}</div>
              <div v-if="cell.hiddenCount > 0" class="calendar-more">+{{ cell.hiddenCount }}</div>
            </div>
          </div>
        </div>
        <div class="calendar-legend" aria-hidden="true">
          <span class="calendar-legend__label">图例</span>
          <span class="calendar-legend__item calendar-legend__holiday">假期</span>
          <span class="calendar-legend__item calendar-legend__exam">考试</span>
          <span class="calendar-legend__item calendar-legend__activity">活动</span>
          <span class="calendar-legend__item calendar-legend__memo">备忘</span>
        </div>
      </el-card>

      <!-- 学期事项模板：每学期都要做的事，一键排进日历 -->
      <el-card shadow="hover" class="routine-card">
        <div class="card-title-row">
          <span class="card-title">学期事项模板</span>
          <span class="card-title__hint">{{ routineHint }}</span>
          <div class="routine-actions">
            <el-button size="small" @click="openRoutineAdd"><el-icon><Plus /></el-icon> 新增一项</el-button>
            <el-button size="small" type="primary" :disabled="!routineWindowInfo.ok" @click="generateRoutines">生成本学期日程</el-button>
          </div>
        </div>
        <div v-if="routineRows.length" class="routine-list">
          <div
            v-for="r in routineRows"
            :key="r.id"
            class="routine-item"
            :class="{ 'routine-item--outside': !r.inTerm, 'routine-item--generated': r.generated }"
          >
            <span class="routine-item__date">{{ routineDateText(r) }}</span>
            <div class="routine-item__body">
              <div class="routine-item__title">{{ r.title }}</div>
              <div class="routine-item__meta">
                <StatusBadge :label="r.category" :variant="categoryVariant(r.category)" />
                <span class="routine-item__origin">{{ r.isDefault ? '默认模板' : '自定义' }}</span>
                <span :class="['routine-item__state', `routine-item__state--${routineState(r)}`]">{{ routineStateLabel(r) }}</span>
                <span v-if="r.notes" class="routine-item__notes">{{ r.notes }}</span>
              </div>
            </div>
            <div class="routine-item__actions">
              <el-button link size="small" @click="openRoutineEdit(r)">编辑</el-button>
              <RowMore label="更多模板操作" @command="(cmd) => onRoutineMore(cmd, r)">
                <el-dropdown-item command="remove">从模板移除</el-dropdown-item>
              </RowMore>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="List" title="学期事项模板是空的" description="「恢复默认模板」可以拿回一份常见的学期事项" />
        <div v-if="routineCustomized" class="routine-footer">
          <el-button link size="small" @click="restoreRoutines">恢复默认模板</el-button>
          <span class="routine-footer__hint">只改这份模板，已经生成到日历里的日程不受影响</span>
        </div>
      </el-card>
        </div>

        <!-- 右侧议程：与日历同一批数据（分类过滤也同源），宽屏点日历格即更新这里 -->
        <aside class="schedule-agenda" aria-label="日程议程">
          <el-card shadow="hover" class="agenda-card">
            <div class="agenda-head">
              <div>
                <div class="agenda-head__title">{{ agendaTitle }}</div>
                <div class="agenda-head__sub">{{ agenda.selectedDay.length }} 项当天安排</div>
              </div>
              <div class="agenda-head__actions">
                <el-button size="small" @click="createMemoOnSelected">新建备忘</el-button>
                <el-button size="small" type="primary" @click="createScheduleOnSelected">新建日程</el-button>
              </div>
            </div>

            <div class="agenda-section">
              <div class="agenda-section__title">当天</div>
              <div v-if="agenda.selectedDay.length" class="agenda-list">
                <div
                  v-for="item in agenda.selectedDay"
                  :key="`${item.kind}-${item.id}`"
                  class="agenda-item"
                  :class="`agenda-item--${item.kind}`"
                >
                  <div class="agenda-item__body">
                    <div class="agenda-item__title">{{ item.title }}</div>
                    <div class="agenda-item__meta">
                      <template v-if="item.kind === 'schedule'">
                        <StatusBadge :label="item.category" :variant="categoryVariant(item.category)" />
                        <span>{{ nodeRangeLabel(item) }}</span>
                      </template>
                      <template v-else>
                        <StatusBadge :label="prioLabel(item.priority)" :variant="prioVariant(item.priority)" />
                        <span>{{ item.dueDate ? item.dueDate + ' 截止' : '未设截止' }}</span>
                        <span v-if="item.done" class="agenda-item__done">已完成</span>
                      </template>
                    </div>
                  </div>
                  <div class="agenda-item__actions">
                    <el-button link size="small" @click="item.kind === 'schedule' ? openScheduleEdit(item) : openEdit(item)">编辑</el-button>
                    <RowMore label="更多日程操作" @command="(cmd) => onAgendaMore(cmd, item)">
                      <el-dropdown-item command="delete">删除</el-dropdown-item>
                    </RowMore>
                  </div>
                </div>
              </div>
              <div v-else class="agenda-empty">这天没有安排</div>
            </div>

            <div v-if="agenda.nextSevenDays.length" class="agenda-section">
              <div class="agenda-section__title">未来 7 天</div>
              <div v-for="group in agenda.nextSevenDays" :key="group.date" class="agenda-group">
                <div class="agenda-group__date">{{ dayText(group.date) }}</div>
                <div class="agenda-list">
                  <div
                    v-for="item in group.items"
                    :key="`${item.kind}-${item.id}`"
                    class="agenda-item"
                    :class="`agenda-item--${item.kind}`"
                  >
                    <div class="agenda-item__body">
                      <div class="agenda-item__title">{{ item.title }}</div>
                      <div class="agenda-item__meta">
                        <StatusBadge :label="item.kind === 'schedule' ? item.category : prioLabel(item.priority)" :variant="item.kind === 'schedule' ? categoryVariant(item.category) : prioVariant(item.priority)" />
                        <span>{{ item.kind === 'schedule' ? nodeRangeLabel(item) : (item.dueDate ? item.dueDate + ' 截止' : '未设截止') }}</span>
                      </div>
                    </div>
                    <div class="agenda-item__actions">
                      <el-button link size="small" @click="item.kind === 'schedule' ? openScheduleEdit(item) : openEdit(item)">编辑</el-button>
                      <RowMore label="更多日程操作" @command="(cmd) => onAgendaMore(cmd, item)">
                        <el-dropdown-item command="delete">删除</el-dropdown-item>
                      </RowMore>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="agenda.unscheduled.length" class="agenda-section">
              <div class="agenda-section__title">未排期</div>
              <div class="agenda-list">
                <div v-for="item in agenda.unscheduled" :key="`schedule-${item.id}`" class="agenda-item agenda-item--schedule">
                  <div class="agenda-item__body">
                    <div class="agenda-item__title">{{ item.title }}</div>
                    <div class="agenda-item__meta">
                      <StatusBadge :label="item.category" :variant="categoryVariant(item.category)" />
                      <span>未安排日期</span>
                    </div>
                  </div>
                  <div class="agenda-item__actions">
                    <el-button link size="small" @click="openScheduleEdit(item)">编辑</el-button>
                    <RowMore label="更多日程操作" @command="(cmd) => onAgendaMore(cmd, item)">
                      <el-dropdown-item command="delete">删除</el-dropdown-item>
                    </RowMore>
                  </div>
                </div>
              </div>
            </div>

            <div class="agenda-more">
              <el-button text size="small" @click="showAllSchedule = !showAllSchedule">
                <el-icon><List /></el-icon>
                {{ showAllSchedule ? '收起全部日程' : '查看全部日程' }}
              </el-button>
              <div v-if="showAllSchedule" class="agenda-all">
                <div v-if="filteredSchedule.length" class="schedule-list">
                  <div v-for="record in filteredSchedule" :key="record.id" class="schedule-item" :class="`schedule-item--${nodeState(record)}`">
                    <div class="schedule-item__info">
                      <div class="schedule-item__title">{{ record.title }}</div>
                      <div class="schedule-item__meta">
                        <StatusBadge :label="record.category" :variant="categoryVariant(record.category)" />
                        <span>{{ nodeRangeLabel(record) }}</span>
                        <span class="schedule-state" :class="`schedule-state--${nodeState(record)}`">{{ NODE_STATE_LABELS[nodeState(record)] }}</span>
                      </div>
                    </div>
                    <div class="schedule-item__actions">
                      <el-button link size="small" @click="openScheduleEdit(record)">编辑</el-button>
                      <RowMore label="更多日程操作" @command="(cmd) => onScheduleMore(cmd, record)">
                        <el-dropdown-item command="delete">删除</el-dropdown-item>
                      </RowMore>
                    </div>
                  </div>
                </div>
                <EmptyState v-else icon="Calendar" title="暂无日程" description="点上方「新建日程」添加学校活动、节假日等" />
              </div>
            </div>
          </el-card>
        </aside>
      </div>
    </template>

    <!-- ============ 备忘录 ============ -->
    <template v-else>
      <!-- 四张卡都是按钮：点一下就只看这一类。数字与筛出来的条数同出一处
           （utils/taskStats.js），不会出现"卡上写 3、点进去 2 条" -->
      <div class="task-stats">
        <button
          v-for="card in STAT_CARDS"
          :key="card.value"
          type="button"
          class="task-stat"
          :class="{ 'task-stat--active': taskFilter === card.value, 'task-stat--alert': card.value === TASK_OVERDUE && overview.overdue > 0 }"
          :aria-pressed="taskFilter === card.value ? 'true' : 'false'"
          :aria-label="`只看${card.label}（${overview[card.value]} 条）`"
          @click="toggleStatFilter(card.value)"
        >
          <span class="task-stat__value">{{ overview[card.value] }}</span>
          <span class="task-stat__label">{{ card.label }}</span>
        </button>
      </div>

      <el-card shadow="hover">
        <div v-if="filteredTasks.length" class="task-list">
          <div
            v-for="task in filteredTasks"
            :key="task.id"
            class="task-item"
            :class="{
              'task-item--done': task.status === 'done',
              'task-item--overdue': isTaskOverdue(task)
            }"
          >
            <!-- 同上（今日概览）：没有文字标签的复选框读屏念不出是哪一个任务 -->
            <el-checkbox :model-value="task.status === 'done'" :aria-label="task.title" @change="toggleTask(task)" />
            <div class="task-content">
              <div class="task-title">{{ task.title }}</div>
              <div class="task-meta">
                <StatusBadge :label="prioLabel(task.priority)" :variant="prioVariant(task.priority)" />
                <span v-if="task.dueDate" class="task-date" :class="{ 'text-danger': isTaskOverdue(task) }">
                  <el-icon><Clock /></el-icon> {{ task.dueDate }}
                </span>
                <span v-if="task.duty" class="task-duty">{{ task.duty }}</span>
                <span v-if="task.source" class="task-source">{{ task.source }}</span>
              </div>
            </div>
            <div class="task-actions">
              <!-- 名字里带上是哪一个任务：读屏用户在一长串"编辑/编辑/编辑"里分不出谁是谁 -->
              <el-button
                link
                size="small"
                :aria-label="`编辑备忘录「${task.title}」`"
                :title="`编辑「${task.title}」`"
                @click="openEdit(task)"
              ><el-icon aria-hidden="true"><Edit /></el-icon></el-button>
              <el-button
                link
                size="small"
                type="danger"
                :aria-label="`删除备忘录「${task.title}」`"
                :title="`删除「${task.title}」`"
                @click="confirmDelete(task)"
              ><el-icon aria-hidden="true"><Delete /></el-icon></el-button>
            </div>
          </div>
        </div>
        <!-- 「一条都没有」和「筛完没有」是两件事：说成前者会让用户以为记录丢了 -->
        <EmptyState v-else-if="store.tasks.length" icon="Search" title="没有符合条件的备忘录" :description="filterHint">
          <template #action><el-button @click="clearTaskFilters">清除筛选</el-button></template>
        </EmptyState>
        <EmptyState v-else icon="List" title="暂无备忘录" description="点击上方按钮新建备忘录任务">
          <template #action><el-button type="primary" @click="openAdd">新建备忘录</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <!-- 日程编辑弹窗 -->
    <EditorModal
      ref="scheduleEditorRef"
      :title="scheduleEditingId ? '编辑日程' : '新建日程'"
      :fields="scheduleFields"
      :model-value="scheduleForm"
      @submit="onScheduleSubmit"
      @close="resetScheduleEdit"
    />
    <!-- 备忘录编辑弹窗 -->
    <EditorModal
      ref="memoEditorRef"
      :title="memoEditingId ? '编辑备忘录' : '新建备忘录'"
      :fields="formFields"
      :model-value="memoForm"
      @submit="onMemoSubmit"
      @close="resetMemoEdit"
    />
    <!-- 例行事项编辑弹窗 -->
    <EditorModal
      ref="routineEditorRef"
      :title="routineEditingId ? '编辑例行事项' : '新增例行事项'"
      :fields="routineFields"
      :model-value="routineForm"
      @submit="onRoutineSubmit"
      @close="closeRoutineEditor"
    />

    <!-- 当日安排 -->
    <el-dialog v-model="dayDialogVisible" :title="dayDialogTitle" width="480px">
      <div v-if="dayEvents.length" class="day-section">
        <div class="day-section__title">当日日程</div>
        <div v-for="evt in dayEvents" :key="evt.id" class="day-item">
          <StatusBadge :label="evt.category" :variant="categoryVariant(evt.category)" />
          <div class="day-item__body">
            <div class="day-item__title">{{ evt.title }}</div>
            <div class="day-item__meta">{{ nodeRangeLabel(evt) }}</div>
          </div>
        </div>
      </div>
      <div v-if="dayMemos.length" class="day-section">
        <!-- 标题原先写「当天到期备忘录」，而日历上现在还挂着**逾期没做完**的
             （见 utils/taskStats.js 的 memoOnDay）。改口说清楚，否则用户会以为
             自己看错了日期：明明 10 月 1 号就该交的事，怎么在 8 号这天列着 -->
        <div class="day-section__title">当天到期或逾期未完成的备忘录</div>
        <div v-for="m in dayMemos" :key="m.id" class="day-item">
          <StatusBadge :label="prioLabel(m.priority)" :variant="prioVariant(m.priority)" />
          <div class="day-item__body">
            <div class="day-item__title">{{ m.title }}</div>
            <div class="day-item__meta">
              <span>{{ m.dueDate }} 截止</span>
              <span v-if="isTaskOverdue(m)" class="text-danger">已逾期</span>
            </div>
          </div>
        </div>
      </div>
      <EmptyState v-if="!dayEvents.length && !dayMemos.length" icon="Calendar" title="当天暂无安排" description="可在这天新建日程或备忘录" />
      <template #footer>
        <div class="day-dialog-actions">
          <el-button @click="createMemoOnDay">新建备忘录</el-button>
          <el-button type="primary" @click="createOnDay">在这天新建日程</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { createMutationService } from '../stores/mutation'
import { ElMessage } from 'element-plus'
import { confirmDanger } from '../utils/confirmDanger'
import { today, toDateStr } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { TASK_OVERDUE, isTaskOverdue, matchesTaskFilter, memoOnDay, taskOverview } from '../utils/taskStats'
import { normalizeSchedule, normalizeTask } from '../utils/normalize'
import {
  NODE_STATE_LABELS, nodeEnd, nodeRangeLabel, nodeStart, nodeState, nodeWithinRange
} from '../utils/scheduleNode'
import { WEEKDAY_LABELS, dayText, monthCells, monthTitle } from '../utils/calendarGrid'
import {
  addRoutine, generateRoutineNodes, removeRoutine, routinesCustomized, routinesOf,
  routineDate, routineDateText, routineGenerated, isDefaultRoutine, termWindow, updateRoutine
} from '../utils/taskRoutines'
import { taskAgenda } from '../utils/taskAgenda'
import { PRIO_MAP, PRIOS, PRIO_OPTIONS, SOURCES, TASK_STATUS_OPTIONS } from '../utils/constants/status'
import { hasDemoData } from '../utils/demoState'
import { DUTIES } from '../utils/constants/duties'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import RowMore from '../components/common/RowMore.vue'

const store = useAppStore()
const mutation = store.mutations || createMutationService({
  getCollection: name => store[name],
  markDirty: part => store.markDirty?.(part),
  actor: () => store.settings?.userName || store.settings?.counselor || '本机用户',
  role: () => 'local',
  deviceId: () => 'local-browser',
  onAudit: entry => store.addLog?.(entry)
})
const route = useRoute()
const router = useRouter()
const tab = ref('schedule')

/** 「状态」下拉与四张统计卡共用的一份选项：三个状态 + 逾期 */
const STAT_CARDS = [...TASK_STATUS_OPTIONS, { label: '逾期', value: TASK_OVERDUE }]

// ---------------- 日程表 ----------------
const scheduleCategories = ['学校活动', '节假日', '考试', '放假', '班会', '评优', '缴费', '其他']
const scheduleFilter = ref('')

/** 分类筛选同时作用于日历格子、议程和"全部日程"列表 —— 只有这一处过滤，三处同源。 */
const calendarNodes = computed(() => {
  const list = Array.isArray(store.node) ? store.node : []
  return scheduleFilter.value ? list.filter(n => n && n.category === scheduleFilter.value) : list
})

/** 日历光标是一个日期：月视图看它落在哪个月，点"回到今天"回到当天。 */
const cursor = ref(today())
/** 右侧议程选中的那一天（宽屏点日历格更新它，窄屏仍走当日弹窗） */
const selectedDate = ref(today())

/**
 * 日程的增改删走 useCrud（与备忘录同一条路）。
 *
 * 原先这段是手写的，两个后果在界面上都能碰到：
 *   ① **删除没有撤销**。备忘录删错了能在「操作日志」里找回来（useCrud 删除时
 *      会把快照一起记进日志），日程删了就是没了 —— 同一页上两个删除按钮，
 *      一个能救一个不能救，用户没有任何办法知道自己按的是哪一个。
 *   ② **新增与编辑走两条路**：新增补 id，编辑原地 `Object.assign`，规范化只挂在
 *      新增那条路上。老记录（只有 `date`）编辑一次就同时带着 date/startDate/endDate，
 *      导出备份里看着像三份不同的信息。
 * 现在 `mapCreate` 与 `mapUpdate` 都是 normalizeSchedule，"增改同一条路"。
 */
const {
  editorRef: scheduleEditorRef,
  editingId: scheduleEditingId,
  formData: scheduleForm,
  openAdd: openScheduleAdd,
  openEdit: openScheduleEdit,
  onSubmit: onScheduleSubmit,
  confirmDelete: confirmScheduleDelete,
  resetEdit: resetScheduleEdit
} = useCrud(store, {
  collection: 'node',
  idPrefix: 'node',
  touch: true,
  subject: '日程',
  describe: (n) => n.title,
  messages: { added: '日程已创建', updated: '日程已更新' },
  defaults: () => ({ title: '', category: '学校活动', startDate: today(), endDate: today(), notes: '' }),
  // 老数据只有 date：进表单时按 startDate || date 回落，存回去时落定成 startDate
  pick: (n) => ({
    title: n.title || '',
    category: n.category || '其他',
    startDate: nodeStart(n),
    endDate: nodeEnd(n),
    notes: n.notes || ''
  }),
  mapCreate: (draft) => normalizeSchedule(draft),
  mapUpdate: (data) => normalizeSchedule(data)
})

/**
 * 日程的先后校验必须写成字段规则，不能放在提交通道里。
 *
 * EditorModal 的顺序是「validate → emit → 关弹窗」，页面的提交回调拿到 emit 时
 * 弹窗已经关了 —— 校验写成黄条提示的话，它就浮在空荡荡的页面上，用户填到一半的
 * 一屏内容全丢，得重开重填。挂成字段规则后校验发生在关闭之前，红字直接标在
 * 「结束日期」下面。
 */
function scheduleEndAfterStart(value, form) {
  const start = form.startDate
  if (!value || !start) return true
  return String(value) >= String(start) || '结束日期不能早于开始日期'
}

const scheduleFields = [
  { key: 'title', label: '日程名称', type: 'input', placeholder: '如：秋季运动会', required: true },
  { key: 'category', label: '分类', type: 'select', options: scheduleCategories },
  { key: 'startDate', label: '开始日期', type: 'date', required: true },
  { key: 'endDate', label: '结束日期', type: 'date', required: true, validator: scheduleEndAfterStart },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const filteredSchedule = computed(() => {
  const list = [...calendarNodes.value]
  return list.sort((a, b) => String(nodeStart(a)).localeCompare(String(nodeStart(b))))
})

function categoryVariant(c) {
  if (c === '节假日' || c === '放假') return 'danger'
  if (c === '考试') return 'warning'
  if (c === '学校活动' || c === '班会') return 'info'
  if (c === '评优') return 'success'
  return 'default'
}
function eventType(n) {
  const c = n.category || ''
  if (c === '节假日' || c === '放假') return 'holiday'
  if (c === '考试') return 'exam'
  // 班会与学校活动在状态徽标里同走 info，日历色块跟着同一口径，别让同一类事在两处换色。
  if (c === '学校活动' || c === '班会') return 'activity'
  return 'other'
}

// 日历格子（日程 + 备忘录共享视图；排布逻辑全在 utils/calendarGrid.js，是纯函数、有单测）
const calendarCells = computed(() => {
  const opts = { nodes: calendarNodes.value, tasks: store.tasks }
  const year = Number(cursor.value.slice(0, 4))
  const month = Number(cursor.value.slice(5, 7)) - 1
  return monthCells(year, month, opts)
})

// 右侧议程：与日历读同一批（分类已过滤的）node，备忘录口径与日历一致
const agenda = computed(() => taskAgenda({
  nodes: calendarNodes.value,
  tasks: store.tasks,
  selectedDate: selectedDate.value,
  category: ''
}))

const agendaTitle = computed(() => selectedDate.value ? `${dayText(selectedDate.value)} 的议程` : '议程')

const calendarTitle = computed(() => {
  return monthTitle(Number(cursor.value.slice(0, 4)), Number(cursor.value.slice(5, 7)) - 1)
})

/** 前/后一个月 */
function stepRange(delta) {
  const y = Number(cursor.value.slice(0, 4))
  const m = Number(cursor.value.slice(5, 7)) - 1
  cursor.value = toDateStr(new Date(y, m + delta, 1))
}

function goToday() {
  const d = today()
  cursor.value = d
  selectedDate.value = d
}

// 当日安排
const dayDialogVisible = ref(false)
const dayDialogDate = ref('')
const dayDialogTitle = computed(() => dayDialogDate.value ? `${dayDialogDate.value.slice(5)} 的安排` : '当日安排')
const dayEvents = computed(() => store.node.filter(n => nodeWithinRange(n, dayDialogDate.value)))
const dayMemos = computed(() => store.tasks.filter(t => memoOnDay(t, dayDialogDate.value)))

/** 议程里"查看全部日程"这一块是否展开 */
const showAllSchedule = ref(false)

function isNarrowScreen() {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(max-width: 768px)').matches
    : false
}

function openDay(dateStr) {
  // 窄屏继续用当日弹窗；宽屏只更新右侧议程，不再弹窗挡路。
  if (!isNarrowScreen()) {
    selectedDate.value = dateStr
    return
  }
  dayDialogDate.value = dateStr
  dayDialogVisible.value = true
}

function createScheduleOnSelected() {
  dayDialogDate.value = selectedDate.value
  createOnDay()
}
function createMemoOnSelected() {
  dayDialogDate.value = selectedDate.value
  createMemoOnDay()
}

function createOnDay() {
  dayDialogVisible.value = false
  openScheduleAdd()
  // openAdd 已经把表单重置成默认值（开始/结束日都是今天），这里再覆盖成点中的那天。
  // 弹窗内的副本靠 watch(props.modelValue) 同步，所以改完就在界面上（与
  // createMemoOnDay 一个路子）。
  Object.assign(scheduleForm, { startDate: dayDialogDate.value, endDate: dayDialogDate.value })
}
function createMemoOnDay() {
  dayDialogVisible.value = false
  openAdd()
  memoForm.dueDate = dayDialogDate.value
}

// ---------------- 例行清单 ----------------
const routines = computed(() => routinesOf(store.settings))
const routineCustomized = computed(() => routinesCustomized(store.settings))
const routineWindowInfo = computed(() => termWindow(store.settings, today()))

/** 清单 + "这一条落在本学期哪天"（日历上的日期由学期区间现算，清单里只写月/日） */
const routineRows = computed(() => {
  const win = routineWindowInfo.value
  const rows = routines.value.map(r => {
    const date = routineDate(r, win)
    return {
      ...r,
      date,
      inTerm: !!date,
      generated: routineGenerated(r, win, store.node),
      isDefault: isDefaultRoutine(r)
    }
  })
  return rows.sort((a, b) => {
    if (a.inTerm !== b.inTerm) return a.inTerm ? -1 : 1
    if (a.date && b.date) return a.date.localeCompare(b.date)
    return (Number(a.month) || 0) - (Number(b.month) || 0) || (Number(a.day) || 0) - (Number(b.day) || 0)
  })
})

const routineHint = computed(() => {
  const n = routines.value.length
  const win = routineWindowInfo.value
  const termInfo = win.ok
    ? `${win.term || '本学期'} ${dayText(win.start)} – ${dayText(win.end)} · 共 ${n} 条，本学期 ${routineRows.value.filter(r => r.inTerm).length} 条`
    : `共 ${n} 条 · 先在「设置」里选本学期或填开始日期，就能一键排期`
  return `这些是每学期常见事项，可一键排进日历；修改模板不会影响已生成的日程。${termInfo}`
})

/** 模板项的三态：已排期 / 待排期 / 不在本学期（给样式与文案各一个出口） */
function routineState(r) {
  if (!r.inTerm) return 'outside'
  return r.generated ? 'done' : 'todo'
}
function routineStateLabel(r) {
  if (!r.inTerm) return '不在本学期'
  return r.generated ? '已排期' : '待排期'
}

const routineEditorRef = ref(null)
const routineEditingId = ref('')
const routineForm = reactive({ title: '', category: '班会', month: 9, day: 1, notes: '' })

/** 这个月有没有这一天（2 月按闰年算，宽松一些；真到某一年没有 2/29 时不会生成） */
function routineDayExists(value, form) {
  const m = Number(form.month)
  const d = Number(value)
  if (!m || !d) return true
  return d <= new Date(2024, m, 0).getDate() || `这个月没有 ${d} 日`
}

const routineFields = [
  { key: 'title', label: '事项名称', type: 'input', placeholder: '如：奖助学金评定', required: true },
  { key: 'category', label: '分类', type: 'select', options: scheduleCategories },
  { key: 'month', label: '月份', type: 'number', min: 1, max: 12, step: 1, required: true },
  { key: 'day', label: '日期', type: 'number', min: 1, max: 31, step: 1, required: true, validator: routineDayExists },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

/** 清单是 settings 里的一个数组，只有这一条写入路径 */
function writeRoutines(list) {
  store.settings = { ...store.settings, taskRoutines: list }
  store.markDirty('settings')
}

function openRoutineAdd() {
  routineEditingId.value = ''
  Object.assign(routineForm, { title: '', category: '班会', month: 9, day: 1, notes: '' })
  routineEditorRef.value?.open()
}
function openRoutineEdit(r) {
  routineEditingId.value = r.id
  Object.assign(routineForm, {
    title: r.title || '', category: r.category || '其他',
    month: Number(r.month) || 1, day: Number(r.day) || 1, notes: r.notes || ''
  })
  routineEditorRef.value?.open()
}
function closeRoutineEditor() {
  routineEditingId.value = ''
}
function onRoutineSubmit(payload) {
  const draft = {
    title: String(payload.title || '').trim(),
    category: payload.category || '其他',
    month: Number(payload.month) || 1,
    day: Number(payload.day) || 1,
    notes: String(payload.notes || '').trim()
  }
  if (routineEditingId.value) {
    writeRoutines(updateRoutine(routines.value, routineEditingId.value, draft))
    ElMessage.success('模板项已更新')
  } else {
    writeRoutines(addRoutine(routines.value, draft))
    ElMessage.success('已加进学期事项模板')
  }
  closeRoutineEditor()
}

async function confirmRoutineRemove(r) {
  const text = `将从学期事项模板里移除「${r.title}」。已经生成到日历里的日程不受影响；想让这份模板回到最初的样子，可以用「恢复默认模板」。`
  if (!await confirmDanger(text, '移除模板项', { confirmButtonText: '移除' })) return
  writeRoutines(removeRoutine(routines.value, r.id))
  ElMessage.success('已从模板移除')
}

/**
 * 「恢复默认清单」。
 *
 * `routinesOf` 的判据是"settings 里有没有这个数组"，所以要回到默认清单就得把这个
 * 键**去掉**（写成空数组只会得到一份空清单）。改一份新对象再赋回去：
 * `store.settings` 本身还被别处引着，就地 delete 会让读它的地方在"标脏"之前
 * 就看见改动。
 */
function restoreRoutines() {
  const next = { ...store.settings }
  delete next.taskRoutines
  store.settings = next
  store.markDirty('settings')
  ElMessage.success('已恢复默认模板')
}

/**
 * 「生成本学期日程」。
 *
 * 已经在日历里的（同名同一天）跳过 —— 用户可能早就手动建过一条，或者上月点过
 * 一次这个按钮。两次点击不该变成两条一样的日程，所以结果里要把跳过的条数说出来，
 * 不然用户看到"已生成 0 条"会以为坏了。
 */
function generateRoutines() {
  const win = routineWindowInfo.value
  if (!win.ok) {
    ElMessage.warning('先在「设置」里选本学期、或填本学期开始日期')
    return
  }
  const { nodes, skipped } = generateRoutineNodes(routines.value, win, store.node)
  // 这些日程是“演示数据生成/清理”闭环的一部分：在演示工作区里从模板排出来的日程，
  // 一键清除演示数据时也要一起离开。用户在演示期间手工新建的日程仍不打 demo 标记。
  if (hasDemoData(store)) nodes.forEach(node => { node.source = 'demo' })
  if (!nodes.length) {
    ElMessage.info(skipped
      ? `本学期的例行日程都已经在日历里了（${skipped} 条）`
      : '模板里没有落在本学期的事项')
    return
  }
  const result = mutation.applyBatch(
    nodes.map(record => ({ type: 'create', collection: 'node', record })),
    { notifyAudit: false, reason: 'tasks:generate-routines' }
  )
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '生成日程失败')
    return
  }
  store.addLog({
    module: '日程表',
    action: '生成日程',
    target: '本学期例行日程',
    count: nodes.length,
    detail: `按模板生成本学期日程 ${nodes.length} 条` + (skipped ? `，跳过已存在 ${skipped} 条` : ''),
    source: 'manual',
    operationIds: result.operationIds,
    undoImport: {
      kind: 'batch',
      collection: 'node',
      journal: { addedIds: nodes.map(record => record.id), updated: [] }
    }
  })
  ElMessage.success(skipped
    ? `已生成 ${nodes.length} 条日程，另有 ${skipped} 条已存在`
    : `已生成 ${nodes.length} 条日程`)
}

// ---------------- 备忘录 ----------------
const filterPriority = ref('')
/** 状态 + 逾期共用一个筛选键（四张卡与「状态」下拉都是它） */
const taskFilter = ref('')
const taskFilterOpen = ref(false)
const taskFilterCount = computed(() => (filterPriority.value ? 1 : 0) + (taskFilter.value ? 1 : 0))

const {
  editorRef: memoEditorRef,
  editingId: memoEditingId,
  formData: memoForm,
  openAdd,
  openEdit,
  onSubmit: onMemoSubmit,
  confirmDelete,
  resetEdit: resetMemoEdit
} = useCrud(store, {
  collection: 'tasks',
  idPrefix: 'task',
  touch: true,
  messages: { added: '备忘录已创建', updated: '备忘录已更新' },
  subject: '备忘录',
  describe: (t) => t.title,
  confirmText: (t) => `确定删除备忘录「${t.title}」吗？`,
  mapCreate: (draft) => normalizeTask(draft),
  defaults: {
    title: '', duty: '', source: '', classScope: '',
    dueDate: '', priority: 'P1', status: 'todo', notes: ''
  }
})

const formFields = [
  { key: 'title', label: '标题', type: 'input', placeholder: '请输入备忘录标题' },
  { key: 'duty', label: '职责', type: 'select', options: DUTIES.map(d => ({ label: d.s, value: d.k })) },
  { key: 'source', label: '来源', type: 'select', options: SOURCES },
  { key: 'classScope', label: '班级', type: 'input', placeholder: '适用班级' },
  { key: 'dueDate', label: '截止日期', type: 'date' },
  { key: 'priority', label: '优先级', type: 'select', options: PRIO_OPTIONS },
  { key: 'status', label: '状态', type: 'select', options: TASK_STATUS_OPTIONS },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 命令面板「给某学生新建待办」：带 student + add=1 进来，打开备忘录并预填标题。
watch(() => [route.query.student, route.query.add], ([student, add]) => {
  if (add !== '1' || !student) return
  tab.value = 'memo'
  openAdd()
  Object.assign(memoForm, {
    title: `跟进 ${student}`,
    notes: `学生：${student}`
  })
  router.replace({ query: { ...route.query, student: undefined, add: undefined } })
}, { immediate: true })

// 四个数与首页「今日待办」的逾期高亮、AI 的「待办与逾期」共用一处判定
// （utils/taskStats.js）。本页历史上自持过一份，注释里写清了为什么不能改回
// `dates.js` 的 isOverdue —— 那段理由连同"三处各写一遍"的经过都搬进 taskStats.js 了。
const overview = computed(() => taskOverview(store.tasks))

/** 点卡片 = 切到那一类，再点一次取消（不然"点过之后怎么回去"就只能靠下拉的清除） */
function toggleStatFilter(key) {
  taskFilter.value = taskFilter.value === key ? '' : key
}

function clearTaskFilters() {
  taskFilter.value = ''
  filterPriority.value = ''
}

function onAgendaMore(cmd, item) {
  if (cmd !== 'delete') return
  if (item.kind === 'schedule') confirmScheduleDelete(item)
  else confirmDelete(item)
}

function onScheduleMore(cmd, record) {
  if (cmd === 'delete') confirmScheduleDelete(record)
}

function onRoutineMore(cmd, item) {
  if (cmd === 'remove') confirmRoutineRemove(item)
}

const filteredTasks = computed(() => {
  let list = store.tasks.filter(t => matchesTaskFilter(t, taskFilter.value))
  if (filterPriority.value) list = list.filter(t => t.priority === filterPriority.value)
  list.sort((a, b) => {
    const pa = { P0: 0, P1: 1, P2: 2 }[a.priority] ?? 1
    const pb = { P0: 0, P1: 1, P2: 2 }[b.priority] ?? 1
    if (pa !== pb) return pa - pb
    return String(a.dueDate || 'z').localeCompare(String(b.dueDate || 'z'))
  })
  return list
})

/** 「一条都没有」与「筛完没有」是两件事，空态里要把当前筛的条件说清楚 */
const filterHint = computed(() => {
  const parts = []
  if (taskFilter.value) {
    parts.push(`状态 ${STAT_CARDS.find(o => o.value === taskFilter.value)?.label || taskFilter.value}`)
  }
  if (filterPriority.value) parts.push(`优先级 ${prioLabel(filterPriority.value)}`)
  if (!parts.length) return `全部 ${store.tasks.length} 条`
  return `当前筛选：${parts.join(' · ')}（全部 ${store.tasks.length} 条）`
})

function prioLabel(p) { return PRIO_MAP[p]?.n || p }
function prioVariant(p) {
  if (p === 'P0') return 'danger'
  if (p === 'P1') return 'warning'
  return 'default'
}

function toggleTask(task) {
  task.status = task.status === 'done' ? 'todo' : 'done'
  task.completedAt = task.status === 'done' ? new Date().toISOString() : ''
  store.markDirty('tasks')
}

/**
 * 这里原来有一段"批量操作条"（批量完成 / 批量删除）和配套的两个函数，但它**从第一天
 * 起就是死的**：`selectedTasks` 只有清空、没有任何一处往里写过东西，
 * 行上唯一的复选框是"完成"开关（`toggleTask`），不承担选中语义。
 * 于是那条浮条永远不出现、两个函数永远调不到 —— 基线提交里就是这个状态。
 *
 * 本批**删除**它：不改变任何可见行为，只是不再让读者以为这里有个批量功能。
 * 若确实需要批量完成/删除，应按考勤页那套"点选 → 底部浮条（带清除）"补上：
 * 那是加功能，不是修 bug。
 */
</script>

<style scoped>
.tasks-view {
  width: 100%;
  max-width: var(--content-max-wide);
  margin: 0 auto;
}

.page-tabs { margin-left: 20px; }
.page-tabs :deep(.el-tabs__header) { margin-bottom: 0; }

/* 日历 */
.schedule-layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 18px; align-items: start; }
.schedule-layout__main { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
.schedule-agenda { min-width: 0; position: sticky; top: 16px; }
.schedule-calendar-card { margin-bottom: 0; }
.calendar-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.calendar-header__nav { display: flex; align-items: center; gap: 4px; }
.calendar-header__tools { display: flex; align-items: center; gap: 10px; }
.calendar-title { font-size: 20px; font-weight: 650; color: var(--text-1); letter-spacing: -0.01em; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; background: transparent; border-radius: 16px; }
.calendar-day-header { padding: 8px 0 4px; text-align: center; font-size: 12px; font-weight: 600; color: var(--text-3); }
.calendar-day-header--weekend { color: var(--danger-ink, #b33431); }
.calendar-cell { background: var(--card-2); border: 1px solid transparent; border-radius: 14px; padding: 8px 9px; min-height: 92px; cursor: pointer; transition: background var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease); display: flex; flex-direction: column; overflow: hidden; }
.calendar-cell:hover { border-color: var(--line-strong); background: var(--card); }
.calendar-cell:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
/* P1-8：事件区固定收在格子内 —— 事件再多也只显示前几条 +「+N」，
   超出的部分裁掉而不是把整行格子撑高（参差错位）。长标题由
   .calendar-event 的 nowrap + ellipsis 兜底，hover 有 title 提示全文。 */
.calendar-events { flex: 1; min-height: 0; overflow: hidden; }
.calendar-cell--weekend { background: color-mix(in srgb, var(--card-2) 72%, var(--bg-sunken)); }
/* 今天不再给整格上色，只留一圈低调品牌描边；视觉标识只有那个圆形日期。 */
.calendar-cell--today { border-color: var(--accent-line); background: var(--accent-soft); }
/* 选中日：与"今天"的圆形日期标识并存，给一圈可见的描边；点日期后知道议程停在哪天。 */
.calendar-cell--selected { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.calendar-cell--other { opacity: 0.35; cursor: default; }
.calendar-cell--other:hover { border-color: var(--line-2); background: var(--card); }
.calendar-date-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.calendar-date { font-size: 12.5px; color: var(--text-2); width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; border-radius: 8px; }
.calendar-date--today {
  background: var(--accent-soft);
  border: 1px solid var(--accent-line);
  color: var(--accent-ink);
  font-weight: 700;
}
.calendar-event { font-size: 11.5px; border-radius: 7px; padding: 3px 7px; margin-bottom: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-2); line-height: 17px; border-left: 2px solid var(--text-mute); background: var(--card); }
.calendar-event--holiday { background: var(--danger-soft); color: var(--danger-ink); border-left-color: var(--danger-ink); }
.calendar-event--exam { background: var(--warn-soft); color: var(--warn-ink); border-left-color: var(--warn-ink); }
.calendar-event--activity { background: var(--info-soft); color: var(--info-ink); border-left-color: var(--info-ink); }
.calendar-event--other { background: var(--card-2); color: var(--text-2); border-left-color: var(--text-mute); }
/* 备忘录任务（截止日当天、以及到期未完成的）以卡片样式共享显示 */
.calendar-event--memo { background: var(--card-2); color: var(--text-1); border-left: 3px solid var(--text-mute); }
.calendar-event--memo-p0 { border-left-color: var(--danger-ink); }
.calendar-event--memo-p1 { border-left-color: var(--warn-ink); }
.calendar-event--memo-p2 { border-left-color: var(--success-ink); }
.calendar-event--memo-done { opacity: 0.5; text-decoration: line-through; }
.calendar-more { font-size: 10px; color: var(--text-3); padding-left: 8px; }
.calendar-legend { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; margin-top: 10px; padding: 0 2px; font-size: 11px; color: var(--text-3); }
.calendar-legend__label { font-weight: 600; }
.calendar-legend__item { display: inline-flex; align-items: center; gap: 5px; }
.calendar-legend__item::before { content: ''; width: 8px; height: 8px; border-radius: 2px; }
.calendar-legend__holiday::before { background: var(--danger-soft); box-shadow: inset 2px 0 0 var(--danger-ink); }
.calendar-legend__exam::before { background: var(--warn-soft); box-shadow: inset 2px 0 0 var(--warn-ink); }
.calendar-legend__activity::before { background: var(--info-soft); box-shadow: inset 2px 0 0 var(--info-ink); }
.calendar-legend__memo::before { background: var(--card-2); box-shadow: inset 2px 0 0 var(--text-mute); }

/* 右侧议程 */
.agenda-card { min-width: 0; }
.agenda-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.agenda-head__title { font-size: 15px; font-weight: 700; color: var(--text-1); }
.agenda-head__sub { margin-top: 3px; font-size: 12px; color: var(--text-3); }
.agenda-head__actions { flex: 0 0 auto; display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.agenda-section + .agenda-section { margin-top: 14px; border-top: 1px solid var(--line-2); padding-top: 12px; }
.agenda-section__title { font-size: 12px; font-weight: 700; color: var(--text-3); margin-bottom: 6px; }
.agenda-group + .agenda-group { margin-top: 10px; }
.agenda-group__date { font-size: 12px; color: var(--text-mute); margin-bottom: 4px; }
.agenda-list { display: flex; flex-direction: column; gap: 6px; }
.agenda-item { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 10px 11px; border-radius: var(--r-sm); background: var(--card-2); }
.agenda-item__body { min-width: 0; display: grid; gap: 2px; }
.agenda-item__title { font-size: 13px; color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.agenda-item__meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 12px; color: var(--text-3); }
.agenda-item__done { color: var(--success-ink, #3b9a55); }
.agenda-item__actions { flex: 0 0 auto; display: flex; gap: 2px; }
.agenda-item--memo { border-left: 3px solid var(--text-mute); }
.agenda-empty { padding: 14px; border: 1px solid var(--line-2); border-radius: var(--r-sm); color: var(--text-mute); font-size: 12px; }
.agenda-more { margin-top: 14px; border-top: 1px solid var(--line-2); padding-top: 8px; }
.agenda-all { margin-top: 8px; }

@media (max-width: 1023px) {
  .schedule-layout { grid-template-columns: 1fr; }
  .schedule-agenda { position: static; }
}

/* 日程列表 */
.card-title-row { display: flex; align-items: baseline; gap: 12px; margin-bottom: 12px; }
/* .card-title 由全局提供；.card-title-row / .card-title__hint 是本页自己的布局，留着。 */
.card-title__hint { font-size: 12px; color: var(--text-3); }
.schedule-list { display: flex; flex-direction: column; gap: 10px; }
.schedule-item { display: flex; align-items: flex-start; gap: 16px; padding: 12px 16px; border-radius: 12px; background: var(--card, #fff); border: 1px solid var(--line-2); border-left: 3px solid var(--accent); transition: box-shadow var(--dur-fast); }
.schedule-item:hover { box-shadow: 0 2px 10px rgba(0,0,0,.05); }
.schedule-item--unscheduled { border-left-color: var(--line-strong); }
.schedule-item__date-badge { min-width: 48px; text-align: center; background: var(--accent-soft, rgba(107,138,255,0.1)); border-radius: 10px; padding: 8px; }
.schedule-item__day { font-size: 20px; font-weight: 700; color: var(--accent); }
.schedule-item__month { font-size: 11px; color: var(--text-3); }
.schedule-item__info { flex: 1; min-width: 0; }
.schedule-item__title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.schedule-item__meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--text-3); margin-top: 2px; }
.schedule-item__notes { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.schedule-item__actions {
  display: flex; gap: 4px; flex-shrink: 0;
  opacity: 0; transition: opacity .15s ease;
}
.schedule-item:hover .schedule-item__actions,
.schedule-item__actions:focus-within { opacity: 1; }
.schedule-state { font-size: 12px; padding: 2px 8px; border-radius: 999px; }
.schedule-state--ongoing { color: var(--info-ink); background: var(--info-soft); }
.schedule-state--upcoming { color: var(--warn-ink); background: var(--warn-soft); }
.schedule-state--done { color: var(--text-mute); background: var(--card-2, #fafafa); }
/* 没有日期的日程：既不是"进行中"也不是"已结束"，灰一点、别抢眼 */
.schedule-state--unscheduled { color: var(--text-3); background: var(--line-2); }

/* 例行清单 */
.routine-card { margin-top: 16px; }
.routine-actions { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.routine-list { display: flex; flex-direction: column; gap: 6px; }
.routine-item { display: flex; align-items: flex-start; gap: 12px; padding: 8px 10px; border-radius: 10px; transition: background var(--dur-fast); }
.routine-item:hover { background: var(--card-2, #fafafa); }
.routine-item--outside { opacity: 0.5; }
.routine-item__date { min-width: 66px; font-size: 13px; font-weight: 600; color: var(--text-2); padding-top: 2px; }
.routine-item__body { flex: 1; min-width: 0; }
.routine-item__title { font-size: 14px; font-weight: 500; color: var(--text-1); }
.routine-item__meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--text-3); margin-top: 2px; }
.routine-item__tag { font-size: 11px; padding: 1px 6px; border-radius: 10px; color: var(--text-3); background: var(--card-2, #fafafa); }
.routine-item__origin { font-size: 11px; padding: 1px 6px; border-radius: 10px; color: var(--text-3); background: var(--card-2, #fafafa); }
.routine-item__state { font-size: 11px; padding: 1px 6px; border-radius: 10px; }
.routine-item__state--done { color: var(--success-ink); background: var(--ok-soft); }
.routine-item__state--todo { color: var(--info-ink, #3b5998); background: var(--info-soft); }
.routine-item__state--outside { color: var(--text-3); background: var(--card-2); }
.routine-item__notes { color: var(--text-3); }
.routine-item__actions { display: flex; gap: 4px; flex-shrink: 0; opacity: 0; transition: opacity var(--dur-fast); }
.routine-item:hover .routine-item__actions,
.routine-item__actions:focus-within { opacity: 1; }
.routine-footer { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.routine-footer__hint { font-size: 12px; color: var(--text-3); }

/* 当日安排 */
.day-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
.day-section { margin-bottom: 12px; }
.day-section__title { font-size: 13px; font-weight: 600; color: var(--text-2); margin-bottom: 8px; }
.day-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; background: var(--card-2, #fafafa); margin-bottom: 6px; }
.day-item__body { flex: 1; min-width: 0; }
.day-item__title { font-size: 14px; font-weight: 500; color: var(--text-1); }
.day-item__meta { font-size: 12px; color: var(--text-3); margin-top: 1px; display: flex; gap: 8px; }

/* 备忘录 */
.task-stats { display: flex; gap: 10px; margin-bottom: 16px; }
/* 统计卡是**按钮**：能点就得能聚焦、能被读屏认出来（原先只是四个 div，
   看着像可点、其实点不动）。外观仍是一行数字 + 标签，去掉了按钮的默认底色边框 */
.task-stat {
  display: flex; align-items: baseline; gap: 6px;
  padding: 10px 14px; border: 1px solid var(--line); border-radius: var(--r-sm);
  background: var(--card); cursor: pointer; font: inherit; text-align: left;
  transition: background var(--dur-fast), border-color var(--dur-fast);
}
.task-stat:hover { background: var(--card-2); }
.task-stat:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.task-stat--active { background: var(--accent-soft); border-color: var(--accent-line); }
.task-stat--alert .task-stat__value { color: var(--danger-ink, #b33431); }
.task-stat__value { font-size: 24px; font-weight: 700; color: var(--text-1); }
.task-stat__label { font-size: 13px; color: var(--text-3); }
.task-list { display: flex; flex-direction: column; gap: 6px; }
.task-item { display: flex; align-items: center; gap: 12px; padding: 13px 14px; border-radius: var(--r-sm); border-bottom: 1px solid var(--line-2); transition: background var(--dur-fast); }
.task-item:hover { background: var(--card-2); }
.task-item--done {
  opacity: 0.64;
  animation: task-done-sink 180ms var(--ease);
}
.task-item--done .task-title {
  position: relative;
  text-decoration: none;
}
.task-item--done .task-title::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 52%;
  height: 1px;
  background: currentColor;
  transform-origin: left;
  animation: task-done-strike 180ms var(--ease);
}
@keyframes task-done-strike {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
@keyframes task-done-sink {
  from { transform: translateY(-2px); }
  to { transform: translateY(2px); }
}
.task-item--overdue { background: rgba(248, 113, 113, 0.04); }
.task-content { flex: 1; min-width: 0; }
.task-title { font-size: 14px; font-weight: 500; color: var(--text-1); margin-bottom: 4px; }
.task-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.task-date { display: flex; align-items: center; gap: 4px; font-size: 12px; color: var(--text-3); }
.text-danger { color: var(--danger-ink, #b33431) !important; }
.task-duty, .task-source { font-size: 12px; color: var(--text-mute); }
.task-actions { display: flex; gap: 4px; opacity: 0; transition: opacity var(--dur-fast); }
.task-item:hover .task-actions,
.task-item:focus-within .task-actions { opacity: 1; }

.task-filter-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  margin-left: 5px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: 10px;
  line-height: 1;
}
.task-filter-pop__label {
  display: block;
  margin: 10px 0 6px;
  font-size: 12px;
  color: var(--text-2);
}
.task-filter-pop__label:first-child { margin-top: 0; }
.task-filter-pop__foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--line-2);
}
</style>
