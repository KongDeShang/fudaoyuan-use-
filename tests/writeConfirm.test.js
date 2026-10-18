/**
 * 写操作确认队列测试：writeConfirm
 *
 * 覆盖：提案入队 / 确认执行（重新校验）/ 取消不落库 / 回滚（新增移除 + 修改恢复）。
 * 全部用假 store（自带 markDirty / addLog），不依赖 window 与 Electron。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore'
import { pendingWrites, proposeWrite, confirmWrite, cancelWrite, rollbackAiWrites, rollbackWriteByProposal, expireOrphanWrites, isPending } from '../src/renderer/src/utils/ai/writeConfirm'
import { ElMessage } from 'element-plus'
import { getRuntimeErrors, clearRuntimeErrors } from '../src/renderer/src/utils/rendererErrors'

/** 可用的假 store：带 markDirty / addLog / logs（appStore 行为的最小集） */
function freshStore() {
  const s = makeStore()
  s.logs = []
  s.markDirty = (part) => { s.__dirty = s.__dirty || []; s.__dirty.push(part) }
  s.addLog = (entry) => { s.logs.unshift(entry) }
  return s
}

/** writeConfirm 内部 useAppStore() 需要 Pinia 环境 —— 这里直接 mock 掉 */
vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

/** 授权二次确认（1.1）：测试环境没有主进程，按可用处理 */
vi.mock('../src/renderer/src/features/tierStore', () => ({
  useTierStore: () => ({
    assertFeature: async () => ({ ok: true, level: 'full', upgradeHint: '' })
  })
}))

/** ElMessage 需要 document（node 测试环境没有）—— 静默 mock。
 *  用 vi.fn 而不是空函数：下面有两条用例要断言"提示里不许出现开发者调试串"。 */
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), info: vi.fn() }
}))

beforeEach(() => {
  pendingWrites.value = []
  globalThis.__mockStore = freshStore()
})

describe('writeConfirm.proposeWrite', () => {
  it('合法提案入队并生成 diff', () => {
    const item = proposeWrite({ tool: 'createTalk', params: { studentName: '张伟', content: '谈学习状态' } })
    expect(item).not.toBeNull()
    expect(item.status).toBe('pending')
    expect(item.title).toBe('新建谈话记录')
    expect(item.diff[0]).toMatchObject({ field: 'studentName', new: '张伟' })
  })

  it('缺必填不入队，返回错误原因', () => {
    const r = proposeWrite({ tool: 'createAttendance', params: { studentName: '张伟', type: '请假' } })
    expect(r.error).toBeTruthy()
    expect(pendingWrites.value.length).toBe(0)
  })

  it('携带 msgId 挂到指定消息', () => {
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } }, { msgId: 7 })
    expect(item.msgId).toBe(7)
  })
})

describe('确认卡的元信息：对象 / 影响 / 风险', () => {
  it('普通写入带对象、影响条数与普通风险', () => {
    const item = proposeWrite({ tool: 'createTalk', params: { studentName: '张伟', content: '谈学习状态' } })
    expect(item.targetLabel).toBe('张伟')
    expect(item.impact).toBe(1)
    expect(item.impactUnit).toBe('条记录')
    expect(item.riskLevel).toBe('normal')
    expect(item.riskText).toBe('')
  })

  it('待办的影响单位是「条待办」', () => {
    const item = proposeWrite({ tool: 'createTask', params: { title: '下周召开班会' } })
    expect(item.targetLabel).toBe('下周召开班会')
    expect(item.impactUnit).toBe('条待办')
  })

  it('处分 / 资助 / 改档案标成敏感操作，并要求额外确认', () => {
    const discipline = proposeWrite({ tool: 'createDiscipline', params: { studentName: '张伟', type: '警告' } })
    expect(discipline.riskLevel).toBe('sensitive')
    expect(discipline.riskText).toContain('敏感')

    const profile = proposeWrite({
      tool: 'updateStudentField',
      params: { studentName: '张伟', field: 'phone', fieldLabel: '联系电话', value: '13812345678' }
    })
    expect(profile.riskLevel).toBe('sensitive')
    expect(profile.riskText).toContain('学生档案')
  })
})

