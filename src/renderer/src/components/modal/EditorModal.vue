/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    :width="width"
    :close-on-click-modal="false"
    :before-close="handleBeforeClose"
    destroy-on-close
    @close="onClose"
  >
    <!-- P10 常用模板：套用 / 存为模板（只在启用 templateKey 的弹窗出现） -->
    <div v-if="templateKey" class="tmpl-bar">
      <el-dropdown trigger="click" @command="applyTemplate">
        <el-button size="small" type="primary" plain>
          <el-icon><Collection /></el-icon> 套用模板
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-for="t in templates" :key="t.id" :command="t">{{ t.label }}</el-dropdown-item>
            <el-dropdown-item v-if="!templates.length" disabled>暂无模板</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-button size="small" @click="saveAsTemplate">
        <el-icon><Plus /></el-icon> 存为模板
      </el-button>
      <span class="tmpl-bar__hint">把常用话术/内容保存下来，下次一键套用</span>
    </div>

    <!-- E-1：提交校验失败时顶部给一份「还有 N 处」摘要，读屏可播报，配合 scroll-to-error 定位。 -->
    <div v-if="errorSummary.length" class="form-error-summary" role="alert" aria-live="assertive">
      <div class="form-error-summary__title">还有 {{ errorSummary.length }} 处需要处理</div>
      <ul class="form-error-summary__list">
        <li v-for="(item, i) in errorSummary" :key="item.key + i">
          <span class="form-error-summary__label">{{ item.label }}</span>
          <span class="form-error-summary__msg">{{ item.message }}</span>
        </li>
      </ul>
    </div>

    <el-form
      ref="formRef"
      :model="formData"
      :rules="computedRules"
      :label-width="labelWidth"
      label-position="right"
      scroll-to-error
      @keydown="onFormKeydown"
    >
      <template v-for="field in fields" :key="field.key || field.label">
      <el-form-item
        v-if="!fieldHidden(field)"
        :label="field.type === 'group' ? '' : field.label"
        :prop="field.type === 'group' ? undefined : field.key"
      >
        <template v-if="field.type === 'group'">
          <div class="form-group-title">{{ field.label }}</div>
        </template>
        <template v-else>
        <!-- 输入框 -->
        <el-input
          v-if="field.type === 'input' || !field.type"
          v-model="formData[field.key]"
          :placeholder="field.placeholder"
          :maxlength="field.maxlength"
          show-word-limit
        />

        <!-- 文本域 -->
        <el-input
          v-else-if="field.type === 'textarea'"
          v-model="formData[field.key]"
          type="textarea"
          :rows="field.rows || 3"
          :placeholder="field.placeholder"
          :maxlength="field.maxlength"
          show-word-limit
        />

        <!-- 学生：从花名册里搜，也允许手输（转专业、新生还没建档的情况） -->
        <el-select
          v-else-if="field.type === 'student'"
          :model-value="formData[field.key]"
          :placeholder="field.placeholder || '选择或输入学生姓名'"
          filterable
          allow-create
          default-first-option
          clearable
          style="width: 100%"
          @update:model-value="onStudentPick(field, $event)"
        >
          <el-option
            v-for="s in studentOptions"
            :key="s.id || s.name"
            :label="s.name"
            :value="s.name"
          >
            <span>{{ s.name }}</span>
            <span class="student-option__meta">{{ [s.studentNo, s.class].filter(Boolean).join(' · ') }}</span>
          </el-option>
        </el-select>

        <!-- 学生多选：从花名册勾选多人（成员、名单等），也允许手输 -->
        <el-select
          v-else-if="field.type === 'student-multi'"
          :model-value="parseMulti(formData[field.key])"
          :placeholder="field.placeholder || '从学生名单选择（可多选，也可直接输入不在名单的学生）'"
          filterable
          multiple
          allow-create
          default-first-option
          clearable
          style="width: 100%"
          @update:model-value="(val) => onMultiPick(field, val)"
        >
          <el-option
            v-for="s in studentOptions"
            :key="s.id || s.name"
            :label="s.name"
            :value="s.name"
          >
            <span>{{ s.name }}</span>
            <span class="student-option__meta">{{ [s.studentNo, s.class].filter(Boolean).join(' · ') }}</span>
          </el-option>
        </el-select>

        <!-- 照片：压缩后存进记录 -->
        <PhotoUpload
          v-else-if="field.type === 'photo'"
          v-model="formData[field.key]"
        />

        <!-- 标签：一串词，存成一个「、」分隔的字符串（与姓名列表同一套读写，
             只是**不把空白当分隔符** —— 标签里的空格是内容的一部分）。
             选项来自 field.options：既可以从已有的词里挑，也可以现打一个。 -->
        <el-select
          v-else-if="field.type === 'tags'"
          :model-value="splitTokens(formData[field.key])"
          :placeholder="field.placeholder || '敲一个词回车就是一个标签'"
          multiple
          filterable
          allow-create
          default-first-option
          clearable
          style="width: 100%"
          @update:model-value="(val) => { formData[field.key] = joinTokens(val) }"
        >
          <el-option v-for="opt in resolveOptions(field)" :key="opt" :label="opt" :value="opt" />
        </el-select>

        <!-- 下拉选择：`allowCreate` 的字段可以"选不到就自己写"（年级/民族这类
             字典一定会过期的）—— 可手输就必须能搜索，所以 filterable 跟着它一起开；
             `normalize` 则把刚写下的值立刻归一，让人当场看见它变成了什么，
             而不是存进去以后在按民族统计的报表里才发现多出一列。 -->
        <el-select
          v-else-if="field.type === 'select'"
          :model-value="formData[field.key]"
          :placeholder="field.placeholder"
          :filterable="!!field.allowCreate"
          :allow-create="!!field.allowCreate"
          :default-first-option="!!field.allowCreate"
          clearable
          style="width: 100%"
          @update:model-value="onSelect(field, $event)"
        >
          <el-option
            v-for="opt in resolveOptions(field)"
            :key="opt.value || opt"
            :label="opt.label || opt"
            :value="opt.value || opt"
          />
        </el-select>

        <!-- 日期 -->
        <el-date-picker
          v-else-if="field.type === 'date'"
          v-model="formData[field.key]"
          type="date"
          :placeholder="field.placeholder || '选择日期'"
          value-format="YYYY-MM-DD"
          style="width: 100%"
        />

        <!-- 日期范围 -->
        <el-date-picker
          v-else-if="field.type === 'daterange'"
          v-model="formData[field.key]"
          type="daterange"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          value-format="YYYY-MM-DD"
          style="width: 100%"
        />

        <!-- 数字 -->
        <el-input-number
          v-else-if="field.type === 'number'"
          v-model="formData[field.key]"
          :min="field.min"
          :max="field.max"
          :step="field.step || 1"
          style="width: 100%"
        />

        <!-- 开关 -->
        <el-switch
          v-else-if="field.type === 'switch'"
          v-model="formData[field.key]"
        />

        <!-- 家庭成员：家庭人数 + 成员子表（关系/姓名/电话/身体/工作） -->
        <FamilyEditor
          v-else-if="field.type === 'family'"
          v-model="formData[field.key]"
        />
        </template>
      </el-form-item>
      </template>
    </el-form>

    <template #footer>
      <slot name="footer" :has-draft="hasDraft" :clear-draft="draftClear" :saving="saving">
        <el-button :disabled="saving" @click="close">取消</el-button>
        <el-button type="primary" :loading="saving" @click="onSubmit">
          {{ submitText }}
        </el-button>
      </slot>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { uid } from '../../utils/dates'
