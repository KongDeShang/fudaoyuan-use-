<!-- ImportPreviewPane：导入预演步骤（B-3 拆出）。纯展示 + 冲突处理事件回抛。 -->
<script setup>
import { computed } from 'vue'

const props = defineProps({
  preview: { type: Object, default: () => ({}) },
  conflicts: { type: Array, default: () => [] },
  conflictChoices: { type: Object, default: () => ({}) },
  impactedClasses: { type: Array, default: () => [] },
  previewColumns: { type: Array, default: () => [] },
  previewRows: { type: Array, default: () => [] },
  stagedNewFieldCount: { type: Number, default: 0 },
  coursePlanPreview: { type: Object, default: null },
  canImport: { type: Boolean, default: false },
  emptyHintText: { type: String, default: '' },
  coverageText: { type: String, default: '' },
  totalRows: { type: Number, default: 0 },
  sensitiveUsed: { type: Array, default: () => [] }
})
const emit = defineEmits(['set-all-conflicts', 'conflict-choice'])
function onSetAll(mode) { emit('set-all-conflicts', mode) }
function onChoice(key, value) { emit('conflict-choice', key, value) }
const choiceValue = computed(() => props.conflictChoices)
</script>
<template>
      <div class="imp-step">
        <div class="imp-sum">
          <div class="imp-sum__item">
            <span class="imp-sum__n">{{ preview.added }}</span>
            <span class="imp-sum__l">新增</span>
          </div>
          <div class="imp-sum__item is-update">
            <span class="imp-sum__n">{{ preview.updated }}</span>
            <span class="imp-sum__l">更新</span>
          </div>
          <div class="imp-sum__item" :class="{ 'is-skip': preview.skipped }">
            <span class="imp-sum__n">{{ preview.skipped }}</span>
            <span class="imp-sum__l">跳过</span>
          </div>
          <div v-if="preview.conflicts" class="imp-sum__item is-conflict">
            <span class="imp-sum__n">{{ preview.conflicts }}</span>
            <span class="imp-sum__l">冲突</span>
          </div>
        </div>
        <div class="imp-impact">
          <span v-if="impactedClasses.length">涉及 {{ impactedClasses.length }} 个班</span>
          <span>写入 {{ previewColumns.length }} 个字段</span>
          <span v-if="stagedNewFieldCount">本次新增 {{ stagedNewFieldCount }} 个自定义字段</span>
          <span v-if="coursePlanPreview && coursePlanPreview.newCourses.length">将新建 {{ coursePlanPreview.newCourses.length }} 门课程</span>
          <span v-if="preview.skipped">跳过 {{ preview.skipped }} 行</span>
        </div>

        <!-- 名单类回收表里"发下去 300 行、收回 40 条"是常态：那 260 行不是错误，
             单独说一句，免得用户以为文件坏了（见 utils/importRows.js 的 sheet.isBlank） -->
        <p v-if="preview.blank" class="imp-hint">
          另 {{ preview.blank }} 行什么都没填（空行）—— 不算错，也不会导入。
        </p>

        <div v-if="preview.warnings && preview.warnings.length" class="imp-warnings">
          <div class="imp-warnings__title">有 {{ preview.warnings.length }} 条提示（不妨碍导入）</div>
          <ul>
            <li v-for="w in preview.warnings.slice(0, 20)" :key="`${w.line}-${w.message}`">
              第 {{ w.line }} 行：{{ w.message }}
            </li>
          </ul>
          <div v-if="preview.warnings.length > 20" class="imp-hint">
            只列出前 20 条；其余提示不会改变导入结果。
          </div>
        </div>

        <div v-if="conflicts.length" class="imp-conflicts">
          <div class="imp-conflicts__head">
            <div>
              <div class="imp-conflicts__title">有 {{ conflicts.length }} 行需要你决定</div>
              <div class="imp-conflicts__hint">默认跳过；只有选「按文件更新」才会覆盖现有学生。</div>
            </div>
            <div class="imp-conflicts__bulk">
              <el-button link size="small" @click="onSetAll('skip')">全部跳过</el-button>
              <el-button link size="small" type="warning" @click="onSetAll('overwrite')">全部按文件更新</el-button>
            </div>
          </div>
          <div class="imp-conflicts__list">
            <div v-for="c in conflicts.slice(0, 50)" :key="c.key" class="imp-conflict">
              <div class="imp-conflict__main">
                <span class="imp-conflict__line">第 {{ c.line }} 行</span>
                <span class="imp-conflict__reason">{{ c.reason }}</span>
              </div>
              <select
                v-if="c.resolvable !== false"
                class="imp-conflict__select"
                :value="choiceValue[c.key] || 'skip'"
                :aria-label="`第 ${c.line} 行冲突处理方式`"
                @change="onChoice(c.key, $event.target.value)"
              >
                <option value="skip">跳过这一行</option>
                <option value="overwrite">按文件更新</option>
              </select>
              <span v-else class="imp-conflict__fixed">需在文件中补学号</span>
            </div>
          </div>
          <p v-if="conflicts.length > 50" class="imp-hint">
            只列出前 50 行；其余可先用上面的「全部跳过 / 全部按文件更新」统一处理。
          </p>
        </div>

        <p v-if="!canImport" class="imp-warn">{{ emptyHintText }}</p>
        <p v-else class="imp-lead">{{ coverageText }}</p>

        <!-- v2.5.7：前 5 行预览 —— 对列之后，先让人看一眼“值到底落到哪个字段”。
             只对长表这条路有意义（网格/JSON 没有列可对）。 -->
        <div v-if="previewColumns.length && previewRows.length" class="imp-peek">
          <div class="imp-peek__title">前 {{ previewRows.length }} 行预览（按当前对列结果）</div>
          <div class="imp-peek__scroll">
            <table class="imp-peek__table">
              <thead>
                <tr>
                  <th v-for="c in previewColumns" :key="`${c.idx}-${c.field}`">{{ c.label }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, ri) in previewRows" :key="ri">
                  <td v-for="c in previewColumns" :key="`${c.idx}-${c.field}`">{{ row[c.field] ?? '' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="imp-hint">只展示前 5 行；实际参与导入 {{ totalRows }} 行。敏感列会在下面单独提示。</p>
        </div>

        <el-collapse v-if="preview.skippedRows && preview.skippedRows.length" class="imp-skip">
          <el-collapse-item :title="`查看跳过的 ${preview.skippedRows.length} 行（照着行号回文件里改）`" name="skip">
            <ul class="imp-skip__list">
              <li v-for="(s, i) in preview.skippedRows.slice(0, 50)" :key="i">
                <span class="imp-skip__line">第 {{ s.line }} 行</span>
                <span class="imp-skip__why">{{ s.reason }}</span>
              </li>
            </ul>
            <p v-if="preview.skippedRows.length > 50" class="imp-skip__more">
              只列出前 50 行，其余 {{ preview.skippedRows.length - 50 }} 行同理。
            </p>
          </el-collapse-item>
        </el-collapse>

        <p v-if="sensitiveUsed.length" class="imp-warn">
          这份文件里有{{ sensitiveUsed.join('、') }}等敏感信息，导入后存在本机、不会上传。
          转发文件时请留意。
        </p>
      </div>
</template>

<style scoped>
.imp-lead {
  margin: 0;
  font-size: var(--fs-sm);
  line-height: var(--lh-body);
  color: var(--text-2);
}

.imp-hint {
  margin: 0;
  font-size: var(--fs-xs);
  color: var(--text-mute);
  line-height: var(--lh-body);
  overflow-wrap: anywhere;
}

.imp-warn {
  margin: 0;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-sm);
  background: var(--warn-soft);
  color: var(--warn-ink);
  font-size: var(--fs-xs);
  line-height: var(--lh-body);
}

.imp-warnings {
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--warn-line);
  border-radius: var(--r-sm);
  background: var(--warn-soft);
  color: var(--warn-ink);
  font-size: var(--fs-xs);
}

