/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    :model-value="modelValue"
    title="🎓 毕业归档"
    width="560px"
    append-to-body
    @update:model-value="(v) => $emit('update:modelValue', v)"
    @close="reset"
  >
    <el-form label-width="76px" size="default" class="grad-form" @submit.prevent>
      <el-form-item label="毕业届别">
        <el-input v-model="batch" placeholder="如：2026届">
          <template #prepend>🏷️</template>
        </el-input>
      </el-form-item>
      <el-form-item label="选择班级">
        <el-collapse style="width: 100%" class="grad-collapse">
          <el-collapse-item
            :title="classes.length ? `已选 ${classes.length} 个班（点击调整）` : `点击展开勾选毕业班级（共 ${gradClassOptions.length} 个班）`"
            name="classes"
          >
            <!-- 班委端单班工作区：候选只有绑定班（classScopeOptions），默认已勾选 -->
            <el-checkbox-group v-model="classes" class="grad-classes">
              <el-checkbox v-for="c in gradClassOptions" :key="c" :label="c" :value="c" />
            </el-checkbox-group>
          </el-collapse-item>
        </el-collapse>
      </el-form-item>
    </el-form>

    <p class="grad-tip">
      毕业后所选班级学生档案移入「往届毕业生」，在校生各模块不再显示；
      数据仍按学生姓名与成绩、荣誉、宿舍等关联保留。
    </p>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="danger" @click="confirmGraduate">
        <el-icon><FolderOpened /></el-icon> 确认毕业并归档
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * 毕业归档 —— 「往届毕业生」页的归档入口。
 *
 * 原先这张表单长在设置页（系统管理页签）里，而**看归档结果**的地方在往届毕业生页：
 * 那边数据为空时反过来弹一个「去设置」把人推去设置页，归档完再自己走回来。
 * 2026-10-06 用户要求整合，整卡搬到这里，设置页不再保留入口。
 *
 * 底层写入口没变：`store.graduateStudents(classNames, batchLabel)`（唯一写入口，
 * 它负责改 status / graduateBatch / graduatedAt 并同时标脏 students 与 alumni）。
 */
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { classScopeOptions, cadreWorkspaceClassName, useWorkspaceCapabilities } from '../../utils/workspaceContext'

const props = defineProps({ modelValue: Boolean })
const emit = defineEmits(['update:modelValue'])

const store = useAppStore()
// 班委端单班工作区：候选只有绑定班，打开时默认勾选当前班
const { singleClass } = useWorkspaceCapabilities()
const gradClassOptions = computed(() => classScopeOptions(store))

const batch = ref('')
const classes = ref([])

/** 关掉时把表单清空。这是张弹窗、不是常驻的卡：留着上次的勾选，
 *  下次打开时折叠面板是收起的（勾选看不见），点「确认毕业并归档」会把
 *  上一轮挑的班一起归掉 —— 界面看起来什么都没选。 */
function reset() {
  const bound = singleClass ? cadreWorkspaceClassName(store.settings) : ''
  classes.value = bound ? [bound] : []
  batch.value = ''
}

// 打开时也走一遍 reset：班委端打开即勾选当前班，辅导员端保持空白待选。
watch(() => props.modelValue, v => { if (v) reset() })

function confirmGraduate() {
  if (!classes.value.length) {
    ElMessage.warning('请先选择要毕业的班级')
    return
  }
  const n = classes.value.reduce((sum, c) => sum + store.students.filter(s => s.class === c).length, 0)
  ElMessageBox.confirm(
    `将 ${n} 名学生按「${batch.value || '往届'}」归档并移入往届毕业生，此后在校生模块不再显示。确认毕业？`,
    '毕业归档',
    { type: 'warning', confirmButtonText: '确认毕业' }
  ).then(() => {
    const moved = store.graduateStudents(classes.value, batch.value)
    ElMessage.success(`已归档 ${moved} 名学生到往届毕业生`)
    // 归档完就收起来：这张弹窗外面的页面正是刚被改动的名单，
    // 停在原地会挡住结果；关掉时 @close 顺带清空表单。
    emit('update:modelValue', false)
  }).catch(() => {})
}
</script>

<style scoped>
.grad-collapse :deep(.el-collapse-item__header) {
  height: auto; line-height: 1.5; padding: 10px 12px;
  border-radius: 8px; background: var(--card-2, #fafafa);
  border: none; font-size: 13px; color: var(--text-1);
}
.grad-collapse :deep(.el-collapse-item__wrap) { border: none; }
.grad-classes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 10px 4px 4px; }
.grad-classes :deep(.el-checkbox) { margin-right: 0; }
.grad-tip { font-size: 12.5px; color: var(--text-3); margin: 0; line-height: 1.6; }
</style>