describe('writeConfirm.confirmWrite', () => {
  it('确认后落库并记日志', async () => {
    const item = proposeWrite({ tool: 'createTalk', params: { studentName: '张伟', content: '谈学习状态' } })
    const before = globalThis.__mockStore.talks.length
    const r = await confirmWrite(item.id)
    expect(r.ok).toBe(true)
    expect(globalThis.__mockStore.talks.length).toBe(before + 1)
    const log = globalThis.__mockStore.logs[0]
    expect(log.origin).toBe('ai-write')
    expect(log.undo.recordId).toBe(r.result.recordId)
    expect(item.status).toBe('done')
  })

  it('提案期间学生被删 → 确认时重新校验失败', async () => {
    const item = proposeWrite({ tool: 'createTalk', params: { studentName: '张伟', content: 'x' } })
    // 模拟确认前数据变化：张伟从档案消失
    globalThis.__mockStore.students = globalThis.__mockStore.students.filter(s => s.name !== '张伟')
    const r = await confirmWrite(item.id)
    expect(r.ok).toBe(false)
    expect(item.status).toBe('invalid')
  })

  it('已处理的提案不能再次确认', async () => {
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } })
    await confirmWrite(item.id)
    const again = await confirmWrite(item.id)
    expect(again.ok).toBe(false)
  })
})

describe('writeConfirm.cancelWrite', () => {
  it('取消不落库', async () => {
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } })
    const before = globalThis.__mockStore.tasks.length
    const r = cancelWrite(item.id)
    expect(r.ok).toBe(true)
    expect(globalThis.__mockStore.tasks.length).toBe(before)
    expect(item.status).toBe('cancelled')
  })

  /**
   * 面向老师的提示里**不许**出现开发者调试串。
   *
   * 这是一次真实泄漏的回归：草稿没存上时，提示原本是
   * `已取消，未写入任何数据（probe=no-drafts-key）` —— 老师会看到一个只有
   * 开发者看得懂的 key（而且是"store 里为什么没有 drafts"这种内部 schema 问题，
   * 老师根本无从处理）。现在用户侧只说什么都没写，诊断信息走 recordError
   * 进「界面运行期错误」，导出诊断包时一并带走。
   */
  const toastText = () => ElMessage.info.mock.calls.map(c => String(c[0])).join(' | ')
  /** 调试串的样子：probe / no-drafts-key / 直接打印 store 内部键 */
  const DEBUG_RE = /probe|no-drafts-key|\$state|draftsIsArray/

  it('草稿存下时提示干净（走"已存为草稿"那条路）', () => {
    const s = globalThis.__mockStore
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } })
    s.drafts = []                    // 假 store 默认没有 drafts，这里补上
    ElMessage.info.mockClear()
    cancelWrite(item.id)
    expect(toastText()).toContain('已存为草稿')
    expect(toastText()).not.toMatch(DEBUG_RE)
  })

  it('草稿存不下时提示仍干净，且异常进了诊断缓冲', () => {
    const s = globalThis.__mockStore
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } })
    s.drafts = null                  // 模拟 schema 漂移：drafts 不是数组
    ElMessage.info.mockClear()
    clearRuntimeErrors()
    cancelWrite(item.id)
    expect(toastText()).toContain('未写入任何数据')
    expect(toastText()).not.toMatch(DEBUG_RE)
    // 信息没丢：进了 rendererErrors 的环形缓冲
    expect(getRuntimeErrors().some(e => e.source === 'ai-write-draft')).toBe(true)
  })
})

describe('writeConfirm.rollbackAiWrites', () => {
  it('撤销新增类：按 recordId 移除', async () => {
    const store = globalThis.__mockStore
    const item = proposeWrite({ tool: 'createTalk', params: { studentName: '张伟', content: 'x' } })
    await confirmWrite(item.id)
    const before = store.talks.length
    const rid = store.talks[store.talks.length - 1].id
    const r = rollbackAiWrites(1)
    expect(r.ok).toBe(true)
    expect(r.rolledBack).toBe(1)
    expect(store.talks.length).toBe(before - 1)
    expect(store.talks.some(t => t.id === rid)).toBe(false)
  })

  it('撤销修改类：恢复旧值', async () => {
    const store = globalThis.__mockStore
    const item = proposeWrite({ tool: 'updateStudentField', params: { studentName: '张伟', field: 'phone', fieldLabel: '联系电话', value: '13812345678' } })
    await confirmWrite(item.id)
    expect(store.students.find(s => s.name === '张伟').phone).toBe('13812345678')
    const r = rollbackAiWrites(1)
    expect(r.ok).toBe(true)
    expect(store.students.find(s => s.name === '张伟').phone).toBe('13800000001')
  })

  it('没有 AI 写日志时返回不可撤销', () => {
    const r = rollbackAiWrites(1)
    expect(r.ok).toBe(false)
  })
})

