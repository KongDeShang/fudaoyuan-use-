/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="dorm-view">
    <PageHeader title="宿舍管理" />
    <ListToolbar>
      <template #filters>
          <el-select v-if="canPickClass" v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
                    <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
                  </el-select>
          <el-select v-model="ui.filterBuilding" placeholder="楼栋" aria-label="楼栋" clearable size="small" style="width: 120px">
                    <el-option v-for="b in buildingList" :key="b" :label="b" :value="b" />
                  </el-select>
      </template>
      <template #actions>
          <el-button type="primary" @click="openCheck">
                    <el-icon><Stamp /></el-icon> 卫生检查
                  </el-button>
          <el-button @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增宿舍
                  </el-button>
      </template>
    </ListToolbar>

    <div v-if="filteredRooms.length" class="dorm-grid">
      <div v-for="room in filteredRooms" :key="room.id" class="dorm-card" v-activate @click="openDetail(room)">
        <div class="dorm-card__head">
          <div class="dorm-card__room">
            <span class="dorm-gender-tag" :class="`dorm-gender-tag--${room.gender === '女' ? 'female' : 'male'}`">{{ room.gender || '—' }}</span>
            {{ room.building }} {{ room.room }}
          </div>
          <div class="dorm-card__badges">
            <el-tag v-if="room.honor" type="success" size="small" effect="dark">文明宿舍</el-tag>
            <el-tag v-if="!singleClass && hasOutsider(room)" type="danger" size="small" effect="dark">跨辅导员混宿</el-tag>
          <el-tag v-else-if="isMixed(room)" type="warning" size="small" effect="dark">混宿</el-tag>
            <span v-if="latestClean(room)" class="dorm-clean-tag" :class="`dorm-clean-tag--${latestClean(room).level}`">
              {{ latestClean(room).level }} · {{ latestClean(room).date.slice(5) }}
            </span>
          </div>
        </div>
        <div class="dorm-card__leader">
          宿舍长：
          <a v-if="room.leader" class="dorm-card__leader-name" v-activate @click.stop="openStudentProfile(room.leader)">{{ store.studentLabel(room.leader) }}</a>
          <span v-else class="dorm-card__leader-empty">未设置</span>
        </div>
        <div class="dorm-card__members">
          <span
            v-for="m in memberChips(room)"
            :key="m.name"
            class="dorm-member-tag dorm-member-tag--link"
            :title="m.outsider
              ? (singleClass ? '未在本班名单' : '其他辅导员学生，点击查看/维护档案')
              : `点击查看 ${m.name} 的学生档案`"
            v-activate @click.stop="onMemberClick(room, m.name)"
          >{{ m.label }}</span>
          <span v-if="!room.members" class="dorm-member-empty">（未登记成员）</span>
        </div>
        <div class="dorm-card__foot">
          <span class="dorm-card__meta">{{ capacityText(room) }}</span>
          <div class="dorm-card__ops" @click.stop>
            <el-button link size="small" @click="openEdit(room)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(room)">删除</el-button>
          </div>
        </div>
      </div>
    </div>
    <EmptyState v-else icon="House" title="暂无宿舍" description="点击上方按钮新增宿舍或生成演示数据">
      <template #action><el-button type="primary" @click="openAdd">新增宿舍</el-button></template>
    </EmptyState>

    <!-- 卫生检查：批量选择档位 -->
    <el-dialog v-model="checkDialog" title="宿舍卫生检查" width="620px">
      <div class="check-head">
        <span class="check-head__label">检查日期</span>
        <!-- 左边那行字看着像标签，但它跟输入框没有任何关联（没有 for/id）——
             读屏在那个日期框上只会念"编辑框"。把可见文案原样给它当可访问名 -->
        <el-date-picker v-model="checkDate" type="date" value-format="YYYY-MM-DD" size="small" style="width: 150px" aria-label="检查日期" />
        <el-divider direction="vertical" />
        <el-button v-for="lv in DORM_CHECK_LEVELS" :key="lv" size="small" @click="setAll(lv)">全部{{ lv }}</el-button>
      </div>
      <div class="check-list">
        <div v-for="room in allRooms" :key="room.id" class="check-item">
          <div class="check-item__name">
            {{ room.building }} {{ room.room }}
            <span v-if="!singleClass && hasOutsider(room)" class="check-item__mix check-item__mix--outer">跨辅导员混宿</span>
            <span v-else-if="isMixed(room)" class="check-item__mix">混宿</span>
          </div>
          <div class="check-item__members">{{ shortMembers(room) }}</div>
          <!-- 绑本地 checkLevels（不是 room.checkLevel）：后者是 store 里的记录对象，
               直接 v-model 会把这个纯界面字段写进数据库，详见 script 里 openCheck 上方 -->
          <!-- 单选值来自 constants/status.js 的 DORM_CHECK_LEVELS（**单字**优/良/差，
               不是"优秀/良好/合格"）—— 演示数据与历史记录存的都是这三个字，
               下面那三行 CSS 类名也按它写 -->
          <el-radio-group v-model="checkLevels[roomKey(room)]" size="small">
            <el-radio-button v-for="lv in DORM_CHECK_LEVELS" :key="lv" :value="lv">{{ lv }}</el-radio-button>
          </el-radio-group>
        </div>
      </div>
      <template #footer>
        <el-button @click="checkDialog = false">取消</el-button>
        <el-button type="primary" @click="saveCheck">保存本次检查</el-button>
      </template>
    </el-dialog>

    <!-- 宿舍详情：成员名单 + 床位 + 卫生时间线 -->
    <el-drawer v-model="detailDrawer" :title="detailTitle" size="440px">
      <div v-if="currentRoom" class="detail">
        <div class="detail-badges">
          <el-tag v-if="!singleClass && hasOutsider(currentRoom)" type="danger" size="small" effect="dark">跨辅导员混宿</el-tag>
          <el-tag v-else-if="isMixed(currentRoom)" type="warning" size="small" effect="dark">混宿</el-tag>
          <span v-if="latestClean(currentRoom)" class="dorm-clean-tag" :class="`dorm-clean-tag--${latestClean(currentRoom).level}`">
            最近卫生 {{ latestClean(currentRoom).level }}（{{ latestClean(currentRoom).date }}）
          </span>
        </div>

        <div class="detail-section">宿舍成员与床位</div>
        <div class="detail-members">
          <div v-for="(item, i) in bedList(currentRoom)" :key="i" class="detail-member">
            <span class="detail-member__bed">{{ item.bed }}</span>
            <a class="detail-member__name" v-activate @click="onMemberClick(currentRoom, item.name)"><AvatarChip :name="item.name" size="small" /></a>
            <span v-if="isOutsider(currentRoom, item.name)" class="detail-member__counselor">
              {{ singleClass ? '未在名单' : `辅导员：${outsiderInfo(currentRoom, item.name).counselor || '待补'}` }}
            </span>
            <el-tag v-if="item.name === currentRoom.leader" type="warning" size="small" effect="dark">宿舍长</el-tag>
            <el-tag v-for="d in dutiesOf(item.name)" :key="d" size="small" effect="plain">{{ d }}</el-tag>
          </div>
          <div v-if="!currentRoom.members" class="detail-empty">（未登记成员）</div>
        </div>
        <div class="detail-caption">
          {{ singleClass
            ? '点击成员姓名可查看学生档案'
            : '点击成员姓名可查看学生档案 · 其他辅导员学生可维护其独立档案（不纳入本班学生名单）' }}
        </div>

        <div v-if="currentRoom.honor" class="detail-section">宿舍荣誉</div>
        <div v-if="currentRoom.honor" class="detail-honor">
          <el-tag type="success" effect="dark">文明宿舍</el-tag>
          <span class="detail-honor__date">获得于 {{ currentRoom.honor.date }}</span>
        </div>

        <div class="detail-section detail-section--with-action">
          安全记录
          <el-button link size="small" type="primary" @click="openSafetyAdd">添加记录</el-button>
        </div>
        <div v-if="currentRoom.safety?.length" class="detail-safety">
          <div v-for="(s, i) in currentRoom.safety" :key="i" class="safety-item">
            <el-tag :type="s.type === '舍友矛盾' ? 'warning' : s.type === '其他' ? 'info' : 'danger'" size="small" effect="dark">{{ s.type }}</el-tag>
            <div class="safety-item__body">
              <div class="safety-item__desc">
                {{ s.desc }}
                <span v-if="s.studentName" class="safety-item__who">涉及：<a class="safety-item__who-name" v-activate @click="openStudentProfile(s.studentName)">{{ store.studentLabel(s.studentName) }}</a></span>
              </div>
              <div v-if="s.note" class="safety-item__note">备注：{{ s.note }}</div>
              <div class="safety-item__meta">{{ s.date }} · {{ s.status }}</div>
            </div>
            <div class="safety-item__ops">
              <el-button link size="small" @click="openSafetyEdit(s, i)">编辑</el-button>
              <el-button link size="small" type="danger" @click="removeSafety(i)">删除</el-button>
            </div>
          </div>
        </div>
        <div v-else class="detail-empty">暂无安全记录，可点击「添加记录」录入违禁电器或舍友矛盾</div>

        <div class="detail-section">卫生检查记录</div>
        <el-timeline v-if="sortedCleans(currentRoom).length">
          <el-timeline-item
            v-for="(c, i) in sortedCleans(currentRoom)"
            :key="i"
            :timestamp="c.date"
            placement="top"
            :type="cleanColor(c.level)"
          >
            <span class="clean-level" :class="`clean-level--${c.level}`">{{ c.level }}</span>
            <span class="clean-muted">{{ c.note || '宿舍卫生检查' }}</span>
          </el-timeline-item>
        </el-timeline>
        <div v-else class="detail-empty">暂无卫生检查记录，可点击右上角「卫生检查」添加</div>
      </div>
    </el-drawer>

    <!-- 安全记录编辑弹窗 -->
    <el-dialog v-model="safetyDialog" :title="safetyEditingIndex >= 0 ? '编辑安全记录' : '新增安全记录'" width="500px">
      <el-form label-width="88px" size="small">
        <el-form-item label="类型">
          <el-select v-model="safetyDraft.type" style="width: 100%">
            <el-option v-for="t in SAFETY_TYPES" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="涉及同学">
          <el-select v-model="safetyDraft.studentName" clearable filterable placeholder="选择宿舍成员（可空）" style="width: 100%">
            <el-option v-for="n in sortedMemberNames(currentRoom?.members || '')" :key="n" :label="store.studentLabel(n)" :value="n" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="safetyDraft.desc" placeholder="如：发现电煮锅 / 值日分工争议" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="safetyDraft.note" type="textarea" :rows="2" placeholder="补充说明，细化到个人等" />
        </el-form-item>
        <el-form-item label="日期">
          <el-date-picker v-model="safetyDraft.date" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="safetyDraft.status" style="width: 100%">
            <el-option v-for="s in SAFETY_STATUS" :key="s" :label="s" :value="s" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="safetyDialog = false">取消</el-button>
        <el-button type="primary" @click="saveSafety">保存</el-button>
      </template>
    </el-dialog>

    <!-- 其他辅导员学生档案弹窗（不纳入本班学生名单） -->
    <el-dialog v-model="outsiderDialog" title="其他辅导员学生档案" width="480px">
      <el-form label-width="88px" size="small">
        <el-form-item label="姓名">
          <el-input :model-value="outsiderName" disabled />
        </el-form-item>
        <el-form-item label="辅导员">
          <el-input v-model="outsiderDraft.counselor" placeholder="该生所属辅导员姓名" />
        </el-form-item>
        <el-form-item label="所在班级">
          <el-input v-model="outsiderDraft.college" placeholder="如：24机械3班（其他学院/其他辅导员）" />
        </el-form-item>
        <el-form-item label="联系方式">
          <el-input v-model="outsiderDraft.phone" placeholder="手机号 / 家长电话" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="outsiderDraft.note" type="textarea" :rows="3" placeholder="家庭情况、注意事项等，方便掌握情况" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="outsiderDialog = false">取消</el-button>
        <el-button type="primary" @click="saveOutsider">保存档案</el-button>
      </template>
    </el-dialog>

    <EditorModal ref="editorRef" :title="editingId ? '编辑宿舍' : '新增宿舍'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceClassSync } from '../utils/workspaceContext'
