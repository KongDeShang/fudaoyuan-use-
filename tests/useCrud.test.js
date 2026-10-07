import { describe, it, expect, vi, beforeEach } from 'vitest'

// element-plus 在 node 环境下没有 DOM，这里只关心调用，不关心弹窗本身
vi.mock('element-plus', () => ({
  // warning 是 confirmDelete 用的：记录在别处已被删除时要提示用户，
  // 而不是像以前那样静默返回（既不报成功也不报失败）。
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))

const { ElMessage, ElMessageBox } = await import('element-plus')
const { useCrud } = await import('../src/renderer/src/utils/useCrud.js')

function makeStore(collection, initial = []) {
  const store = {
    [collection]: initial.map(r => ({ ...r })),
    markDirty: vi.fn()
  }
  return store
}

/** 手动挂一个假的 EditorModal，用来观察 open() 是否被调用 */
function attachEditor(crud) {
  crud.editorRef.value = { open: vi.fn() }
  return crud.editorRef.value
}

beforeEach(() => {
  vi.clearAllMocks()
  ElMessageBox.confirm.mockResolvedValue('confirm')
})

describe('useCrud —— 标准型（写 updatedAt、提示语按业务命名）', () => {
  const DEFAULTS = { studentName: '', type: '警告', reason: '', status: '生效中' }
  const setup = (initial = []) => {
    const store = makeStore('discipline', initial)
    const crud = useCrud(store, {
      collection: 'discipline',
      idPrefix: 'disc',
      touch: true,
      messages: { added: '处分已添加', updated: '处分已更新' },
      subject: '处分记录',
      defaults: DEFAULTS,
      confirmText: () => '确定删除此处分记录吗？'
    })
    return { store, crud }
  }

  it('openAdd 清空表单并唤起弹窗', () => {
    const { crud } = setup()
    const editor = attachEditor(crud)
    crud.formData.studentName = '脏数据'
    crud.openAdd()
    expect(crud.formData.studentName).toBe('')
    expect(crud.formData.type).toBe('警告')
    expect(crud.editingId.value).toBeNull()
    expect(editor.open).toHaveBeenCalledTimes(1)
  })

  it('新增：补 id 与 createdAt，并标脏', () => {
    const { store, crud } = setup()
    crud.onSubmit({ studentName: '王强', type: '记过', reason: '旷课', status: '生效中' })
    expect(store.discipline).toHaveLength(1)
    const rec = store.discipline[0]
    expect(rec.id).toMatch(/^disc_/)
    expect(rec.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(rec.studentName).toBe('王强')
    expect(rec).not.toHaveProperty('updatedAt')
    expect(store.markDirty).toHaveBeenCalledWith('discipline')
    expect(ElMessage.success).toHaveBeenCalledWith('处分已添加')
  })

  it('编辑：原地更新并写 updatedAt', () => {
    const { store, crud } = setup([{ id: 'disc_1', studentName: '王强', type: '警告' }])
    crud.openEdit(store.discipline[0])
    expect(crud.editingId.value).toBe('disc_1')
    expect(crud.formData.studentName).toBe('王强')

    crud.onSubmit({ studentName: '王强', type: '记大过', reason: '', status: '生效中' })
    expect(store.discipline).toHaveLength(1)
    expect(store.discipline[0].type).toBe('记大过')
    expect(store.discipline[0].updatedAt).toBeTruthy()
    expect(ElMessage.success).toHaveBeenCalledWith('处分已更新')
  })

  it('编辑不存在 id 时不抛错也不新增', () => {
    const { store, crud } = setup()
    crud.editingId.value = 'disc_missing'
    crud.onSubmit({ studentName: 'x' })
    expect(store.discipline).toHaveLength(0)
  })

  it('删除：确认后移除，取消则不动', async () => {
    const { store, crud } = setup([{ id: 'disc_1' }, { id: 'disc_2' }])
    await crud.confirmDelete(store.discipline[0])
    expect(store.discipline.map(r => r.id)).toEqual(['disc_2'])
    // B9 起：各页自写的那句原样保留，后面补一句"怎么撤销"；
    // 标题也从光秃秃的「确认删除」变成带对象名的「确认删除处分记录」。
    // 文案的完整断言在 tests/restoreDeleted.test.js，这里只确认两件事没串味。
    const [text, title, opts] = ElMessageBox.confirm.mock.calls[0]
    expect(text).toContain('确定删除此处分记录吗？')
    expect(text).toContain('操作日志')
    expect(title).toBe('确认删除处分记录')
    expect(opts).toMatchObject({ type: 'warning' })

    ElMessageBox.confirm.mockRejectedValueOnce('cancel')
    ElMessage.success.mockClear()   // 清掉上一次成功删除留下的调用，否则断言会误判
    await crud.confirmDelete(store.discipline[0])
    expect(store.discipline).toHaveLength(1)   // 取消后仍在
    expect(ElMessage.success).not.toHaveBeenCalled()
    expect(store.markDirty).toHaveBeenCalledTimes(1)   // 只有成功那次标脏
  })

  it('默认 pick 只取 defaults 里声明过的键，不把整条记录灌进表单', () => {
    const { crud } = setup()
    crud.openEdit({ id: 'disc_9', studentName: '李娜', type: '警告', 内部字段: '不该出现在表单' })
    expect(crud.formData.studentName).toBe('李娜')
    expect(crud.formData).not.toHaveProperty('内部字段')
  })
})

describe('useCrud —— 保存前顶层字符串去空白', () => {
  /**
   * 「标题：三个空格」以前能原样存进去：列表里看着是空的，记录却非空，
   * 筛选/搜索/去重都当它是另一条有效数据。
   */
  const setup = () => {
    const store = makeStore('material', [])
    const crud = useCrud(store, {
      collection: 'material',
      idPrefix: 'mat',
      defaults: { title: '', content: '', tags: '' }
    })
    return { store, crud }
  }

  it('新增时首尾空白被去掉', () => {
    const { store, crud } = setup()
    crud.onSubmit({ title: '  秋季运动会  ', content: '  内容  ', tags: ' a ' })
    expect(store.material[0].title).toBe('秋季运动会')
    expect(store.material[0].content).toBe('内容')
    expect(store.material[0].tags).toBe('a')
  })

  it('纯空格的标题被压成空串，而不是"看着空但非空"的记录', () => {
    const { store, crud } = setup()
    crud.onSubmit({ title: '   ', content: '', tags: '' })
    expect(store.material[0].title).toBe('')
    expect(store.material[0].title).toHaveLength(0)
  })

  it('编辑同样会 trim', () => {
    const store = makeStore('material', [{ id: 'mat_1', title: '旧标题' }])
    const crud = useCrud(store, {
      collection: 'material', idPrefix: 'mat', defaults: { title: '', content: '', tags: '' }
    })
    crud.openEdit(store.material[0])
    crud.onSubmit({ title: '  新标题  ' })
    expect(store.material[0].title).toBe('新标题')
  })

  it('不递归：嵌套对象/数组原样保留', () => {
    const store = makeStore('students', [])
    const crud = useCrud(store, {
      collection: 'students',
      idPrefix: 'stu',
      defaults: { name: '', family: { count: ' 4 ', members: [{ name: ' 张父 ' }] }, tags: [] }
    })
    crud.onSubmit({
      name: '  张伟  ',
      family: { count: ' 4 ', members: [{ name: ' 张父 ' }] },
      tags: [' a ']
    })
    const rec = store.students[0]
    expect(rec.name).toBe('张伟')                    // 顶层 trim
    expect(rec.family.count).toBe(' 4 ')             // 嵌套不动
    expect(rec.family.members[0].name).toBe(' 张父 ')
    expect(rec.tags).toEqual([' a '])
  })
})

describe('useCrud —— 紧凑型（不写 updatedAt，通用提示语）', () => {
  it('编辑时不产生 updatedAt', () => {
    const store = makeStore('focus', [{ id: 'focus_1', studentName: '张伟' }])
    const crud = useCrud(store, {
      collection: 'focus',
      idPrefix: 'focus',
      defaults: { studentName: '', category: '心理', level: 'L2' }
    })
    crud.openEdit(store.focus[0])
    crud.onSubmit({ studentName: '张伟', category: '心理', level: 'L1' })
    expect(store.focus[0].updatedAt).toBeUndefined()
    expect(store.focus[0].level).toBe('L1')
    expect(ElMessage.success).toHaveBeenCalledWith('已更新')
  })

  it('无 confirmText 时用默认文案（B9：点名对象 + 说清影响 + 给出撤销去处）', async () => {
    const store = makeStore('focus', [{ id: 'focus_1', studentName: '张伟' }])
    const crud = useCrud(store, {
      collection: 'focus', idPrefix: 'focus', subject: '关注记录', defaults: { a: '' }
    })
    await crud.confirmDelete(store.focus[0])
    const [text, title, opts] = ElMessageBox.confirm.mock.calls[0]
    // 旧文案是「确定删除吗？」—— 不说删的是谁、不说会怎样、不说能不能恢复
    expect(text).not.toBe('确定删除吗？')
    expect(text).toContain('关注记录「张伟」')      // 对象名（没配 describe 也会取人名）
    expect(text).toContain('从列表与各项统计里一起消失')
    expect(text).toContain('操作日志')
    expect(title).toBe('确认删除关注记录')
    expect(opts).toMatchObject({ type: 'warning' })
  })

  it('subject 缺省时退化成「记录」，但仍然是完整的一句话', async () => {
    const store = makeStore('focus', [{ id: 'focus_1' }])
    const crud = useCrud(store, { collection: 'focus', idPrefix: 'focus', defaults: { a: '' } })
    await crud.confirmDelete(store.focus[0])
    const [text, title] = ElMessageBox.confirm.mock.calls[0]
    expect(title).toBe('确认删除记录')
    expect(text).toContain('操作日志')
  })

  it('defaults 传函数时每次新增都重新求值（日期不会陈旧）', () => {
    let n = 0
    const store = makeStore('dorm', [])
    const crud = useCrud(store, {
      collection: 'dorm',
      idPrefix: 'dorm',
      // 组合式函数初始化时也会求值一次，所以只断言「每次都拿到新的」，
      // 不写死具体数值
      defaults: () => ({ building: '', seq: ++n })
    })
    crud.openAdd()
    const first = crud.formData.seq
    crud.openAdd()
    expect(crud.formData.seq).toBeGreaterThan(first)
  })

  it('defaults 传对象时不会被 openAdd 改坏（只读副本）', () => {
    const DEFAULTS = { building: '', score: 80 }
    const store = makeStore('dorm', [])
    const crud = useCrud(store, { collection: 'dorm', idPrefix: 'dorm', defaults: DEFAULTS })
    crud.formData.building = '1号楼'
    crud.openAdd()
    expect(crud.formData.building).toBe('')
    expect(DEFAULTS.building).toBe('')   // 原对象未被污染
    expect(DEFAULTS.score).toBe(80)
  })
})

describe('useCrud —— 特殊型（学生档案：下划线兼容 + normalize + 带名字的确认文案）', () => {
  const pick = (s) => ({
    studentNo: s.studentNo || '',
    name: s.name || '',
    homeAddr: s.homeAddr || s.home_addr || '',
    dormRoom: s.dormRoom || s.dorm_room || ''
  })
  const setup = () => {
    const store = makeStore('students', [])
    const crud = useCrud(store, {
      collection: 'students',
      idPrefix: 'stu',
      touch: true,
      subject: '学生',
      defaults: { studentNo: '', name: '', homeAddr: '', dormRoom: '' },
      pick,
      mapCreate: (draft) => ({ ...draft, normalized: true }),
      confirmText: (s) => `确定删除学生「${s.name}」吗？相关谈话、考勤等记录不会删除。`,
      confirmOptions: { confirmButtonText: '删除', cancelButtonText: '取消' }
    })
    return { store, crud }
  }

  it('pick 能读旧的下划线字段名', () => {
    const { crud } = setup()
    crud.openEdit({ id: 'stu_1', name: '张伟', home_addr: '石家庄', dorm_room: '412' })
    expect(crud.formData.homeAddr).toBe('石家庄')
    expect(crud.formData.dormRoom).toBe('412')
  })

  it('mapCreate 接住 normalize，且不额外塞 createdAt', () => {
    const { store, crud } = setup()
    crud.onSubmit({ name: '李娜' })
    expect(store.students[0].normalized).toBe(true)
    expect(store.students[0].createdAt).toBeUndefined()
    expect(store.students[0].id).toMatch(/^stu_/)
  })

  it('确认文案带学生姓名，按钮文案透传', async () => {
    const { store, crud } = setup()
    await crud.confirmDelete({ id: 'stu_1', name: '张伟' })
    const [text, title, opts] = ElMessageBox.confirm.mock.calls[0]
    expect(text).toContain('确定删除学生「张伟」吗？相关谈话、考勤等记录不会删除。')
    expect(text).toContain('操作日志')    // B9：补上"删错了怎么找回来"
    expect(title).toBe('确认删除学生')
    expect(opts).toMatchObject({ type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' })
    expect(store.students).toHaveLength(0)
  })
})

/**
 * `mapUpdate` 与 `resetEdit`（工作任务页的日程是这两个的第一位用户）。
 *
 * `mapCreate` 只管"新增"，编辑那条路一直是 `Object.assign(record, data)` ——
 * 于是**同一份数据在两条路上形状不同**：新记录过了规范化、老记录没有。
 * 日程页踩的就是这个（老记录编辑完同时带着 date / startDate / endDate）。
 */
describe('useCrud —— mapUpdate（编辑也过一遍页面的规范化）', () => {
  const setup = (initial = []) => {
    const store = makeStore('node', initial)
    const crud = useCrud(store, {
      collection: 'node',
      idPrefix: 'node',
      touch: true,
      subject: '日程',
      defaults: { title: '', startDate: '', endDate: '' },
      mapCreate: (draft) => ({ ...draft, shaped: 'create' }),
      mapUpdate: (data) => ({ ...data, shaped: 'update' })
    })
    return { store, crud }
  }
  const REC = { id: 'node_1', title: '国庆假期', startDate: '2026-10-01', endDate: '2026-10-07', notes: '', keepMe: '原样保留' }

  it('编辑走的是 mapUpdate 的返回值', () => {
    const { store, crud } = setup([REC])
    crud.openEdit(store.node[0])
    crud.onSubmit({ title: '国庆假期（改）', startDate: '2026-10-01', endDate: '2026-10-07' })
    expect(store.node[0].shaped).toBe('update')
    expect(store.node[0].title).toBe('国庆假期（改）')
  })

  it('是**补丁**不是整份替换：补丁里没有的键原样留着', () => {
    const { store, crud } = setup([REC])
    crud.openEdit(store.node[0])
    crud.onSubmit({ title: 'x', startDate: '2026-10-01', endDate: '' })
    expect(store.node[0].keepMe).toBe('原样保留')
  })

  it('id 不在表单里，编辑后记录 id 不变（mapUpdate 里绝不能重新生成一个）', () => {
    const { store, crud } = setup([REC])
    crud.openEdit(store.node[0])
    crud.onSubmit({ title: 'x' })
    expect(store.node[0].id).toBe('node_1')
    expect(store.node).toHaveLength(1)
  })

  it('mapUpdate 拿到第二个参数（那一条原记录），可以做"保留 id 再规范化"', () => {
    const store = makeStore('node', [REC])
    const crud = useCrud(store, {
      collection: 'node', idPrefix: 'node', touch: true,
      defaults: { title: '' },
      mapUpdate: (data, record) => ({ ...data, id: record.id, createdAt: record.createdAt || '2026-01-01' })
    })
    crud.openEdit(store.node[0])
    crud.onSubmit({ title: 'y' })
    expect(store.node[0]).toMatchObject({ id: 'node_1', createdAt: '2026-01-01', title: 'y' })
  })

  it('mapUpdate 在写 updatedAt **之前**跑：它砍不掉这次编辑的时间戳', () => {
    const store = makeStore('node', [REC])
    const crud = useCrud(store, {
      collection: 'node', idPrefix: 'node', touch: true,
      defaults: { title: '' },
      // 故意在规范化里把这个键写空（页面的规范化函数只认自己的字段表，
      // 不认识 updatedAt —— 顺序反了的话每次编辑都会把它抹掉）
      mapUpdate: (data) => ({ ...data, updatedAt: '' })
    })
    crud.openEdit(store.node[0])
    crud.onSubmit({ title: 'z' })
    expect(store.node[0].title).toBe('z')
    expect(store.node[0].updatedAt).toBeTruthy()
  })

  it('不传 mapUpdate 时，与以前逐字节相同（只改表单里的键 + updatedAt）', () => {
    const store = makeStore('discipline', [{ id: 'd1', studentName: '张伟', type: '警告', keep: 1 }])
    const crud = useCrud(store, {
      collection: 'discipline', idPrefix: 'disc', touch: true,
      defaults: { studentName: '', type: '' }
    })
    crud.openEdit(store.discipline[0])
    crud.onSubmit({ studentName: '张伟', type: '严重警告' })
    expect(store.discipline[0]).toMatchObject({ id: 'd1', studentName: '张伟', type: '严重警告', keep: 1 })
    expect(store.discipline[0].updatedAt).toBeTruthy()
  })
})

describe('useCrud —— resetEdit（关掉弹窗时复位"正在编辑哪一条"）', () => {
  const setup = (initial = []) => {
    const store = makeStore('tasks', initial)
    const crud = useCrud(store, {
      collection: 'tasks', idPrefix: 'task',
      subject: '备忘录',
      defaults: { title: '' },
      messages: { added: '已添加', updated: '已更新' }
    })
    return { store, crud }
  }

  it('openEdit 之后 resetEdit → 再提交是**新增**，不是改上一条', async () => {
    const { store, crud } = setup([{ id: 'task_1', title: '原有' }])
    crud.openEdit(store.tasks[0])
    crud.resetEdit()
    crud.onSubmit({ title: '新的一条' })
    expect(store.tasks).toHaveLength(2)
    expect(store.tasks[0].title).toBe('原有')
    expect(store.tasks[1].title).toBe('新的一条')
  })

  it('resetEdit 本身不写数据、也不弹提示', () => {
    const { store, crud } = setup([{ id: 'task_1', title: '原有' }])
    crud.openEdit(store.tasks[0])
    crud.resetEdit()
    expect(store.tasks).toHaveLength(1)
    expect(store.markDirty).not.toHaveBeenCalled()
    expect(ElMessage.success).not.toHaveBeenCalled()
  })

  it('resetEdit 可以反复调（关窗钩子会走好几次）', () => {
    const { crud } = setup()
    crud.openEdit({ id: 'task_9', title: 'x' })
    crud.resetEdit()
    crud.resetEdit()
    expect(crud.editingId.value).toBeNull()
  })
})