.imp-warnings__title { font-weight: 600; margin-bottom: 4px; }
.imp-warnings ul { margin: 0; padding-left: 18px; line-height: var(--lh-body); }

.imp-file-row { display: flex; align-items: center; gap: var(--sp-2); }
.imp-file { display: none; }

/* 范围：先选班级与学期（课表这类文件里没有这两列的，全靠这一步） */
.imp-scope {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--bg-sunken);
}

.imp-warnings ul { margin: 0; padding-left: 18px; line-height: var(--lh-body); }

.imp-file-row { display: flex; align-items: center; gap: var(--sp-2); }
.imp-file { display: none; }

/* 范围：先选班级与学期（课表这类文件里没有这两列的，全靠这一步） */
.imp-scope {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--bg-sunken);
}

.imp-impact {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: calc(var(--sp-2) * -1);
  font-size: var(--fs-2xs);
  color: var(--text-3);
}

.imp-sum {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(88px, 1fr));
  gap: var(--sp-2);
}

.imp-sum__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: var(--sp-3) 0;
  border-radius: var(--r-md);
  background: var(--ok-soft);
}

.imp-sum__n { font-size: var(--fs-h1); font-weight: var(--weight-bd); color: var(--text-1); }
.imp-sum__l { font-size: var(--fs-2xs); color: var(--text-3); }