import { useCrud } from '../utils/useCrud'
import { confirmDanger } from '../utils/confirmDanger'
import { DORM_CHECK_LEVELS } from '../utils/constants/status'
import { splitNames } from '../utils/nameList'
import { sortStudentNamesByNo } from '../utils/studentSort'
import AvatarChip from '../components/input/AvatarChip.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

// 筛选状态走共享存储（模块 E）：切页回来筛选不丢。一律用 ui.xxx（reactive 属性）。
const ui = useViewState('dorm', { filterClass: '', filterBuilding: '' })
const { canPickClass, singleClass } = useWorkspaceClassSync(ui)
const router = useRouter()

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'dorm',
  idPrefix: 'dorm',
  touch: true,
  messages: { added: '宿舍已添加', updated: '宿舍已更新' },
  subject: '宿舍',
  describe: (r) => [r.building, r.room].filter(Boolean).join(' '),
  defaults: () => ({
    building: '', room: '', capacity: 4, members: '', date: today(), issues: '', status: '正常'
  })
})

const formFields = [
  { key: 'building', label: '楼栋', type: 'input', placeholder: '如：1号楼' },
  { key: 'room', label: '房间号', type: 'input', placeholder: '如：301' },
  { key: 'capacity', label: '可住人数', type: 'number' },
  {
    key: 'members', label: '成员', type: 'student-multi',
    placeholder: singleClass
      ? '从本班学生名单选择（按床位顺序）'
      : '从学生名单选择（按床位顺序），也支持直接输入不在名单的学生（如其他辅导员学生）'
  },
  { key: 'date', label: '最近检查日期', type: 'date' },
  { key: 'issues', label: '问题', type: 'textarea', rows: 2, placeholder: '检查发现的问题' }
]