import { useAppStore } from '../../stores/appStore'
import { splitNames, joinNames, splitTokens, joinTokens } from '../../utils/nameList'
import { useFormDraft } from '../../utils/useFormDraft'
import { resetFormTo } from '../../utils/formReset'
import { summarizeFormErrors } from '../../utils/formErrors'
import { sortStudentsByNo } from '../../utils/studentSort'
import { resolveStudent } from '../../utils/studentRelation'
import PhotoUpload from '../input/PhotoUpload.vue'
import FamilyEditor from '../input/FamilyEditor.vue'

const store = useAppStore()

// 同名只留一条，按姓名排序；空名字的跳过
const studentOptions = computed(() => {
  const seen = new Set()
  const out = []
  for (const s of store.students || []) {
    if (!s.name || seen.has(s.name)) continue
    seen.add(s.name)
    out.push(s)
  }
  return sortStudentsByNo(out)
})

const props = defineProps({
  title: { type: String, default: '编辑' },
  width: { type: String, default: '560px' },
  labelWidth: { type: String, default: '100px' },
  fields: { type: Array, required: true },
  modelValue: { type: Object, default: () => ({}) },
  rules: { type: Object, default: () => ({}) },
  submitText: { type: String, default: '保存' },
  // P7 草稿：draftKey 传集合名（如 'talks'）即启用长文本字段草稿；
  // isEdit 为 true 时不写入草稿（编辑既有记录不得覆盖新增草稿）
  draftKey: { type: String, default: '' },
  isEdit: { type: Boolean, default: false },
  // P10 模板库：templateKey 传集合名（如 'talks'）即启用「套用模板 / 存为模板」
  templateKey: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue', 'submit', 'close'])

const visible = ref(false)
const saving = ref(false)
/** E-1：校验失败时的错误摘要（label + message 列表）。 */
const errorSummary = ref([])
const formRef = ref(null)
const formData = reactive({})

/** 打开那一刻的表单指纹；null = 还没打开过（见 isDirty） */
let baseline = null

// P7 草稿：只存长文本字段；编辑态（isEdit）不写草稿
const draftFields = computed(() => props.fields.filter(f => f.type === 'textarea').map(f => f.key))
const { hasDraft, apply: applyDraft, clear: draftClear } = useFormDraft(
  props.draftKey, formData, draftFields, () => !props.isEdit
)

// —— P10 常用模板 ——
const templates = ref([])
const TPL_KEY = computed(() => (props.templateKey ? `wb:templates:${props.templateKey}` : ''))

function loadTemplates() {
  if (!TPL_KEY.value) return
  try {
    templates.value = JSON.parse(localStorage.getItem(TPL_KEY.value) || '[]')
  } catch (_) {
    templates.value = []
  }
}

function applyTemplate(t) {
  if (!t || !t.data) return
  Object.assign(formData, t.data)
  ElMessage.success(`已套用「${t.label}」`)
}

function saveAsTemplate() {
  if (!TPL_KEY.value) return
  const pick = {}
  for (const f of props.fields) {
    if (['student', 'student-multi', 'photo', 'switch'].includes(f.type)) continue
    const v = formData[f.key]
    if (v !== undefined && v !== null && String(v).trim() !== '') pick[f.key] = v
  }
  if (!Object.keys(pick).length) {
    ElMessage.warning('当前表单还没有可保存的内容')
    return
  }
  ElMessageBox.prompt('给这个模板起个名字', '保存为常用模板', {
    confirmButtonText: '保存',
    cancelButtonText: '取消',
    inputPlaceholder: '例如：违纪谈话话术 / 开学谈心模板'
  }).then(({ value }) => {
    const name = String(value || '').trim()
    if (!name) return
    const list = JSON.parse(localStorage.getItem(TPL_KEY.value) || '[]')
    list.unshift({ id: uid(), label: name, data: pick, at: new Date().toISOString() })
    localStorage.setItem(TPL_KEY.value, JSON.stringify(list.slice(0, 30)))
    loadTemplates()
    ElMessage.success(`已保存模板「${name}」`)
  }).catch(() => { /* 取消 */ })
}

/**
 * 从 fields 自动生成验证规则，与外部 rules 合并。
 *
 * 支持两种字段级声明：
 *   `required: true`                 —— 必填
 *   `validator(value, formData)`     —— 自定义校验，**能读到本次表单的全部值**，
 *       所以「结束日期不能早于开始日期」「学号不能与别人重复」这类跨字段、
 *       跨记录的检查也挂在这里。返回 true / undefined / '' 表示通过，
 *       返回字符串则原样作为错误文案显示在字段下方。
 *
 * 为什么跨字段校验必须走这里，而不是像以前那样在页面的 onSubmit 里自己判：
 * EditorModal 是「validate → emit → 关弹窗」的顺序，页面的 onSubmit 拿到
 * emit 时弹窗**已经关了**。Tasks.vue 的日程填报就这么写了先后校验，
 * 结果是黄条提示浮在空荡荡的页面上，用户刚填的一屏内容全丢，得重开重填。
 * 挂进 fields 之后，校验发生在关闭之前，错误直接标在对应输入框下面。
 */
const computedRules = computed(() => {
  const auto = {}
  for (const f of props.fields) {
    const rules = []
    if (f.required) {
      const isChoice = f.type === 'select' || f.type === 'student' || f.type === 'date'
      rules.push({ required: true, message: `请填写${f.label}`, trigger: isChoice ? 'change' : 'blur' })
    }
    if (typeof f.validator === 'function') {
      rules.push({
        validator: (rule, value, callback) => {
          const verdict = f.validator(value, formData)
          if (verdict === true || verdict === undefined || verdict === null || verdict === '') {
            callback()
          } else {
            callback(new Error(typeof verdict === 'string' ? verdict : `${f.label}填写有误`))
          }
        },
        trigger: f.validateTrigger || 'change'
      })
    }
    if (rules.length) auto[f.key] = rules
  }
  return { ...auto, ...props.rules }
})

// 同步外部值
watch(() => props.modelValue, (val) => {
  Object.assign(formData, val || {})
}, { immediate: true, deep: true })

/**
 * 选人控件的写入口。
 *
 * 不能继续用 `v-model`：那个写法只写姓名，而 `idKey` 得跟着一起维护。
 * 这里只负责写姓名，id 在提交时按姓名统一解析（见 resolveIdKeys）——
 * 编辑中途反复改选也不用管残留，反正最后以姓名为准。
 */
function onStudentPick(field, value) {
  formData[field.key] = value
}

// 学生多选：存的是顿号/逗号分隔的字符串，弹窗内转数组，保存时回写字符串。
// 分隔符与 Dorm 成员、删学生后的清理共用 utils/nameList.js，别各写一份正则。
function parseMulti(str) {
  return splitNames(str)
}
function onMultiPick(field, arr) {
  formData[field.key] = joinNames(arr)
}

// 下拉选项：支持静态数组，也支持函数（按当前表单值动态求值，
// 例如资助记录的「等级」随「类型」切换为 A/B/C 类或国家励志助学金）
function resolveOptions(field) {
  const raw = field.options
  return typeof raw === 'function' ? raw(formData) : (raw || [])
}

/**
 * 下拉选中（含 allowCreate 手写的值）。字段可以声明 `normalize`，
 * 把刚写下的值立刻换成标准写法 —— 例如民族的「汉」→「汉族」。
 * 在这里做而不是保存时做：让人**当场看见**值变成了什么，
 * 而不是存完以后在按民族统计的报表里才发现多出一列。
 * 声明了 normalize 的字段一律走这条路径（不再是 v-model）。
 */
function onSelect(field, value) {
  formData[field.key] = field.normalize ? field.normalize(value) : value
}

// 字段是否隐藏：支持静态布尔或函数（按当前表单值动态判断，
// 例如科创成果选「论文」时隐藏「级别」字段）
function fieldHidden(field) {
  if (typeof field.hidden === 'function') return !!field.hidden(formData)
  return !!field.hidden
}

/**
 * 打开弹窗。
 *
 * 不带 data 的那条路（所有「新增」都走它）**必须在打开这一刻跟外部表单对齐一次**，
 * 光靠上面那个 `watch(props.modelValue)` 是不够的 —— 实测：
 *
 *   点「新增」→ 保存 → 再点「新增」，弹窗把**刚才那条记录原样带出来**。
 *
 * 原因是保存并不改写外部表单：`useCrud.onSubmit` 只读 `formData`，从不写回，
 * 而弹窗里的输入只写本组件自己的副本。所以第二次 `openAdd()` 里那句
 * `Object.assign(formData, makeDefaults())` 赋进去的还是原来那批默认值，
 * 一个字段都没变 —— 响应式不触发、watch 不跑，上一条记录的内容就留在了副本里。
 * 用户只改个标题就保存，单位、文号、日期、摘要会一起复制过去，而界面上
 * 没有任何地方提示这件事。24 个列表页共用本组件，所以每一页都中了这一条。
 *
 * 用 resetFormTo（先清后写）而不是 Object.assign：后者清不掉 defaults 里
 * 没有的键，上一次的 studentId 会跟着进下一条新记录（详见该函数的注）。
 */
function open(data) {
  loadTemplates()
  if (data) {
    Object.assign(formData, data)
  } else {
    resetFormTo(formData, props.modelValue)
    if (props.draftKey) applyDraft()
  }
  // 基准要在**自动套用草稿之后**取：新增时草稿已经填进去了，那不是"用户改的"，
  // 打开就关不该弹确认（草稿本来就还留在 localStorage 里，关掉并没弄丢什么）
  baseline = formSignature()
  errorSummary.value = []
  visible.value = true
  focusFirstControl()
}

/**
 * 表单内容的"指纹"，用来判断用户改过没有。
 *
 * 用排序后的键值 JSON 而不是引用比较：改任何一个输入框，`formData` 对象引用
 * 都没变（reactive 就地改），引用比较恒判"没改过"；而逐字段赋值再比对象也
 * 说不清嵌套的家庭成员数组。字符串化只认内容差异，键序还被排序消掉了。
 */
function formSignature() {
  return JSON.stringify(
    Object.keys(formData).sort().map(k => [k, formData[k] === undefined ? null : formData[k]])
  )
}

/** 打开之后有没有改过内容（没打开过就是 false） */
function isDirty() {
  return baseline !== null && formSignature() !== baseline
}

/**
 * 关闭前的拦截：改过就确认一次。
 *
 * 拦截点在**关之前**——`el-dialog` 的 before-close（右上角 × / ESC）和
 * 「取消」按钮都走这里。原先「取消」是直接 `visible = false`、× 也没有钩子，
 * 于是刚填的一屏内容一键蒸发，没有任何提示；而用户往往是在**填了很久之后**
 * 才意识到填错了地方，那一下损失最大。
 *
 * 表单**没改过**时不打扰（绝大多数关闭都是"点开看一眼就关"）。
 */
async function guardClose() {
  if (!isDirty()) return true
  try {
    await ElMessageBox.confirm('关闭后本次填写的内容不会保存。', '放弃未保存的修改', {
      confirmButtonText: '放弃修改',
      cancelButtonText: '继续编辑',
      type: 'warning'
    })
    return true
  } catch (_) {
    return false   // 选了"继续编辑"：留在弹窗里
  }
}

/** el-dialog 的 before-close：不调 done() 就是不关 */
function handleBeforeClose(done) {
  guardClose().then(ok => { if (ok) done() })
}

function close() {
  guardClose().then(ok => { if (ok) visible.value = false })
}

/** E-2：聚焦表单里第一个控件（打开弹窗时用）。 */
function focusFirstControl() {
  nextTick(() => {
    const el = formRef.value && formRef.value.$el
    if (!el) return
    const control = el.querySelector('input, textarea')
    if (control) control.focus()
  })
}

/** E-2：聚焦第一个带错误的字段（校验失败后用 Element Plus 的 is-error 定位）。 */
function focusFirstError() {
  nextTick(() => {
    const el = formRef.value && formRef.value.$el
    if (!el) return
    // E-3：错误字段的 aria 收口——读屏能把「字段」与「错误原因」关联播报。
    el.querySelectorAll('.el-form-item.is-error').forEach((item) => {
      const control = item.querySelector('input, textarea, .el-select')
      const msg = item.querySelector('.el-form-item__error')
      if (msg && !msg.id) msg.id = `form-error-${Math.random().toString(36).slice(2, 8)}`
      if (control) {
        control.setAttribute('aria-invalid', 'true')
        if (msg && msg.id) control.setAttribute('aria-describedby', msg.id)
      }
    })
    const first = el.querySelector(
      '.el-form-item.is-error input, .el-form-item.is-error textarea, .el-form-item.is-error .el-select'
    )
    if (first) first.focus()
  })
}

/** E-3：校验通过后清掉上一轮的 aria-invalid / aria-describedby 残留。 */
function clearErrorAria() {
  const el = formRef.value && formRef.value.$el
  if (!el) return
  el.querySelectorAll('[aria-invalid]').forEach((control) => {
    control.removeAttribute('aria-invalid')
    const desc = control.getAttribute('aria-describedby')
    if (desc && desc.startsWith('form-error-')) control.removeAttribute('aria-describedby')
  })
}

/**
 * 提交前把 `idKey` 与选中的姓名对齐。
 *
 * 这是「大部分记录只有 studentName、没有 studentId」的根治点：以前
 * `<el-option :value="s.name">` 只把姓名写进 `field.key`，而学生档案的聚合
 * 靠的正是这个 id。字段定义给了 `idKey` 才会写，所以另外二十来个没传
 * `idKey` 的页面，提交出去的数据逐字节不变。
 *
 * 放在提交时算、而不是打开时算，是为了不依赖 watch 的刷新时机：
 * `useCrud` 改的是它自己的 formData，本组件的副本靠 watch 同步，而 watch
 * 回调是异步的 —— 在 `open()` 里读到的还是上一份数据。
 *
 * 顺便解决一个更隐蔽的问题：`useCrud.openAdd` 用 `Object.assign(formData, defaults)`
 * 重置表单，**清不掉 defaults 里没有的键**。上一次编辑留下的 studentId 会带进
 * 下一次「新增」，于是新增的空记录挂到上一个人名下。按姓名重算就没有这个残留。
 */
function resolveIdKeys(payload) {
  const out = { ...payload }
  for (const field of props.fields) {
    if (!field.idKey) continue
    const r = resolveStudent(out[field.key], studentOptions.value)
    if (r.status === 'ambiguous') {
      return { error: `学生「${out[field.key]}」有 ${r.count} 位同名，请先在学生档案中确认具体是谁` }
    }
    // 手输的名字（转专业、还没建档的新生）匹配不到人，写空 —— 宁可没有关联，
    // 也不要指着一个不相干的学生
    out[field.idKey] = r.student ? r.student.id : ''
  }
  return { payload: out }
}

/**
 * 「最后一厘米」4.3：回车提交（多行字段除外）。
 *
 * 录入弹窗只有一个主操作，填完最后一个字段顺手回车是肌肉记忆。三种情况不能
 * 当提交：
 *   ① 多行文本（textarea）—— 回车是换行；
 *   ② 输入法组字中的回车（isComposing / keyCode 229）—— 那是"上屏"不是"确认"；
 *   ③ 下拉 / 日期 / 数字控件里的回车 —— 它们是"选中当前项"，抢过来会误提交。
 * 其余（普通输入框内回车）走与「保存」按钮完全相同的 onSubmit（防连点 + 校验）。
 */
/** @param {KeyboardEvent} e */
function onFormKeydown(e) {
  if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.isComposing || e.keyCode === 229) return
  const el = /** @type {any} */ (e.target)
  const tag = String((el && el.tagName) || '').toLowerCase()
  if (tag === 'textarea') return
  if (el && typeof el.closest === 'function' &&
    el.closest('.el-select, .el-date-editor, .el-input-number, .el-cascader, .el-autocomplete')) return
  e.preventDefault()
  onSubmit()
}

async function onSubmit() {
  // 防连点。置位必须在校验**之前**：`validate()` 是异步的，若先校验再置位，
  // 一次快速双击能在置位前挤进两次 emit —— 父级 useCrud.onSubmit 每次都
  // 新建一条记录（`uid(idPrefix)`），结果是同一条数据存了两遍、日志两条。
  if (saving.value) return
  if (!formRef.value) return
  saving.value = true
  try {
    await formRef.value.validate()
  } catch (err) {
    errorSummary.value = summarizeFormErrors(err, props.fields)
    saving.value = false   // 校验失败：弹窗不关，让用户改
    focusFirstError()
    return
  }
  try {
    const resolved = resolveIdKeys({ ...formData })
    if (resolved.error) {
      ElMessage.error(resolved.error)
      return
    }
    errorSummary.value = []
    clearErrorAria()
    emit('submit', resolved.payload)
    draftClear()
    visible.value = false
  } finally {
    // 置位期间按钮显示 loading —— 这在父级保存较慢（导出/写文件）时是唯一
    // 的"正在保存"反馈；此前 saving 只在 emit 前后一瞬为 true，界面根本来不及画。
    saving.value = false
  }
}

function onClose() {
  emit('close')
}

defineExpose({ open, close, submit: onSubmit })
</script>

<style scoped>
.tmpl-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 0 12px;
}
.tmpl-bar__hint {
  font-size: 12px;
  color: var(--text-3, #8a8a8a);
}

.form-error-summary {
  padding: 10px 12px;
  margin-bottom: 12px;
  border: 1px solid var(--danger-line, rgba(201, 77, 77, 0.24));
  border-left: 3px solid var(--danger, #c94d4d);
  border-radius: var(--r-sm, 10px);
  background: var(--danger-soft, rgba(201, 77, 77, 0.10));
}
.form-error-summary__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--danger-ink, #a63d3d);
}
.form-error-summary__list {
  margin: 6px 0 0;
  padding-left: 18px;
  font-size: 12px;
  color: var(--text-2, #334155);
}
.form-error-summary__list li {
  margin: 2px 0;
}
.form-error-summary__label {
  font-weight: 600;
}
.form-error-summary__msg {
  margin-left: 6px;
}

.student-option__meta {
  float: right;
  margin-left: 12px;
  font-size: 12px;
  color: var(--text-3);
}

/* 分组标题：横向分隔线 + 小标签，把长表单拆成几段 */
.form-group-title {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2, #555);
  letter-spacing: 0.5px;
  margin: 6px 0 0;
  padding: 14px 0 2px;
  white-space: nowrap;
}
.form-group-title::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line-2, #f0f0f0);
}
</style>