describe('writeConfirm.rollbackWriteByProposal', () => {
  it('按提案 id 精确撤销修改类写入', async () => {
    const store = globalThis.__mockStore
    const item = proposeWrite({ tool: 'updateStudentField', params: { studentName: '张伟', field: 'phone', fieldLabel: '联系电话', value: '13911112222' } })
    await confirmWrite(item.id)
    expect(store.students.find(s => s.name === '张伟').phone).toBe('13911112222')
    const r = rollbackWriteByProposal(item.id)
    expect(r.ok).toBe(true)
    expect(store.students.find(s => s.name === '张伟').phone).toBe('13800000001')
    // 重复撤销：日志里该提案已找不到可撤销的（已被撤销后仍留着但数据已还原 → 再次回滚会把旧值再写一遍）
    // 这里验证的是"找不到对应写入"才不可撤销 —— 先撤一条不存在的 id
    const r2 = rollbackWriteByProposal('w999')
    expect(r2.ok).toBe(false)
  })

  it('只撤销目标提案，不影响其他 AI 写入', async () => {
    const store = globalThis.__mockStore
    const a = proposeWrite({ tool: 'createTalk', params: { studentName: '张伟', content: '第一次' } })
    const b = proposeWrite({ tool: 'createTalk', params: { studentName: '丁一', content: '第二次' } })
    await confirmWrite(a.id)
    await confirmWrite(b.id)
    const before = store.talks.length
    const r = rollbackWriteByProposal(a.id)
    expect(r.ok).toBe(true)
    expect(store.talks.length).toBe(before - 1)
    expect(store.talks.some(t => t.studentName === '丁一' && t.content === '第二次')).toBe(true)
  })
})

/**
 * 提案 id 与"主人还在不在"。
 *
 * 这两条都不是新功能，是两处**会静默写错数据**的边界：
 * ① id 一旦跨重启重号，上一轮没确认完的旧卡片会重新"上膛"，
 *    点它执行的是**新**提案 —— 看着 A 写进去 B，账面还记在 A 头上；
 * ② 队列是模块级单例、不跟消息走，会话删了/清空/消息被截断后，
 *    卡片没了而提案还标着"待确认"，躺着等一个永远不来的点击。
 */
describe('writeConfirm 提案 id', () => {
  it('不是自增序号 —— 自增形状第二次启动就会重号', () => {
    const a = proposeWrite({ tool: 'createTask', params: { title: 'x' } })
    const b = proposeWrite({ tool: 'createTask', params: { title: 'y' } })
    expect(a.id).not.toBe(b.id)
    // 换成 uid 形状（带时间戳+随机）之后，"第二轮又发一个 w1"才不可能发生
    expect(a.id).toMatch(/^w_/)
    expect(b.id).toMatch(/^w_/)
  })

  it('记下自己在哪个会话的第几条消息（会话之间 msgId 会重号）', () => {
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } }, { msgId: 5, sessionId: 'c9' })
    expect(item).toMatchObject({ msgId: 5, sessionId: 'c9' })
  })
})

describe('writeConfirm.expireOrphanWrites', () => {
  it('主人没了的标失效，还在的不动', () => {
    const alive = proposeWrite({ tool: 'createTask', params: { title: 'a' } }, { msgId: 1, sessionId: 's1' })
    const orphan = proposeWrite({ tool: 'createTask', params: { title: 'b' } }, { msgId: 2, sessionId: 'gone' })
    expect(expireOrphanWrites(w => w.sessionId !== 'gone')).toBe(1)
    expect(orphan.status).toBe('expired')
    expect(alive.status).toBe('pending')
    // 失效之后按钮就该点不动了 —— 界面正是读 isPending 决定禁用
    expect(isPending(orphan.id)).toBe(false)
  })

  it('已经处理过的提案不会被改写状态', () => {
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } })
    cancelWrite(item.id)
    expireOrphanWrites(() => false)
    expect(item.status).toBe('cancelled')
  })

  it('判据自己抛错时按"不在了"处理，不把异常抛回调用方', () => {
    const item = proposeWrite({ tool: 'createTask', params: { title: 'x' } })
    expect(expireOrphanWrites(() => { throw new Error('boom') })).toBe(1)
    expect(item.status).toBe('expired')
  })
})