const buildingList = computed(() => {
  const buildings = new Set(store.dorm.map(d => d.building).filter(Boolean))
  return [...buildings].sort()
})

// 分隔符定义在 utils/nameList.js：删学生时清理成员用的是同一套语法，
// 两边必须一致，否则会出现"界面上不算成员、清理时又摘不掉"的错位。
const memberNames = splitNames
// 宿舍成员：本班学生显示（姓名 · 班级 · 性别），其他辅导员学生显示（姓名 · 辅导员：XX）
function memberChips(room) {
  return sortedMemberNames(room.members).map(name => {
    const s = store.studentByName(name)
    if (s) return { name, label: store.studentLabel(name), outsider: false }
    // 班委端单班：不在本班名单就是「未在名单」，不存在「其他辅导员学生」这一说。
    if (singleClass) return { name, label: `${name} · 未在名单`, outsider: true }
    const c = outsiderInfo(room, name).counselor
    return { name, label: c ? `${name} · 辅导员：${c}` : `${name} · 其他辅导员`, outsider: true }
  })
}
function sortedMemberNames(members) {
  const names = memberNames(members)
  return sortStudentNamesByNo(store.students, names)
}
// 其他辅导员学生档案信息（存在宿舍 ext 字段，不纳入学生名单）
function outsiderInfo(room, name) {
  return (room.ext && room.ext[name]) || {}
}
function isOutsider(room, name) {
  return !store.studentByName(name)
}
// 点击成员：本班学生跳档案；其他辅导员学生打开其档案弹窗
function onMemberClick(room, name) {
  if (isOutsider(room, name)) {
    if (singleClass) {
      ElMessage.info('该成员不在本班学生名单里，请先核对名单或更正宿舍成员')
      return
    }
    openOutsiderProfile(room, name)
  }
  else openStudentProfile(name)
}
const outsiderDialog = ref(false)
const outsiderName = ref('')
const outsiderRoomId = ref(null)
const outsiderDraft = ref({ counselor: '', college: '', phone: '', note: '' })
function openOutsiderProfile(room, name) {
  outsiderName.value = name
  outsiderRoomId.value = room.id
  const info = outsiderInfo(room, name)
  outsiderDraft.value = {
    counselor: info.counselor || '',
    college: info.college || '',
    phone: info.phone || '',
    note: info.note || ''
  }
  outsiderDialog.value = true
}
function saveOutsider() {
  const room = store.dorm.find(d => d.id === outsiderRoomId.value)
  if (!room) return
  const nextExt = { ...(room.ext || {}), [outsiderName.value]: { ...outsiderDraft.value } }
  const result = writeDormPatch(room, { ext: nextExt }, 'dorm:校外住宿档案')
  if (!result.ok) return
  outsiderDialog.value = false
  ElMessage.success('档案已保存')
}
// 现任班委任职（班团组织里未卸任的记录）
function dutiesOf(name) {
  return store.org
    .filter(o => o.studentName === name && !o.endDate)
    .map(o => o.position)
}
function memberCount(room) {
  return memberNames(room.members).length
}
// 容量：X人间 · 满员 / 未满 · 空K位
function capacityText(room) {
  const cap = room.capacity || 4
  const n = memberCount(room)
  const lack = cap - n
  if (lack <= 0) return `${cap}人间 · 满员`
  return `${cap}人间 · 未满 · 空${lack}位`
}
function dormHasClass(d, cls) {
  return memberNames(d.members).some(name => store.classOf(name) === cls)
}
// 混宿：成员班级不止一个，或含非本辅导员名单的学生（跨辅导员混宿）
function hasOutsider(room) {
  return memberNames(room.members).some(name => !store.studentByName(name))
}
function isMixed(room) {
  const classes = new Set(memberNames(room.members).map(name => store.classOf(name)).filter(Boolean))
  return classes.size > 1
}
// 卫生档位色
function cleanColor(level) {
  return { 优: 'success', 良: 'warning', 差: 'danger' }[level] || 'info'
}
// 最新一次卫生检查（按日期升序取最后一条）
function latestClean(room) {
  const arr = [...(room.cleans || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)))
  return arr.length ? arr[arr.length - 1] : null
}
// 时间线（倒序）
function sortedCleans(room) {
  return [...(room.cleans || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))
}
// 成员 + 床位
function bedList(room) {
  const originalNames = memberNames(room.members)
  const names = sortedMemberNames(room.members)
  const beds = room.beds || []
  const bedOf = new Map(originalNames.map((name, i) => [name, beds[i] || `${i + 1}号床`]))
  return names.map(name => ({ name, bed: bedOf.get(name) }))
}