/* 冲突：逐条决定，默认跳过 */
.imp-conflicts {
  padding: var(--sp-3);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-sunken);
}

.imp-sum__l { font-size: var(--fs-2xs); color: var(--text-3); }

/* 冲突：逐条决定，默认跳过 */
.imp-conflicts {
  padding: var(--sp-3);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-sunken);
}

.imp-conflicts {
  padding: var(--sp-3);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-sunken);
}

.imp-conflicts__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-3);
  margin-bottom: var(--sp-2);
}

.imp-conflicts__title { font-size: var(--fs-sm); font-weight: var(--weight-sb); color: var(--text-1); }
.imp-conflicts__hint { margin-top: 2px; font-size: var(--fs-2xs); color: var(--text-mute); }
.imp-conflicts__bulk { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
.imp-conflicts__list { max-height: 220px; overflow-y: auto; }
.imp-conflict {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-2) 0;
  border-top: 1px dashed var(--line-2);
}

.imp-conflicts__hint { margin-top: 2px; font-size: var(--fs-2xs); color: var(--text-mute); }
.imp-conflicts__bulk { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
.imp-conflicts__list { max-height: 220px; overflow-y: auto; }
.imp-conflict {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-2) 0;
  border-top: 1px dashed var(--line-2);
}

.imp-conflicts__bulk { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
.imp-conflicts__list { max-height: 220px; overflow-y: auto; }
.imp-conflict {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-2) 0;
  border-top: 1px dashed var(--line-2);
}

.imp-conflicts__list { max-height: 220px; overflow-y: auto; }
.imp-conflict {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-2) 0;
  border-top: 1px dashed var(--line-2);
}

.imp-conflicts {
  padding: var(--sp-3);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-sunken);
}

.imp-conflict__main { display: flex; align-items: baseline; gap: var(--sp-2); min-width: 0; }
.imp-conflict__line { flex: 0 0 auto; font-size: var(--fs-2xs); color: var(--danger-ink); }
.imp-conflict__reason { min-width: 0; font-size: var(--fs-xs); line-height: var(--lh-body); color: var(--text-2); }
.imp-conflict__select {
  flex: 0 0 auto;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-2xs);
}

.imp-conflict__line { flex: 0 0 auto; font-size: var(--fs-2xs); color: var(--danger-ink); }
.imp-conflict__reason { min-width: 0; font-size: var(--fs-xs); line-height: var(--lh-body); color: var(--text-2); }
.imp-conflict__select {
  flex: 0 0 auto;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-2xs);
}

.imp-conflict__reason { min-width: 0; font-size: var(--fs-xs); line-height: var(--lh-body); color: var(--text-2); }
.imp-conflict__select {
  flex: 0 0 auto;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-2xs);
}

.imp-conflict__select {
  flex: 0 0 auto;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-2xs);
}

