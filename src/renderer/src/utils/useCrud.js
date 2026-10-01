import { ref, reactive } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { uid, today } from './dates'

/**
 * 列表页的「增 / 改 / 删」样板。
 *
 * 背景：24 个视图各写了一份几乎相同的 openAdd / openEdit / onSubmit /
 * confirmDelete，字段名和提示语不同，结构一模一样。这里把它抽成组合式函数，
 * 模板完全不动，所以界面不会发生任何变化（可用截图逐像素验证）。
 *
 * 三个变体都照顾到了：
 *   1. 标准型 —— 保存时写 updatedAt，提示语按业务命名（记过处分）
 *   2. 紧凑型 —— 不写 updatedAt，提示语是通用的「已更新 / 已添加」
 *   3. 特殊型 —— 学生档案要兼容下划线字段名、创建时过一遍 normalize
 * 第 2 点尤其重要：不能一律补 updatedAt，那会悄悄改掉 11 个页面存下来的数据。
 *
 * @param {object} store       Pinia store
 * @param {object} options
 * @param {string} options.collection  集合名，同时用作 markDirty 的键，如 'discipline'
 * @param {string} options.idPrefix    新建记录的 id 前缀，如 'disc'
 * @param {object|Function} options.defaults  表单默认值；传函数则每次「新增」重新求值
 * @param {object} [options.messages]  { added, updated, deleted, confirm }
 * @param {boolean} [options.touch]    保存时是否写 updatedAt，默认 false
 * @param {Function} [options.pick]    (record) => 表单值；默认按 defaults 的键逐个取
 * @param {Function} [options.mapCreate] (draft) => 记录；默认补 id 与 createdAt
 * @param {Function} [options.confirmText] (record) => 删除确认文案
 * @param {object} [options.confirmOptions] 追加给 ElMessageBox.confirm 的选项
 * @param {Function} [options.onAfterUpdate] (record, prev) => 更新落库后回调（用于改名级联等）
 * @param {Function} [options.onAfterDelete] (record) => 删除落库后回调（用于关联记录级联等）
 */
export function useCrud(store, {
  collection,
  idPrefix,
  defaults,
  messages = {},
  touch = false,
  pick,
  mapCreate,
  confirmText,
  confirmOptions = {},
  onAfterUpdate,
  onAfterDelete
}) {
  const editorRef = ref(null)
  const editingId = ref(null)

  const makeDefaults = () => (typeof defaults === 'function' ? defaults() : { ...defaults })
  const list = () => store[collection] || []

  const formData = reactive(makeDefaults())

  // 默认「取表单值」= 按 defaults 的键走一遍。
  // 标准型与紧凑型的 openEdit 列的就是同一批键，因此行为与原代码一致；
  // 学生档案那种要兜下划线旧字段名的，传自己的 pick。
  const defaultPick = (record) => {
    const out = {}
    for (const key of Object.keys(makeDefaults())) out[key] = record[key]
    return out
  }

  function openAdd() {
    editingId.value = null
    Object.assign(formData, makeDefaults())
    editorRef.value?.open()
  }

  function openEdit(record) {
    editingId.value = record.id
    Object.assign(formData, (pick || defaultPick)(record))
    editorRef.value?.open()
  }

  function onSubmit(data) {
    if (editingId.value) {
      const idx = list().findIndex(r => r.id === editingId.value)
      if (idx >= 0) {
        const record = store[collection][idx]
        const prev = { ...record }
        const patch = touch ? { ...data, updatedAt: new Date().toISOString() } : data
        Object.assign(record, patch)
        onAfterUpdate?.(record, prev)
      }
      ElMessage.success(messages.updated || '已更新')
    } else {
      const draft = { ...data, id: uid(idPrefix) }
      store[collection].push(mapCreate ? mapCreate(draft) : { ...draft, createdAt: today() })
      ElMessage.success(messages.added || '已添加')
    }
    store.markDirty(collection)
  }

  async function confirmDelete(record) {
    try {
      const text = confirmText
        ? confirmText(record)
        : (messages.confirm || '确定删除吗？')
      await ElMessageBox.confirm(text, '确认删除', { type: 'warning', ...confirmOptions })
      const idx = list().findIndex(r => r.id === record.id)
      if (idx >= 0) {
        store[collection].splice(idx, 1)
        store.markDirty(collection)
        onAfterDelete?.(record)
        ElMessage.success(messages.deleted || '已删除')
      }
    } catch (_) {
      // 用户取消
    }
  }

  return { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete }
}