const filteredRooms = computed(() => {
  let list = [...store.dorm]
  if (ui.filterBuilding) list = list.filter(d => d.building === ui.filterBuilding)
  if (ui.filterClass) list = list.filter(d => dormHasClass(d, ui.filterClass))
  return list.sort((a, b) => String(a.building).localeCompare(String(b.building)) || String(a.room).localeCompare(String(b.room)))
})

// ---- 卫生检查（批量） ----
const checkDialog = ref(false)
const checkDate = ref(today())
const allRooms = computed(() => [...store.dorm].sort((a, b) => String(a.building).localeCompare(String(b.building)) || String(a.room).localeCompare(String(b.room))))

function shortMembers(room) {
  const names = sortedMemberNames(room.members)
  return names.length ? names.join('、') : '（未登记成员）'
}

/**
 * 本次检查的评级**只活在这次对话框里**（roomKey → '优'|'良'|'差'）。
 *
 * 旧写法把 checkLevel 直接挂在 store 的宿舍记录上：saveCheck 之后
 * `markDirty('dorm')` 会把整份宿舍数据落盘，于是这个纯界面用的字段被永久写进
 * 数据库（备份、AI 查询、导入导出全都多带一个没人认识的字段）；而 openCheck
 * 又用 `r.checkLevel || null` 把它读回来预填，下一次检查会拿着上次的评级当成
 * 默认值 —— 用户不改就会把同一批评级按新日期再存一遍，同一天点两次更是直接重复。
 *
 * 收进组件本地后，这两个副作用一次性消失。保存时按日期**覆盖**同一天的旧记录，
 * 让"这一天检查过了，再改一遍"是修正而不是追加。
 */