.imp-conflict__fixed { flex: 0 0 auto; font-size: var(--fs-2xs); color: var(--text-mute); }

/* 前 5 行预览：横向可滚，列宽不挤压；窄弹窗里也不撑破对话框 */
.imp-peek { display: flex; flex-direction: column; gap: var(--sp-1); }
.imp-peek__title { font-size: var(--fs-xs); color: var(--text-3); }
.imp-peek__scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--r-sm); }
.imp-peek__table { width: 100%; border-collapse: collapse; font-size: var(--fs-2xs); }
.imp-peek__table th,
.imp-peek__table td {
  padding: 6px 8px; text-align: left; white-space: nowrap;
  border-bottom: 1px solid var(--line-2);
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.imp-peek { display: flex; flex-direction: column; gap: var(--sp-1); }
.imp-peek__title { font-size: var(--fs-xs); color: var(--text-3); }
.imp-peek__scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--r-sm); }
.imp-peek__table { width: 100%; border-collapse: collapse; font-size: var(--fs-2xs); }
.imp-peek__table th,
.imp-peek__table td {
  padding: 6px 8px; text-align: left; white-space: nowrap;
  border-bottom: 1px solid var(--line-2);
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.imp-peek__title { font-size: var(--fs-xs); color: var(--text-3); }
.imp-peek__scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--r-sm); }
.imp-peek__table { width: 100%; border-collapse: collapse; font-size: var(--fs-2xs); }
.imp-peek__table th,
.imp-peek__table td {
  padding: 6px 8px; text-align: left; white-space: nowrap;
  border-bottom: 1px solid var(--line-2);
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.imp-peek__scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--r-sm); }
.imp-peek__table { width: 100%; border-collapse: collapse; font-size: var(--fs-2xs); }
.imp-peek__table th,
.imp-peek__table td {
  padding: 6px 8px; text-align: left; white-space: nowrap;
  border-bottom: 1px solid var(--line-2);
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.imp-peek__table { width: 100%; border-collapse: collapse; font-size: var(--fs-2xs); }
.imp-peek__table th,
.imp-peek__table td {
  padding: 6px 8px; text-align: left; white-space: nowrap;
  border-bottom: 1px solid var(--line-2);
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.imp-peek__table th,
.imp-peek__table td {
  padding: 6px 8px; text-align: left; white-space: nowrap;
  border-bottom: 1px solid var(--line-2);
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.imp-peek__table td {
  padding: 6px 8px; text-align: left; white-space: nowrap;
  border-bottom: 1px solid var(--line-2);
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.imp-skip { border-top: none; }
.imp-skip :deep(.el-collapse-item__header) { font-size: var(--fs-xs); color: var(--text-2); }
.imp-skip__list {
  margin: 0;
  padding-left: 0;
  list-style: none;
  max-height: 220px;
  overflow-y: auto;
}

.imp-skip__list {
  margin: 0;
  padding-left: 0;
  list-style: none;
  max-height: 220px;
  overflow-y: auto;
}

.imp-skip__line { color: var(--danger-ink); flex: 0 0 auto; }
.imp-skip__why { color: var(--text-2); }
.imp-skip__more { margin: var(--sp-1) 0 0; font-size: var(--fs-2xs); color: var(--text-mute); }

.imp-done {
  margin: 0;
  font-size: var(--fs-body);
  font-weight: var(--weight-sb);
  color: var(--success-ink);
}

.imp-skip__why { color: var(--text-2); }
.imp-skip__more { margin: var(--sp-1) 0 0; font-size: var(--fs-2xs); color: var(--text-mute); }

.imp-done {
  margin: 0;
  font-size: var(--fs-body);
  font-weight: var(--weight-sb);
  color: var(--success-ink);
}

.imp-skip__more { margin: var(--sp-1) 0 0; font-size: var(--fs-2xs); color: var(--text-mute); }

.imp-done {
  margin: 0;
  font-size: var(--fs-body);
  font-weight: var(--weight-sb);
  color: var(--success-ink);
}
</style>
