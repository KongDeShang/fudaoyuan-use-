export const DOCK_MIN_WIDTH = 420
export const DOCK_MAX_WIDTH = 720
export const DOCK_DEFAULT_WIDTH = 440
export const DOCK_WIDTH_KEY = 'edu-workbench.ai.dockWidth'

export function clampDockWidth (value) {
  if (value == null || value === '') return DOCK_DEFAULT_WIDTH
  const n = Number(value)
  if (!Number.isFinite(n)) return DOCK_DEFAULT_WIDTH
  return Math.max(DOCK_MIN_WIDTH, Math.min(DOCK_MAX_WIDTH, Math.round(n)))
}

export function nextDockWidth (current, key) {
  const width = clampDockWidth(current)
  if (key === 'ArrowLeft') return clampDockWidth(width + 20)
  if (key === 'ArrowRight') return clampDockWidth(width - 20)
  if (key === 'Home') return DOCK_MIN_WIDTH
  if (key === 'End') return DOCK_MAX_WIDTH
  return width
}

export function readDockWidth (storage = globalThis.localStorage) {
  try {
    return clampDockWidth(storage?.getItem(DOCK_WIDTH_KEY))
  } catch {
    return DOCK_DEFAULT_WIDTH
  }
}

export function writeDockWidth (width, storage = globalThis.localStorage) {
  try {
    storage?.setItem(DOCK_WIDTH_KEY, String(clampDockWidth(width)))
  } catch {
    // 存储不可用时只在本次会话内生效。
  }
}