const checkLevels = ref({})
function roomKey(room) { return `${room.building || ''}|${room.room || ''}` }

function setAll(level) {
  const next = {}
  allRooms.value.forEach(r => { next[roomKey(r)] = level })
  checkLevels.value = next
}
function openCheck() {
  checkDate.value = today()
  checkLevels.value = {}   // 每次检查从空白开始，不复用上一次的评级
  checkDialog.value = true
}

/**
 * P0-3：宿舍嵌套记录（cleans/safety/ext）写入统一走 mutation 层——
 * 生成 operationId/revision/outbox/操作日志（班内同步可见、日志可撤销），
 * 不再「直接改数组 + markDirty」（那样不同步、不留痕、删了撤不回）。
 */
function writeDormPatch(room, patch, reason) {
  const service = store.mutations
  if (!service || typeof service.updateRecord !== 'function') {
    ElMessage.error('写入服务不可用，保存失败')
    return { ok: false }
  }
  const result = service.updateRecord({
    collection: 'dorm',
    id: room.id,
    patch,
    expectedRevision: room.revision,
    reason
  })
  if (!result.ok) ElMessage.error(result.conflict?.message || '保存失败，请重试')
  return result
}

function saveCheck() {
  const date = checkDate.value || today()
  let saved = 0
  for (const room of allRooms.value) {
    const level = checkLevels.value[roomKey(room)]
    if (!level) continue
    // 同一天已有记录 → 改它，不再追加一条；整体以 patch 写入（可撤销、可同步）。
    const nextCleans = [...(room.cleans || [])]
    const sameDay = nextCleans.find(c => c.date === date)
    if (sameDay) sameDay.level = level
    else nextCleans.push({ date, level })
    const result = writeDormPatch(room, { cleans: nextCleans, date }, 'dorm:卫生检查')
    if (result.ok) saved++
  }
  checkLevels.value = {}
  checkDialog.value = false
  ElMessage.success(`本次卫生检查已保存 ${saved} 间宿舍`)
}

