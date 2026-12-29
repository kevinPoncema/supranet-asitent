import { reactive } from 'vue'

export type FloatingWindowId = 'telemetry' | 'mcp' | 'files'

export interface FloatingWindowState {
  id: FloatingWindowId
  title: string
  icon: string
  open: boolean
  minimized: boolean
  x: number
  y: number
  width: number
  height: number
  minWidth: number
  minHeight: number
  zIndex: number
  unread: boolean
}

const STORAGE_KEY = 'batnet.floatingWindows.v1'

function defaultLayout(): Record<FloatingWindowId, FloatingWindowState> {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  return {
    telemetry: {
      id: 'telemetry',
      title: 'Telemetría & Logs',
      icon: 'monitoring',
      open: false,
      minimized: false,
      x: Math.max(24, vw - 480),
      y: 72,
      width: 440,
      height: 460,
      minWidth: 380,
      minHeight: 300,
      zIndex: 21,
      unread: false,
    },
    mcp: {
      id: 'mcp',
      title: 'MCP & Nodos',
      icon: 'hub',
      open: false,
      minimized: false,
      x: Math.max(24, vw - 390),
      y: 108,
      width: 350,
      height: 400,
      minWidth: 300,
      minHeight: 280,
      zIndex: 22,
      unread: false,
    },
    files: {
      id: 'files',
      title: 'Archivos (I/O)',
      icon: 'folder_data',
      open: false,
      minimized: false,
      x: Math.max(24, vw - 420),
      y: 144,
      width: 380,
      height: 360,
      minWidth: 300,
      minHeight: 240,
      zIndex: 23,
      unread: false,
    },
  }
}

function loadInitial(): Record<FloatingWindowId, FloatingWindowState> {
  const defaults = defaultLayout()
  if (typeof window === 'undefined') return defaults
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<Record<FloatingWindowId, Partial<FloatingWindowState>>>
    for (const id of Object.keys(defaults) as FloatingWindowId[]) {
      const saved = parsed[id]
      if (!saved) continue
      defaults[id] = {
        ...defaults[id],
        open: Boolean(saved.open),
        minimized: Boolean(saved.minimized),
        x: typeof saved.x === 'number' ? saved.x : defaults[id].x,
        y: typeof saved.y === 'number' ? saved.y : defaults[id].y,
        width: typeof saved.width === 'number' ? Math.max(defaults[id].minWidth, saved.width) : defaults[id].width,
        height: typeof saved.height === 'number' ? Math.max(defaults[id].minHeight, saved.height) : defaults[id].height,
      }
    }
  } catch {
    // ignorar JSON corrupto
  }
  return defaults
}

const windows = reactive<Record<FloatingWindowId, FloatingWindowState>>(loadInitial())
let topZ = 30
let focusedId: FloatingWindowId | null = null

function persist() {
  if (typeof window === 'undefined') return
  try {
    const snapshot: Record<string, unknown> = {}
    for (const id of Object.keys(windows) as FloatingWindowId[]) {
      const w = windows[id]
      snapshot[id] = {
        open: w.open,
        minimized: w.minimized,
        x: w.x,
        y: w.y,
        width: w.width,
        height: w.height,
      }
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // sin espacio o restringido
  }
}

function focusWindow(id: FloatingWindowId) {
  topZ += 1
  windows[id].zIndex = topZ
  windows[id].unread = false
  focusedId = id
}

function toggleWindow(id: FloatingWindowId) {
  const w = windows[id]
  if (w.open && !w.minimized && focusedId === id) {
    w.open = false
  } else {
    w.open = true
    w.minimized = false
    focusWindow(id)
  }
  persist()
}

function openWindow(id: FloatingWindowId) {
  const w = windows[id]
  w.open = true
  w.minimized = false
  focusWindow(id)
  persist()
}

function closeWindow(id: FloatingWindowId) {
  windows[id].open = false
  if (focusedId === id) focusedId = null
  persist()
}

function toggleMinimize(id: FloatingWindowId) {
  windows[id].minimized = !windows[id].minimized
  persist()
}

function setBounds(id: FloatingWindowId, next: { x?: number; y?: number; width?: number; height?: number }) {
  const w = windows[id]
  if (next.x !== undefined) w.x = next.x
  if (next.y !== undefined) w.y = next.y
  if (next.width !== undefined) w.width = Math.max(w.minWidth, next.width)
  if (next.height !== undefined) w.height = Math.max(w.minHeight, next.height)
  persist()
}

function markUnread(id: FloatingWindowId) {
  if (!windows[id].open || windows[id].minimized) {
    windows[id].unread = true
  }
}

function closeFocused() {
  if (focusedId && windows[focusedId].open) {
    closeWindow(focusedId)
  }
}

export function useFloatingWindows() {
  return {
    windows,
    focusWindow,
    toggleWindow,
    openWindow,
    closeWindow,
    toggleMinimize,
    setBounds,
    markUnread,
    closeFocused,
  }
}
