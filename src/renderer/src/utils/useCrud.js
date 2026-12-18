/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { ref, reactive } from 'vue'
import { ElMessage } from 'element-plus'
import { uid, today } from './dates'
import { describeTarget } from './operationLog'
import { confirmDanger } from './confirmDanger'
import { getMutationService } from '../stores/mutation'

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
 * @param {Record<string, any>} store  Pinia store（按集合名取数组，并调 markDirty）
 * @param {object} options
 * @param {string} options.collection  集合名，同时用作 markDirty 的键，如 'discipline'
 * @param {string} options.idPrefix    新建记录的 id 前缀，如 'disc'
 * @param {object|Function} options.defaults  表单默认值；传函数则每次「新增」重新求值
 * @param {{added?:string, updated?:string, deleted?:string, confirm?:string}} [options.messages]
 *   提示语覆盖（记过处分这类业务话术由页面给；不给就用通用的「已更新 / 已添加」）。
 *   写成 `{object}` 会让 `messages.updated` 取不到（`{object}` 等于"任何属性都没有"）。
 * @param {boolean} [options.touch]    保存时是否写 updatedAt，默认 false
 * @param {Function} [options.pick]    (record) => 表单值；默认按 defaults 的键逐个取
 * @param {Function} [options.mapCreate] (draft) => 记录；默认补 id 与 createdAt
 * @param {Function} [options.mapUpdate] (data, record) => 补丁；默认原样写回。
 *   `mapCreate` 只管"新增"，编辑这条路一直是 `Object.assign(record, data)` ——
 *   于是**同一份数据在两条路上形状不同**：新记录过了规范化、老记录没有。
 *   需要"增改同一条路"的页面（工作任务页的日程就踩过：老记录编辑完同时带着
 *   `date` 与 `startDate`）传这个。不传时行为与以前逐字节相同。
 * @param {string}  [options.subject]  这条记录叫什么（「宿舍」「请假动向」…）。用在
 *   删除确认的标题与默认文案里 —— 缺省是「记录」，那句话读起来等于没说。
 * @param {Function} [options.describe] (record) => 这条记录的名字（「3号楼 202」）。
 *   默认按日志那套 describeTarget 推，推不出来就不带名字。
 * @param {Function} [options.confirmText] (record) => 删除确认文案（整句覆盖）
 * @param {object} [options.confirmOptions] 追加给 ElMessageBox.confirm 的选项
 * @param {Function} [options.onAfterCreate] (record) => 新增落库后回调（可返回 Promise）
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
  mapUpdate,
  subject = '记录',
  describe,
  confirmText,
  confirmOptions = {},
  onAfterCreate,
  onAfterUpdate,
  onAfterDelete
}) {
  const editorRef = /** @type {any} */ (ref(null))
  const editingId = ref(null)

  const makeDefaults = () => (typeof defaults === 'function' ? defaults() : { ...defaults })
  const list = () => /** @type {any[]} */ (store[collection] || [])
  const mutation = getMutationService(store)

  const formData = reactive(makeDefaults())

  // 默认「取表单值」= 按 defaults 的键走一遍。
  // 标准型与紧凑型的 openEdit 列的就是同一批键，因此行为与原代码一致；
  // 学生档案那种要兜下划线旧字段名的，传自己的 pick。
  /** @param {any} record */
  const defaultPick = (record) => {
    /** @type {Record<string, any>} */
    const out = {}
    for (const key of Object.keys(makeDefaults())) out[key] = record[key]
    return out
  }

  function openAdd() {
    editingId.value = null
    Object.assign(formData, makeDefaults())
    editorRef.value?.open()
  }

  /**
   * 「从学生档案抽屉里预填新增」：按 defaults 重置表单，再覆盖学生姓名，然后开弹窗。
   *
   * 记过处分 / 学业预警 / 家长联系 / 谈心谈话 四个页面都从这个入口加记录。
   * 但 useCrud 以前**没有返回过它** —— Discipline.vue:128 与 Warnhelp.vue:158
   * 照样从解构里取了 `openAddFor`，拿到的是 undefined，学生抽屉里那个「新增」
   * 按钮一点就 TypeError。（Pcontact.vue / Talks.vue 因为各写了一份本地实现才没出事。）
   */
  /** @param {any} studentName */
  function openAddFor(studentName) {
    editingId.value = null
    Object.assign(formData, makeDefaults(), { studentName })
    editorRef.value?.open()
  }

  /** @param {any} record */
  function openEdit(record) {
    editingId.value = record.id
    Object.assign(formData, (pick || defaultPick)(record))
    editorRef.value?.open()
  }

  /**
   * 复位「正在编辑哪一条」。
   *
   * 两个打开入口本来就会覆盖它，所以这个函数是为**关掉弹窗**那一刻准备的：
   * 取消（或右上角 ×）之后 `editingId` 还停在上一条上，下次弹窗标题、提交往哪
   * 条上写，就取决于那一刻有没有人记得清它。页面把它挂在 EditorModal 的
   * `@close` 上 —— 保存、取消、× 三条路都会触发。
   */
  function resetEdit() {
    editingId.value = null
  }

  /**
   * 顶层字符串值去空白。
   *
   * 「标题：三个空格」以前能原样存进去 —— 列表里看着是空的，记录却非空，
   * 于是筛选、搜索、去重都把它当成另一条有效数据。
   *
   * 只处理顶层字符串，不递归：family.members、customFields 这些嵌套结构
   * 各有语义，一刀切会动到不该动的地方。学生档案走 mapCreate →
   * normalizeStudent，那边本来就 trim，这里再过一遍是幂等的。
   */
  /** @param {any} data */
  function trimStrings(data) {
    /** @type {Record<string, any>} */
    const out = {}
    for (const [key, value] of Object.entries(data)) {
      out[key] = typeof value === 'string' ? value.trim() : value
    }
    return out
  }

  /** @param {any} raw */
  function onSubmit(raw) {
    if (!Array.isArray(store[collection])) {
      // 集合名写错时，以前新增分支会直接 `.push` 一个 undefined 上崩掉，
      // 而编辑分支因为 list() 有 `|| []` 兜底会静默"成功"。两边都不该这样。
      ElMessage.error(`数据集合 ${collection} 不存在，保存失败`)
      return
    }
    const data = trimStrings(raw)
    if (editingId.value) {
      const idx = list().findIndex(r => r.id === editingId.value)
      if (idx < 0) {
        // 记录在别处被删掉了。以前这里照样弹「已更新」并标脏，用户以为存上了。
        ElMessage.error('这条记录已不存在，可能已在别处被删除')
        return
      }
      const record = store[collection][idx]
      const prev = { ...record }
      // mapUpdate 在 touch 之前：updatedAt 属于"这次编辑"，不该被页面的
      // 规范化函数按它自己的字段表砍掉（砍掉的话编辑就再也不写 updatedAt 了）。
      const shaped = mapUpdate ? mapUpdate({ ...data }, record) : data
      const patch = touch ? { ...shaped, updatedAt: new Date().toISOString() } : shaped
      const result = mutation.updateRecord({
        collection,
        id: record.id,
        patch,
        expectedRevision: record.revision,
        reason: 'useCrud:edit'
      })
      if (!result.ok) {
        ElMessage.error(result.conflict?.message || '更新失败')
        return
      }
      onAfterUpdate?.(result.record, prev)
      ElMessage.success(messages.updated || '已更新')
    } else {
      const draft = { ...data, id: uid(idPrefix) }
      const created = mapCreate ? mapCreate(draft) : { ...draft, createdAt: today() }
      const result = mutation.createRecord({
        collection,
        record: created,
        reason: 'useCrud:create'
      })
      if (!result.ok) {
        ElMessage.error(result.conflict?.message || '添加失败')
        return
      }
      onAfterCreate?.(result.record)
      ElMessage.success(messages.added || '已添加')
    }
  }

  /** 这条记录在确认框里叫什么（「3号楼 202」）。推不出来就返回空串，不编。 */
  /** @param {any} record */
  function nameOf(record) {
    if (typeof describe === 'function') {
      const v = describe(record)
      if (v) return String(v)
    }
    return describeTarget(record).text
  }

  /**
   * 「还能找回来」这句话。
   *
   * 每一个删除确认都要带上它，包括各页自己写的那句 —— 文案可以各家不同，
   * 但"删错了怎么办"这件事不该有的页面说、有的页面不说。
   */
  const UNDO_HINT = '误删可以在「操作日志」里撤销（日志按保留天数保存）。'

  /** 补上撤销提示；已经有（自己写全了）就不重复加。 */
  /** @param {any} text */
  function withUndoHint(text) {
    const t = String(text == null ? '' : text)
    if (!t) return t
    return t.includes('操作日志') ? t : `${t}${/。$/.test(t) ? '' : '。'}${UNDO_HINT}`
  }

  /**
   * 删除确认的默认文案。
   *
   * 说三件事：**哪一条**、**会失去什么**、**还能不能找回来**。
   * 原先缺省是「确定删除吗？」—— 不说删的是谁（同一个列表里点错行根本看不出来），
   * 不说删了会怎样，也不说能不能恢复。
   *
   * 写成**一整句**、不带换行：确认框的内容是按 HTML 渲染的，`\n` 只会塌成
   * 一个空格（Policy.vue 那边早先就踩过这个坑，注释里写着）。
   */
  /** @param {any} record */
  function defaultConfirmText(record) {
    const name = nameOf(record)
    const who = name ? `${subject}「${name}」` : `这条${subject}`
    return `将删除${who}。删除后它会从列表与各项统计里一起消失；${UNDO_HINT}`
  }

  /** @param {any} record */
  async function confirmDelete(record) {
    // 只有"等用户点确认"这一段该被 catch 住。
    // 以前删库、级联回调、成功提示全包在同一个 try 里，于是
    //   ① onAfterDelete 抛错会被当成"用户取消"静默吞掉 —— 记录已经删了，
    //      成功提示却没弹，用户以为没删掉，再点一次（这次是真的删除失败）；
    //   ② idx < 0（记录已在别处被删）既不提示成功也不提示失败，完全静默。
    //
    // 现在改成布尔返回的 confirmDanger：try/catch 收在确认框那一个函数里，
    // 这里连 catch 都不需要，"包太大"这类错写不出来了。
    const custom = confirmText ? confirmText(record) : messages.confirm
    // 标题也带对象名：确认框一多，光看「确认删除」分不出点的是哪一行。
    const text = custom ? withUndoHint(custom) : defaultConfirmText(record)
    if (!await confirmDanger(text, `确认删除${subject}`, confirmOptions)) return

    const idx = list().findIndex(r => r.id === record.id)
    if (idx < 0) {
      ElMessage.warning('这条记录已不存在，可能已在别处被删除')
      return
    }
    // 删除前留一份快照进日志：这是"撤销删除"唯一的凭据。
    // 深拷贝而不是存引用 —— splice 之后 record 这个对象还被调用方（列表渲染、
    // 级联回调）握着，存引用等于日志跟着一起变。
    const snapshot = (() => {
      try {
        return JSON.parse(JSON.stringify(record))
      } catch (_) {
        return null // 有循环引用这类没法序列化的记录：不留快照，也不因此挡住删除
      }
    })()
    const who = nameOf(record)
    const result = mutation.deleteRecord({
      collection,
      id: record.id,
      expectedRevision: record.revision,
      reason: 'useCrud:delete',
      auditExtra: snapshot
        ? { undoDelete: { collection, record: snapshot, index: idx } }
        : undefined
    })
    if (!result.ok) {
      ElMessage.error(result.conflict?.message || '删除失败')
      return
    }
    // 提示里带上名字：连删几条时，光看「已删除」不知道刚删掉的是哪一条。
    ElMessage.success(messages.deleted || `已删除${who ? `「${who}」` : ''}，可在「操作日志」里撤销`)
    try {
      onAfterDelete?.(record)
    } catch (error) {
      // 记录确实删掉了，只是关联数据没清理干净 —— 说清楚，别让用户以为删除失败。
      console.error('[useCrud] 删除后的级联处理失败', error)
      ElMessage.warning('记录已删除，但关联数据清理失败，请检查')
    }
  }

  return { editorRef, editingId, formData, openAdd, openAddFor, openEdit, onSubmit, confirmDelete, resetEdit }
}