// ---- 宿舍详情 ----
const detailDrawer = ref(false)
const currentRoom = ref(null)
const detailTitle = computed(() => {
  const r = currentRoom.value
  return r ? `${r.building} ${r.room}` : '宿舍详情'
})
function openDetail(room) {
  currentRoom.value = room
  detailDrawer.value = true
}

// 点击学生姓名 → 打开学生档案（跳转学生档案页并自动展开该生档案抽屉）
// 用路由 query 传递学生 id：Students.vue 挂载/激活时读取 query.profile 打开抽屉。
// 这是最确定性的机制——不依赖 store 信号跨组件消费的时序，也不受 keep-alive 缓存影响
function openStudentProfile(name) {
  const s = store.studentByName(name)
  if (!s) return
  if (router.currentRoute.value.path === '/students' && router.currentRoute.value.query.profile === s.id) {
    // 已在目标状态，重新触发一次打开（避免只跳转不开抽屉）
    store.openGlobalProfile(s.id)
    return
  }
  router.push({ path: '/students', query: { profile: s.id } })
}

// ---- 安全记录：编辑 / 新增 / 删除（可细化到个人、带备注） ----
const SAFETY_TYPES = ['违禁电器', '舍友矛盾', '其他']
const SAFETY_STATUS = ['处理中', '已整改', '已调解', '跟进中']
const safetyDialog = ref(false)
const safetyEditingIndex = ref(-1)
const safetyDraft = ref({ type: '违禁电器', studentName: '', desc: '', note: '', date: today(), status: '处理中' })

