<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useFloatingWindows, type FloatingWindowId } from '../composables/useFloatingWindows'

const props = defineProps<{
  windowId: FloatingWindowId
}>()

const { windows, focusWindow, closeWindow, toggleMinimize, setBounds } = useFloatingWindows()

const win = windows[props.windowId]

let mode: 'drag' | 'resize' | null = null
let startX = 0
let startY = 0
let origX = 0
let origY = 0
let origW = 0
let origH = 0

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val))
}

function startDrag(event: PointerEvent) {
  if ((event.target as HTMLElement)?.closest('button')) return
  focusWindow(props.windowId)
  mode = 'drag'
  startX = event.clientX
  startY = event.clientY
  origX = win.x
  origY = win.y
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}

function startResize(event: PointerEvent) {
  event.stopPropagation()
  focusWindow(props.windowId)
  mode = 'resize'
  startX = event.clientX
  startY = event.clientY
  origW = win.width
  origH = win.height
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}

function onPointerMove(event: PointerEvent) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (mode === 'drag') {
    const nextX = clamp(origX + (event.clientX - startX), 8, Math.max(8, vw - Math.min(win.width, vw - 16)))
    const nextY = clamp(origY + (event.clientY - startY), 8, Math.max(8, vh - 48))
    setBounds(props.windowId, { x: nextX, y: nextY })
  } else if (mode === 'resize') {
    const maxW = Math.max(win.minWidth, vw - win.x - 8)
    const maxH = Math.max(win.minHeight, vh - win.y - 8)
    setBounds(props.windowId, {
      width: clamp(origW + (event.clientX - startX), win.minWidth, maxW),
      height: clamp(origH + (event.clientY - startY), win.minHeight, maxH),
    })
  }
}

function onPointerUp() {
  mode = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
}

function onViewportResize() {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (win.x > vw - 120) setBounds(props.windowId, { x: Math.max(8, vw - win.width - 16) })
  if (win.y > vh - 80) setBounds(props.windowId, { y: Math.max(8, vh - 120) })
}

onMounted(() => {
  window.addEventListener('resize', onViewportResize)
})

onUnmounted(() => {
  onPointerUp()
  window.removeEventListener('resize', onViewportResize)
})
</script>

<template>
  <section
    v-if="win.open"
    class="fixed bg-surface-container-low/95 border border-outline chamfer-panel shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-xs flex flex-col overflow-hidden"
    :style="{
      left: `${win.x}px`,
      top: `${win.y}px`,
      width: `${win.width}px`,
      height: win.minimized ? 'auto' : `${win.height}px`,
      zIndex: win.zIndex,
    }"
    @pointerdown="focusWindow(windowId)"
  >
    <!-- Cabecera arrastrable -->
    <header
      class="shrink-0 flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-xs bg-surface-container border-b border-outline select-none cursor-grab active:cursor-grabbing"
      @pointerdown="startDrag"
    >
      <div class="flex items-center gap-gutter-xs min-w-0">
        <span class="material-symbols-outlined text-primary text-headline-md shrink-0" aria-hidden="true">
          {{ win.icon }}
        </span>
        <h3 class="font-title text-title-sm text-primary uppercase truncate">{{ win.title }}</h3>
      </div>

      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          class="p-0.5 text-on-surface-variant hover:text-primary cursor-pointer"
          :title="win.minimized ? 'Restaurar' : 'Minimizar'"
          :aria-label="win.minimized ? 'Restaurar' : 'Minimizar'"
          @click="toggleMinimize(windowId)"
        >
          <span class="material-symbols-outlined text-[16px]" aria-hidden="true">
            {{ win.minimized ? 'open_in_full' : 'minimize' }}
          </span>
        </button>
        <button
          type="button"
          class="p-0.5 text-on-surface-variant hover:text-error cursor-pointer"
          title="Cerrar (Esc)"
          aria-label="Cerrar ventana"
          @click="closeWindow(windowId)"
        >
          <span class="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
        </button>
      </div>
    </header>

    <!-- Contenido -->
    <div v-if="!win.minimized" class="flex-1 min-h-0 flex flex-col overflow-hidden p-gutter-sm">
      <slot />
    </div>

    <!-- Manija de redimensionamiento -->
    <div
      v-if="!win.minimized"
      class="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-outline hover:text-primary select-none"
      title="Arrastrar para redimensionar"
      @pointerdown="startResize"
    >
      <svg viewBox="0 0 12 12" class="w-3 h-3" aria-hidden="true">
        <path d="M11 3L3 11M11 7L7 11" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </div>
  </section>
</template>
