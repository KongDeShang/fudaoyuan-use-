/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="batch-upd">
    <div class="batch-upd__head">
      <span class="batch-upd__count">
        <template v-if="count">已选 <b>{{ count }}</b> {{ unit }}</template>
        <template v-else><b>选择</b></template>
      </span>
      <span class="batch-upd__hint">{{ count ? '可以把选中的记录一起改成同一个值' : '勾选表格左侧的行，或先全选本页 / 筛选结果' }}</span>
      <div class="batch-upd__actions">
        <el-button size="small" @click="emit('select-page')">全选本页</el-button>
        <el-button size="small" @click="emit('select-all')">全选筛选结果</el-button>
        <el-button size="small" type="primary" :disabled="!count" @click="openDialog">
          <el-icon><EditPen /></el-icon> 批量修改
        </el-button>
        <el-button v-if="deletable" size="small" type="danger" plain :disabled="!count" @click="emit('delete')">
          <el-icon><Delete /></el-icon> 删除选中
        </el-button>
        <el-button v-if="count" size="small" @click="emit('clear')">清除选择</el-button>
      </div>
    </div>

    <!-- 表单字段与 EditorModal / BatchBar 同一份契约：`options` 可以是函数、
         `hidden` 按当前表单值判定。这样页面可以直接把编辑弹窗那份字段声明
         拿来（去掉不适用的项）给批量用，不必再抄一份只有一半选项的副本。 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false">
      <el-form :model="form" label-width="90px" label-position="right">
        <el-form-item v-for="f in visibleFields" :key="f.key" :label="f.label">
          <el-select v-if="f.type === 'select'" v-model="form[f.key]" :multiple="f.multiple" filterable :allow-create="f.allowCreate" clearable style="width: 100%">
            <el-option v-for="o in optionsOf(f)" :key="optionValue(o)" :label="optionLabel(o)" :value="optionValue(o)" />
          </el-select>
          <el-radio-group v-else-if="f.type === 'radio'" v-model="form[f.key]">
            <el-radio v-for="o in optionsOf(f)" :key="optionValue(o)" :value="optionValue(o)">{{ optionLabel(o) }}</el-radio>
          </el-radio-group>
          <el-date-picker v-else-if="f.type === 'date'" v-model="form[f.key]" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
          <el-input-number v-else-if="f.type === 'number'" v-model="form[f.key]" :min="f.min" :max="f.max" style="width: 160px" />
          <el-input v-else-if="f.type === 'textarea'" v-model="form[f.key]" type="textarea" :rows="f.rows || 3" :placeholder="f.placeholder" />
          <el-switch v-else-if="f.type === 'switch'" v-model="form[f.key]" />
          <el-input v-else v-model="form[f.key]" :placeholder="f.placeholder" clearable />
        </el-form-item>
      </el-form>

      <div class="batch-upd__preview">
        <!-- 空着的那几项**不会**被写进记录：批量改只改填过的字段，
             留空等于"这一项不动"。这句话必须写出来 —— 不写的话，
             用户会以为留空是把这一项清空。 -->
        只改动上面填过的项；留空的不动。将一起改 {{ count }} 条{{ label }}。
      </div>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submit">确定修改</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
/**
 * 批量改**已有记录**（批次 3）。
 *
 * 与 `BatchBar.vue` 是同一族但方向相反：那边"多选学生 → 每人新生成一条"，
 * 这边"多选表格里的行 → 把它们的某些字段一起改成同一个值"。选择的来源不同
 * （那边是学生下拉，这边是表格勾选），所以要各有一个外壳。
 *
 * 弹窗里那份表单为什么没有再抽一个共用子组件：`tests/batchEntryViews.test.js`
 * 最后一条**逐字钉住 BatchBar 的实现**（`typeof raw === 'function' ? …`、
 * `f.hidden(form.value)`），把它的模板搬走会让那条守门失效。在"少一处重复"
 * 和"不动六个页面的守门"之间选了后者；真要合，得连同那条断言一起改，
 * 属于另一件事。契约是同一份，所以两者的**行为**不会分叉。
 */