function openSafetyAdd() {
  safetyEditingIndex.value = -1
  safetyDraft.value = { type: '违禁电器', studentName: '', desc: '', note: '', date: today(), status: '处理中' }
  safetyDialog.value = true
}
function openSafetyEdit(s, i) {
  safetyEditingIndex.value = i
  safetyDraft.value = {
    type: s.type || '违禁电器',
    studentName: s.studentName || '',
    desc: s.desc || '',
    note: s.note || '',
    date: s.date || today(),
    status: s.status || '处理中'
  }
  safetyDialog.value = true
}
function saveSafety() {
  const room = currentRoom.value
  if (!room) return
  const d = safetyDraft.value
  if (!d.desc) {
    ElMessage.warning('请填写描述')
    return
  }
  const rec = {
    type: d.type,
    studentName: d.studentName || '',
    desc: d.desc,
    note: d.note || '',
    date: d.date || today(),
    status: d.status
  }
  const nextSafety = [...(room.safety || [])]
  if (safetyEditingIndex.value >= 0) nextSafety[safetyEditingIndex.value] = rec
  else nextSafety.push(rec)
  const result = writeDormPatch(room, { safety: nextSafety }, 'dorm:安全记录')
  if (!result.ok) return
  safetyDialog.value = false
  ElMessage.success('安全记录已保存')
}
async function removeSafety(i) {
  const room = currentRoom.value
  if (!room) return
  const rec = (room.safety || [])[i]
  const what = rec ? `［${[rec.date, rec.desc].filter(Boolean).join(' · ')}］` : '这条'
  const roomName = [room.building, room.room].filter(Boolean).join(' ') || '这个宿舍'
  // P0-3：删除以 patch 写入（留痕、可撤销、可同步），不再直接 splice。
  if (!await confirmDanger(
    `将删除 ${roomName} 的${what}安全记录，删除后可在操作日志中撤销。`,
    '确认删除安全记录')) return
  const nextSafety = (room.safety || []).filter((_, idx) => idx !== i)
  const result = writeDormPatch(room, { safety: nextSafety }, 'dorm:删除安全记录')
  if (!result.ok) return
  ElMessage.success('安全记录已删除')
}
</script>

