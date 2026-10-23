/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="family-editor">
    <div class="family-editor__count">
      <span class="family-editor__count-label">家庭人数</span>
      <el-input-number
        :model-value="countValue"
        :min="0"
        :max="30"
        :controls="false"
        placeholder="含本人"
        style="width: 110px"
        @update:model-value="setCount"
      />
      <span class="family-editor__count-hint">含本人</span>
    </div>

    <div v-if="data.members.length" class="family-editor__rows">
      <div v-for="(m, i) in data.members" :key="i" class="family-row">
        <div class="family-row__head">
          <!-- 这个下拉连 placeholder 都没有，名字只能自己拼：一行一个，必须说清是第几位 -->
          <el-select
            v-model="m.role"
            size="small"
            style="width: 96px"
            :aria-label="`第 ${i + 1} 位家属的称呼`"
            @change="sync"
          >
            <el-option v-for="r in ROLES" :key="r" :label="r" :value="r" />
          </el-select>
          <span class="family-row__idx">成员 {{ i + 1 }}</span>
          <el-button link type="danger" size="small" @click="remove(i)">删除</el-button>
        </div>
        <div class="family-row__fields">
          <el-input v-model="m.name" size="small" placeholder="姓名（未收集填 无）" @input="sync" />
          <el-input v-model="m.phone" size="small" placeholder="联系电话（未收集填 无）" @input="sync" />
          <el-input v-model="m.health" size="small" placeholder="身体情况（未收集填 无）" @input="sync" />
          <el-input v-model="m.job" size="small" placeholder="工作（未收集填 无）" @input="sync" />
          <el-input
            v-model="m.note"
            size="small"
            class="family-row__note"
            placeholder="备注（病情/特殊情况，未收集填 无）"
            @input="sync"
          />
        </div>
      </div>
    </div>
    <p v-else class="family-editor__empty">暂无家庭成员，可点击下方按钮添加</p>

    <div class="family-editor__actions">
      <el-button size="small" @click="addMember">
        <el-icon><Plus /></el-icon> 添加成员
      </el-button>
      <span class="family-editor__hint">父母去世请选择「监护人」并填写联系电话；未收集到的信息直接填「无」</span>
    </div>
  </div>
</template>

<script setup>
/**
 * 家庭成员编辑器（EditorModal 的 family 字段类型专用）。
 *
 * 值结构：{ count: 家庭人数(含本人), members: [{ role, name, phone, health, job, note }] }
 * role 枚举：父亲/母亲/哥哥/姐姐/妹妹/弟弟/爷爷/奶奶/外公/外婆/监护人/其他
 * note：备注（家长病情/特殊情况，未收集填「无」）
 *
 * 组件内部持有一份深拷贝副本，编辑时逐次 emit 新对象给父级；
 * 不直接改父级对象，避免「编辑一半取消」污染原学生数据。
 */
import { computed, ref, watch } from 'vue'
import { Plus } from '@element-plus/icons-vue'

const ROLES = ['父亲', '母亲', '哥哥', '姐姐', '妹妹', '弟弟', '爷爷', '奶奶', '外公', '外婆', '监护人', '其他']

const props = defineProps({
  modelValue: { type: Object, default: () => null }
})
const emit = defineEmits(['update:modelValue'])

const blank = () => ({ role: '父亲', name: '', phone: '', health: '', job: '', note: '' })

function normalize(v) {
  return {
    count: v?.count ?? '',
    members: Array.isArray(v?.members)
      ? v.members.map(m => ({ ...blank(), ...(m || {}) }))
      : []
  }
}

const data = ref(normalize(props.modelValue))

/**
 * 空字符串在业务数据里表示“没填”，但 ElInputNumber 只接受 number / null。
 * 直接在组件里做一层适配，避免把 '' 塞进数字输入触发运行时 prop 警告。
 */
const countValue = computed(() => {
  const raw = data.value.count
  if (raw === '' || raw == null) return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
})

function setCount(value) {
  data.value.count = value == null ? '' : value
  sync()
}

/**
 * 自己 emit 出去的那个对象。
 *
 * 父组件用的是 `v-model="formData[field.key]"`，也就是把**我们刚发出去的对象
 * 原样写回** `props.modelValue`。不认出这件事的话，每敲一个字符的顺序是：
 * sync 克隆一遍成员树 → 父组件回写 → 这个 deep watcher 触发 → `normalize`
 * **再克隆一遍** → 整体替换 `data.value` → 整个成员列表重渲染。
 * 30 个成员时，一次按键要重建 60 个对象并重新 patch 150 个输入框。
 *
 * 用**引用相等**认出"这次变化就是我刚发出去的"直接返回。父组件若哪天改成
 * 克隆一份再回写（引用就对不上了），这里会退回原来的行为 —— 慢，但仍然正确。
 */
let lastEmitted = null

// 外部值变化（换人/重置表单）时整体重载；组件内部编辑只走 emit，不回写 props
watch(() => props.modelValue, (v) => {
  if (v === lastEmitted) return
  data.value = normalize(v)
}, { deep: true })

function sync() {
  // 每个成员都要**复制**出去：成员对象是 normalize 时私有建的，父组件的
  // formData 拿到的是独立的一份，"编辑一半取消"因此不会污染原学生数据。
  const next = {
    count: data.value.count,
    members: data.value.members.map(m => ({ ...m }))
  }
  lastEmitted = next
  emit('update:modelValue', next)
}

function addMember() {
  data.value.members.push(blank())
  sync()
}

function remove(i) {
  data.value.members.splice(i, 1)
  sync()
}
</script>

<style scoped>
.family-editor { display: flex; flex-direction: column; gap: 10px; width: 100%; }

.family-editor__count {
  display: flex;
  align-items: center;
  gap: 8px;
}

.family-editor__count-label { font-size: 13px; color: var(--text-2); }
.family-editor__count-hint { font-size: 12px; color: var(--text-mute); }

.family-editor__rows { display: flex; flex-direction: column; gap: 10px; }

.family-row {
  border: 1px solid var(--line, #e5e6eb);
  border-radius: var(--r-sm, 8px);
  padding: 8px 10px;
  background: var(--card-2, #fafafa);
}

.family-row__head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
}

.family-row__idx { font-size: 12px; color: var(--text-mute); flex: 1; }

.family-row__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 6px 8px;
}

.family-row__note { grid-column: 1 / -1; }

.family-editor__empty {
  margin: 0;
  font-size: 12px;
  color: var(--text-mute);
  border: 1px dashed var(--line, #e5e6eb);
  border-radius: var(--r-sm, 8px);
  padding: 12px;
  text-align: center;
}

.family-editor__actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.family-editor__hint { font-size: 12px; color: var(--text-mute); }
</style>