import { ref, computed, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

const props = defineProps({
  /** 勾选了几条 */
  count: { type: Number, default: 0 },
  /** 字段声明（与 EditorModal / BatchBar 同构） */
  fields: { type: Array, default: () => [] },
  /** 这类记录叫什么（「考勤记录」），只用在文案里 */
  label: { type: String, default: '记录' },
  /** 量词（「条」／「节」） */
  unit: { type: String, default: '条' },
  deletable: { type: Boolean, default: false }
})
const emit = defineEmits(['submit', 'clear', 'select-page', 'select-all', 'delete'])

const dialogVisible = ref(false)
const form = ref({})

const dialogTitle = computed(() => `批量修改 ${props.count} ${props.unit}${props.label}`)

/** 下拉/单选的候选项：静态数组，或按当前表单值求值的函数（与 EditorModal 一致） */
function optionsOf(f) {
  const raw = f.options
  return typeof raw === 'function' ? (raw(form.value) || []) : (raw || [])
}
function optionValue(o) {
  return o && typeof o === 'object' && 'value' in o ? o.value : o
}
function optionLabel(o) {
  return o && typeof o === 'object' && 'label' in o ? o.label : o
}

/** `hidden` 与 EditorModal 一个意思：按当前表单值判定 */
const visibleFields = computed(() =>
  props.fields.filter(f => !(typeof f.hidden === 'function' ? f.hidden(form.value) : f.hidden))
)

// 每次打开都清空：上一次填的值留着，下一次点开就会把它当成"这次要改的"
watch(dialogVisible, (v) => {
  if (!v) return
  const next = {}
  for (const f of props.fields) {
    if (f.hidden) continue
    next[f.key] = f.type === 'switch' ? false : ''
  }
  form.value = next
})

function openDialog() {
  if (!props.count) return
  dialogVisible.value = true
}

/**
 * 「这一项用户没碰」。
 *
 * ⚠️ **`false` 也算没碰**（审计 U3）。打开对话框时 switch 字段被初始化成 `false`
 * （见上面的 watch），而 `false` 原先不在这里的判定里 ⇒ 只要某页的 `batchFields`
 * 含 `type:'switch'`，用户**一个字都没动**，提交时那个字段也会进 patch，
 * 把整批记录的该字段**改成 false** —— 与界面上"留空的不动"直接矛盾。
 *
 * 代价说清楚：`el-switch` 只有开/关两态，于是"用户显式关掉"与"没碰过"在数据上
 * 分不开（都是 false）。在没有三态控件之前，这里选择**宁可不动**：
 * 误把别人打开着的字段批量关掉，比"想批量关却要一个一个改"严重得多。
 * 将来真需要"批量关掉"，得先给这一项一个三态控件（未设置/开/关）。
 *
 * 当前 6 个使用点都没有 switch 字段，所以这是一条**潜伏**问题的预防性修复
 * （触发条件写在上面，别把它删了）。
 */
const isEmptyValue = (v) => v === '' || v == null || v === false || (Array.isArray(v) && !v.length)

async function submit() {
  // 必填项与"至少填一项"两道闸都在这里：漏了会让整批记录落到空值上。
  // switch 字段天然不参与"必填"判断（它的两态都不等于"填了"）—— 否则一个
  // `required: true` 的开关会让这个对话框**永远提交不了**。
  const missing = props.fields.filter(f => f.required && f.type !== 'switch' && isEmptyValue(form.value[f.key]))
  if (missing.length) {
    ElMessage.warning(`请先填写：${missing.map(f => f.label).join('、')}`)
    return
  }
  const patch = {}
  for (const f of props.fields) {
    // 留空 = 这一项不动。空字符串写进去会把别人的备注/原因清掉
    if (isEmptyValue(form.value[f.key])) continue
    patch[f.key] = form.value[f.key]
  }
  if (!Object.keys(patch).length) {
    ElMessage.warning('请至少填写一项后再批量修改')
    return
  }
  try {
    await ElMessageBox.confirm(
      `将把 ${props.count} ${props.unit}${props.label}一起修改；只改动本次填过的字段。确认继续？`,
      '确认批量修改',
      { confirmButtonText: '确认修改', cancelButtonText: '再想想', type: 'warning' }
    )
  } catch (_) {
    return
  }
  dialogVisible.value = false
  emit('submit', { patch })
}
</script>

<style scoped>
.batch-upd {
  margin-bottom: 12px;
}
.batch-upd__head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 8px);
  background: var(--card-2, #fafafa);
}
.batch-upd__count { font-size: 13px; color: var(--text-1); }
.batch-upd__count b { color: var(--accent-ink); }
.batch-upd__hint { font-size: 12px; color: var(--text-mute); }
.batch-upd__actions { margin-left: auto; display: flex; gap: 8px; }
.batch-upd__preview {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3, #8a8a8a);
}
</style>