<style scoped>
.dorm-view { max-width: var(--content-max-wide); margin: 0 auto; }
.dorm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
.dorm-card { display: flex; flex-direction: column; min-height: 190px; padding: 14px 16px; border: 1px solid var(--line, #ecebe7); border-radius: 12px; background: var(--card, #fff); cursor: pointer; transition: box-shadow var(--dur-fast), border-color var(--dur-fast); }
.dorm-card:hover { box-shadow: 0 4px 14px rgba(0,0,0,.08); border-color: var(--line-2, #e5e3de); }
.dorm-card__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; min-height: 44px; }
.dorm-card__room {
  font-size: 15px; font-weight: 700; color: var(--text-1);
  display: flex; align-items: center; gap: 6px;
  /* v2.9 门牌感：房间号用等宽字体，像宿舍门牌编号 */
  font-family: var(--font-mono);
  letter-spacing: 0.5px;
}
.dorm-card__room::before {
  content: '';
  width: 3px; height: 14px; border-radius: 2px;
  background: var(--accent);
  flex-shrink: 0;
}
.dorm-gender-tag { font-size: 12px; border-radius: 999px; padding: 2px 8px; }
.dorm-gender-tag--male { color: var(--tag-male-ink); background: var(--tag-male-bg); }
.dorm-gender-tag--female { color: var(--tag-female-ink); background: var(--tag-female-bg); }
.dorm-card__leader { display: flex; align-items: center; gap: 4px; min-height: 18px; margin-top: 8px; font-size: 12px; color: var(--text-2); }
.dorm-card__leader-name { color: var(--accent, #6B8AFF); cursor: pointer; }
.dorm-card__leader-empty { color: var(--text-mute); }
.dorm-card__badges { display: flex; flex: 1; flex-wrap: wrap; align-items: flex-start; justify-content: flex-end; gap: 6px; min-height: 20px; max-width: 64%; }
.dorm-clean-tag { font-size: 12px; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
.dorm-clean-tag--优 { background: var(--ok-soft); color: var(--success-ink); }
.dorm-clean-tag--良 { background: var(--warn-soft); color: var(--warn-ink); }
.dorm-clean-tag--差 { background: var(--danger-soft); color: var(--danger-ink); }
.dorm-card__members { display: flex; flex-wrap: wrap; gap: 6px; min-height: 24px; margin-top: 10px; }
.dorm-member-tag { font-size: 12px; color: var(--text-2); background: var(--card-2, #f5f5f5); border: 1px solid var(--line-2); border-radius: 999px; padding: 2px 8px; }
.dorm-member-tag--link { cursor: pointer; transition: color var(--dur-fast), border-color var(--dur-fast); }
.dorm-member-tag--link:hover { color: var(--accent, #6B8AFF); border-color: var(--accent, #6B8AFF); }
.dorm-card__safety { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.dorm-safety-tag { font-size: 12px; border-radius: 999px; padding: 2px 8px; }
.dorm-safety-tag--device { color: var(--danger-ink); background: var(--danger-soft); }
.dorm-safety-tag--conflict { color: var(--warn-ink); background: var(--warn-soft); }
.dorm-member-empty, .detail-empty { font-size: 12px; color: var(--text-3); }
.dorm-card__foot { display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 12px; }
.dorm-card__meta { font-size: 12px; color: var(--text-mute); }
.dorm-card__ops { display: flex; gap: 2px; opacity: 0; transition: opacity var(--dur-fast); }
.dorm-card:hover .dorm-card__ops { opacity: 1; }

.check-head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.check-head__label { font-size: 13px; color: var(--text-2); }
.check-list { max-height: 46vh; overflow-y: auto; border-top: 1px solid var(--line, #ecebe7); }
.check-item { display: flex; align-items: center; gap: 10px; padding: 10px 4px; border-bottom: 1px solid var(--line-2); }
.check-item__name { font-size: 14px; font-weight: 600; color: var(--text-1); min-width: 110px; display: flex; align-items: center; gap: 6px; }
.check-item__mix { font-size: 11px; color: var(--warn-ink); background: var(--warn-soft); border-radius: 999px; padding: 1px 8px; }
.check-item__mix--outer { color: var(--danger-ink); background: var(--danger-soft); font-weight: 600; }
.check-item__members { flex: 1; min-width: 0; font-size: 12px; color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.detail-badges { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.detail-section { font-size: 14px; font-weight: 600; color: var(--text-1); margin: 18px 0 10px; padding-left: 8px; border-left: 3px solid var(--accent, #6B8AFF); }
.detail-section--with-action { display: flex; align-items: center; gap: 8px; }
.detail-members { display: flex; flex-direction: column; gap: 8px; }
.detail-member { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.detail-member__bed { font-size: 12px; color: var(--text-2); background: var(--card-2, #f5f5f5); border: 1px solid var(--line-2); border-radius: 6px; padding: 2px 8px; min-width: 52px; text-align: center; }
.detail-member__counselor { font-size: 12px; color: var(--danger-ink); background: var(--danger-soft); border-radius: 4px; padding: 1px 6px; margin-left: 6px; white-space: nowrap; }
.detail-member__name { cursor: pointer; }
.detail-caption { font-size: 11px; color: var(--text-mute); margin-top: 8px; }
.detail-honor { display: flex; align-items: center; gap: 8px; }
.detail-honor__date { font-size: 12px; color: var(--text-3); }
.detail-safety { display: flex; flex-direction: column; gap: 10px; }
.safety-item { display: flex; gap: 10px; align-items: flex-start; background: var(--card-2, #fafafa); border: 1px solid var(--line-2); border-radius: 8px; padding: 10px 12px; }
.safety-item__body { flex: 1; min-width: 0; }
.safety-item__desc { font-size: 13px; color: var(--text-1); }
.safety-item__who { color: var(--text-2); }
.safety-item__who-name { color: var(--accent, #6B8AFF); cursor: pointer; }
.safety-item__note { font-size: 12px; color: var(--text-2); margin-top: 3px; }
.safety-item__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.safety-item__ops { display: flex; gap: 2px; align-self: center; }
.clean-level { font-weight: 600; }
.clean-level--优 { color: var(--success-ink); }
.clean-level--良 { color: var(--warn-ink); }
.clean-level--差 { color: var(--danger-ink); }
.clean-muted { font-size: 12px; color: var(--text-3); margin-left: 8px; }
</style>
