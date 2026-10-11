/**
 * appStore 的替身（组件测试用）。
 *
 * settings / students 要能**在用例里改** —— 演示模式就是这么测的：
 * 打开开关、给出名册，再看气泡里的姓名有没有被打码。
 * 写死一个空 store 的话，这条路径永远测不到。
 */
export const storeState = {
  settings: {},
  students: [],
  studentByName: () => null,
  markDirty: () => {},
  dataRevision: 0
}

export function useAppStore () { return storeState }

export function resetStoreMock () {
  storeState.settings = {}
  storeState.students = []
}
