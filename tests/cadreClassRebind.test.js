import { describe, expect, it } from 'vitest'
import { createSyncRuntime } from '../src/main/cadre/syncRuntime.js'

/**
 * 单班不变式（AGENTS.md §5）：一个安装实例只绑定一个班级。
 *
 * 这条规则以前只写在渲染层（cadreWorkspace 的 adoptClassId / clearWorkspace），
 * 而 `cadre-sync:init` 这个通道谁都能调 —— 主进程的 bindClass 是无条件覆盖。
 * 换班的代价不是"显示成两个班"，而是**上一个班的数据会流进下一个班**：
 * 同步操作里没有 classId 字段（classId 只在会话上），新班中枢第一次 /pull
 * 会按游标把旧班的操作整批取走。
 */

function makeFs() {
  const files = new Map()
  return {
    files,
    readFileSync(p) {
      if (!files.has(p)) throw new Error('ENOENT')
      return files.get(p)
    },
    writeFileSync(p, d) {
      files.set(p, d)
    }
  }
}

function makeRuntime() {
  return createSyncRuntime({ dir: 'C:/tmp', fs: makeFs(), deviceId: 'hub' })
}

/** 造一条已配对会话（等价于"这台机器真的参与过这个班"）。 */
function pairOnce(runtime, classId) {
  const { code } = runtime.generatePairCodeNow()
  return runtime.pair({ deviceId: 'dev-a', classId, name: '班委A', pairCode: code })
}

describe('单班不变式 · 主进程侧', () => {
  it('刚建工作区、还没配对过：允许直接换成主节点给的班级编号（正常加入流程）', () => {
    const runtime = makeRuntime()
    runtime.init({ classId: 'local-draft', name: '本机' })

    const joined = runtime.init({ classId: 'cls-hub', name: '本机' })

    expect(joined.ok).toBe(true)
    expect(runtime.getClassId()).toBe('cls-hub')
  })

  it('已经和上一个班配对过：换班被拒，绑定保持原样', () => {
    const runtime = makeRuntime()
    runtime.init({ classId: 'cls-a', name: '本机' })
    expect(pairOnce(runtime, 'cls-a').ok).toBe(true)

    const blocked = runtime.init({ classId: 'cls-b', name: '本机' })

    expect(blocked.ok).toBe(false)
    expect(blocked.code).toBe('class-rebind-blocked')
    expect(runtime.getClassId()).toBe('cls-a')
  })

  it('只有操作日志（拉过数据、没留会话）也算"参与过"', () => {
    const runtime = makeRuntime()
    runtime.init({ classId: 'cls-a', name: '本机' })
    runtime.store.appendOperations([
      { operationId: 'op-1', deviceId: 'dev-b', sequence: 1, collection: 'students', recordId: 's1', action: 'create', revision: 1 }
    ], 'dev-b')

    expect(runtime.init({ classId: 'cls-b', name: '本机' }).code).toBe('class-rebind-blocked')
  })

  it('同一个班级重复 init 不受影响（每次启动都会走一次）', () => {
    const runtime = makeRuntime()
    runtime.init({ classId: 'cls-a', name: '本机' })
    pairOnce(runtime, 'cls-a')

    expect(runtime.init({ classId: 'cls-a', name: '改名了' }).ok).toBe(true)
    expect(runtime.getClassId()).toBe('cls-a')
  })

  it('unbind 之后可以加入新班，且同步状态被清空', async () => {
    const runtime = makeRuntime()
    runtime.init({ classId: 'cls-a', name: '本机' })
    pairOnce(runtime, 'cls-a')
    runtime.store.appendOperations([
      { operationId: 'op-1', deviceId: 'dev-b', sequence: 1, collection: 'students', recordId: 's1', action: 'create', revision: 1 }
    ], 'dev-b')

    const unbound = await runtime.unbind()

    expect(unbound.ok).toBe(true)
    // store 里 classId 的空值是 null（normalizeState 的既有约定，状态页按 `|| ''` 显示）
    expect(runtime.getClassId()).toBeNull()
    expect(runtime.store.listSessions()).toEqual([])
    // head 是操作日志的游标对象；清空后计数归零，旧班的操作不会再被新班 /pull 取走
    expect(runtime.status().head.count).toBe(0)

    expect(runtime.init({ classId: 'cls-b', name: '本机' }).ok).toBe(true)
    expect(runtime.getClassId()).toBe('cls-b')
  })
})
