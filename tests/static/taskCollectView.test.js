import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 任务收集页（B2-2）的**源码守卫**。
 *
 * node 环境里 `.vue` 模板不渲染，这里钉的是"会复发的那一种错"：
 *   · 页面直接 push/splice 业务集合（绕过 mutation）；
 *   · 重复提交没有提示、撤回不走确认；
 *   · 汇总自己算一遍名单，和纯函数口径分叉；
 *   · 催办偷偷接上"推送"（本计划明确只做本地名单）。
 * 行为本身由 tests/taskCollect.test.js 的纯函数用例盯着。
 */
const VIEW = readFileSync(new URL('../../src/renderer/src/views/TaskCollect.vue', import.meta.url), 'utf8')
const DOMAIN = readFileSync(new URL('../../src/renderer/src/domains/task-collect/domain.js', import.meta.url), 'utf8')
const REGISTER = readFileSync(new URL('../../src/renderer/src/registerDomains.js', import.meta.url), 'utf8')

describe('任务收集 · 数据写入', () => {
  it('两个集合都从 store 读，写入走 mutation', () => {
    expect(VIEW).toContain('store.taskCollections')
    expect(VIEW).toContain('store.taskSubmissions')
    expect(VIEW).toContain("collection: 'taskCollections'")
    expect(VIEW).toContain("collection: 'taskSubmissions'")
    expect(VIEW).toContain('mutation.createRecord')
    expect(VIEW).toContain('mutation.updateRecord')
    expect(VIEW).toContain('mutation.applyBatch')
  })

  it('页面不直接改数组', () => {
    expect(VIEW).not.toMatch(/store\.taskCollections[^\n]*\.(push|splice)\(/)
    expect(VIEW).not.toMatch(/store\.taskSubmissions[^\n]*\.(push|splice)\(/)
  })

  it('删除任务时连带清理提交记录，并保留撤销快照', () => {
    expect(VIEW).toContain('cascadeDeleteSubmissions')
    expect(VIEW).toContain('undoDelete')
    expect(VIEW).toContain('related.sort((a, b) => b.index - a.index)')
  })
})

describe('任务收集 · 提交闭环', () => {
  it('重复提交会提示并引导修改或撤回', () => {
    expect(VIEW).toContain('你已经提交过')
    expect(VIEW).toContain('撤回')
    expect(VIEW).toContain('findSubmission')
    expect(VIEW).toContain('findActiveSubmission')
  })

  it('截止后拒绝提交，截止判定来自纯函数', () => {
    expect(VIEW).toContain('isTaskClosed(task)')
    expect(VIEW).toContain('已经截止')
  })

  it('修改保留历史版本，撤回要二次确认', () => {
    expect(VIEW).toContain('buildSubmissionUpdate')
    expect(VIEW).toContain('buildWithdrawPatch')
    expect(VIEW).toContain('confirmDanger')
  })

  it('提交记录写入学生学号：班干部端写闸门按它校验本人', () => {
    expect(VIEW).toContain('buildSubmissionRecord')
    expect(VIEW).toContain('studentNo')
  })
})

describe('任务收集 · 汇总与催办', () => {
  it('汇总只调用 summarizeTask，页面不另算一套名单', () => {
    expect(VIEW).toContain('summarizeTask(')
    expect(VIEW).toContain('summary.counts')
  })

  it('催办只生成本地名单（复制/文本兜底），没有推送调用', () => {
    expect(VIEW).toContain('missingRosterText')
    expect(VIEW).toContain('navigator.clipboard.writeText')
    expect(VIEW).not.toMatch(/\.send(Message|Notification)?\(/)
    expect(VIEW).not.toContain('ipcRenderer')
  })

  it('学生只能看到面向自己的任务，也只能看到自己的提交', () => {
    expect(VIEW).toContain('isAssignedToStudent')
    expect(VIEW).toContain('viewerStudentNo')
  })
})

describe('任务收集 · 域注册', () => {
  it('域注册了路由，两个产品都可见', () => {
    expect(DOMAIN).toContain("id: 'task-collect'")
    expect(DOMAIN).toContain("path: '/task-collect'")
    expect(DOMAIN).toContain("editions: ['counselor', 'cadre']")
    expect(REGISTER).toContain("import './domains/task-collect/domain'")
  })

  it('页面不做产品判断，只用角色能力', () => {
    expect(VIEW).not.toContain('__APP_EDITION__')
    expect(VIEW).not.toContain('isCadre')
    expect(VIEW).toContain('viewerRole()')
  })
})
