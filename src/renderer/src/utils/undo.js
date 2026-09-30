/**
 * 撤销重做系统（命令模式）
 * 参考辅导员平台 undo.js
 */

const STACK_LIMIT = 100

/**
 * 创建撤销重做管理器
 */
export function createUndoManager() {
  const undoStack = []
  const redoStack = []

  /**
   * 执行命令并推入 undo 栈
   * @param {Object} cmd - 命令对象
   * @param {string} cmd.description - 命令描述
   * @param {Function} cmd.undo - 撤销函数
   * @param {Function} cmd.redo - 重做函数
   */
  function execute(cmd) {
    cmd.redo()
    undoStack.push(cmd)
    if (undoStack.length > STACK_LIMIT) undoStack.shift()
    // 新命令入栈时清空 redo 栈
    redoStack.length = 0
  }

  /**
   * 撤销
   */
  function undo() {
    const cmd = undoStack.pop()
    if (!cmd) return null
    cmd.undo()
    redoStack.push(cmd)
    return cmd
  }

  /**
   * 重做
   */
  function redo() {
    const cmd = redoStack.pop()
    if (!cmd) return null
    cmd.redo()
    undoStack.push(cmd)
    return cmd
  }

  /**
   * 获取最近的撤销命令
   */
  function lastUndo() {
    return undoStack.length ? undoStack[undoStack.length - 1] : null
  }

  /**
   * 获取最近的重做命令
   */
  function lastRedo() {
    return redoStack.length ? redoStack[redoStack.length - 1] : null
  }

  /**
   * 清空所有栈
   */
  function clear() {
    undoStack.length = 0
    redoStack.length = 0
  }

  return {
    execute, undo, redo,
    lastUndo, lastRedo, clear,
    get canUndo() { return undoStack.length > 0 },
    get canRedo() { return redoStack.length > 0 }
  }
}