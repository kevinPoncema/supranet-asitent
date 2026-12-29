<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useBatnetSocket } from '../../composables/useBatnetSocket'
import type { AgentVisualState } from '../../types/batnet-ws'
import ApprovalModal from '../ApprovalModal.vue'
import CommandBar from '../CommandBar.vue'
import NeuralCoreScene from '../NeuralCoreScene.vue'
import CommsMailPanel from '../panels/CommsMailPanel.vue'
import FilesIoPanel from '../panels/FilesIoPanel.vue'
import McpNodesPanel from '../panels/McpNodesPanel.vue'
import TelemetryPanel from '../panels/TelemetryPanel.vue'

const props = defineProps<{
  /** True cuando esta vista está montada dentro del monitor 3D del Modo Aura */
  insideAura?: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle-voice'): void
}>()

const {
  state,
  healthyMcpCount,
  isBusy,
  submitCommand,
  cancelCommand,
  respondApproval,
  triggerDebugState,
} = useBatnetSocket()

const STATE_BUTTONS: Array<{ id: AgentVisualState; label: string }> = [
  { id: 'idle', label: 'Reposo' },
  { id: 'reasoning', label: 'Razonamiento' },
  { id: 'tool_call', label: 'Tool' },
  { id: 'read_file', label: 'Leer I/O' },
  { id: 'write_file', label: 'Escribir I/O' },
  { id: 'read_mail', label: 'Correo' },
  { id: 'approval_required', label: 'Aprobación' },
  { id: 'error_fallback', label: 'Error' },
]

const sideOpacityClass = computed(() => {
  if (state.visualState === 'idle') return 'opacity-65'
  if (state.visualState === 'reasoning') return 'opacity-85'
  return 'opacity-100'
})

const hudDotClass = computed(() => {
  if (state.visualState === 'approval_required' || state.visualState === 'error_fallback') {
    return 'bg-alert-critical animate-pulse'
  }
  if (state.visualState === 'write_file' || state.visualState === 'read_mail' || state.visualState === 'tool_call') {
    return 'bg-secondary'
  }
  if (state.visualState === 'reasoning') {
    return 'bg-on-primary-container animate-pulse'
  }
  return 'bg-primary'
})

const hudRightCard = computed(() => {
  if (state.visualState === 'reasoning') {
    return {
      eyebrow: 'PENSAMIENTO ACTIVO',
      value: `${state.reasoningTokens.toLocaleString('es-ES')} TOK · ${(state.reasoningElapsedMs / 1000).toFixed(1)} s`,
      sub: state.reasoningChunk || 'Cadena de inferencia profunda',
    }
  }
  if (state.visualState === 'approval_required') {
    return {
      eyebrow: 'ESPERANDO OPERADOR',
      value: 'ACCIÓN CRÍTICA PAUSADA',
      sub: 'Requiere Aprobar o Rechazar',
    }
  }
  if (state.visualState === 'error_fallback') {
    return {
      eyebrow: 'FALLO DE ENLACE',
      value: state.lastError?.code || 'RECONEXIÓN EN 2s...',
      sub: state.lastError?.fallbackModel ? `Fallback → ${state.lastError.fallbackModel}` : 'Ruta secundaria activa',
    }
  }
  if (state.visualState === 'read_file' || state.visualState === 'write_file') {
    return {
      eyebrow: state.visualState === 'read_file' ? 'fs-kernel // LEER' : 'fs-kernel // ESCRIBIR',
      value: state.files[0]?.path || '/core/neural_router.ts',
      sub: state.visualState === 'write_file' ? 'Diff confirmado: +12 / -3' : 'Haz de lectura entrante',
    }
  }
  if (state.visualState === 'read_mail') {
    return {
      eyebrow: 'COMMS // ESCANEO',
      value: state.emails[0]?.subject || 'Bandeja IMAP',
      sub: 'Prioridad ALTA resaltada',
    }
  }
  if (state.visualState === 'tool_call') {
    return {
      eyebrow: state.targetNodeId || 'web-oracle',
      value: 'EJECUTANDO TOOL',
      sub: `Latencia estimada · ${state.latencyMs} ms`,
    }
  }
  return {
    eyebrow: 'NÚCLEO SINÁPTICO',
    value: `${state.mcpNodes.length} NODOS EN ÓRBITA`,
    sub: 'Sin procesos bloqueantes',
  }
})

// Canvas 3D-proyectado liviano usado SOLO cuando estamos montados dentro de CSS3DRenderer (Modo Aura)
// para evitar un segundo contexto WebGL dentro de la pantalla 3D.
const auraCanvasRef = ref<HTMLCanvasElement | null>(null)
let rafId: number | null = null
let animT = 0

function startAuraCanvas() {
  const canvas = auraCanvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const coreNodes = Array.from({ length: 18 }, (_, i) => {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 18)
    const theta = Math.PI * (1 + Math.sqrt(5)) * i
    return {
      x: Math.sin(phi) * Math.cos(theta) * 44,
      y: Math.sin(phi) * Math.sin(theta) * 44,
      z: Math.cos(phi) * 44,
    }
  })

  const satellites = [
    { id: 'fs-kernel', label: 'FS-KERNEL', angle: 0, yOff: -34, dist: 156 },
    { id: 'comms-imap', label: 'COMMS', angle: 1.05, yOff: 26, dist: 162 },
    { id: 'web-oracle', label: 'WEB-ORACLE', angle: 2.1, yOff: -22, dist: 158 },
    { id: 'git-vault', label: 'GIT-VAULT', angle: 3.15, yOff: 30, dist: 154 },
    { id: 'sec-audit', label: 'SEC-AUDIT', angle: 4.2, yOff: -28, dist: 162 },
    { id: 'telemetry', label: 'TELEMETRÍA', angle: 5.25, yOff: 22, dist: 156 },
  ]

  const resize = () => {
    const parent = canvas.parentElement
    if (!parent) return
    const rect = parent.getBoundingClientRect()
    const w = Math.max(300, rect.width || 720)
    const h = Math.max(240, rect.height || 460)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  resize()

  const project = (x: number, y: number, z: number, cx: number, cy: number) => {
    const fov = 420
    const scale = fov / (fov + z)
    return { x: cx + x * scale, y: cy + y * scale, scale }
  }

  const draw = () => {
    rafId = window.requestAnimationFrame(draw)
    const w = canvas.clientWidth || 720
    const h = canvas.clientHeight || 460
    const cx = w / 2
    const cy = h / 2
    const st = state.visualState
    animT += st === 'idle' ? 0.009 : 0.024

    ctx.clearRect(0, 0, w, h)

    const fog = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.55)
    if (st === 'reasoning') {
      fog.addColorStop(0, 'rgba(227, 243, 255, 0.16)')
      fog.addColorStop(0.5, 'rgba(55, 126, 162, 0.06)')
    } else if (st === 'approval_required' || st === 'error_fallback') {
      fog.addColorStop(0, 'rgba(186, 26, 26, 0.16)')
      fog.addColorStop(0.5, 'rgba(226, 158, 33, 0.05)')
    } else {
      fog.addColorStop(0, 'rgba(55, 126, 162, 0.14)')
      fog.addColorStop(0.5, 'rgba(14, 22, 34, 0.05)')
    }
    fog.addColorStop(1, 'rgba(4, 7, 11, 0)')
    ctx.fillStyle = fog
    ctx.fillRect(0, 0, w, h)

    ctx.strokeStyle = st === 'approval_required' ? 'rgba(239, 68, 68, 0.5)' : 'rgba(55, 126, 162, 0.3)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(cx, cy, 165, 54, 0, 0, Math.PI * 2)
    ctx.stroke()

    const projCore = coreNodes.map((n) => {
      const rx = n.x * Math.cos(animT) - n.z * Math.sin(animT)
      const rz = n.x * Math.sin(animT) + n.z * Math.cos(animT)
      return project(rx, n.y, rz, cx, cy)
    })

    for (let i = 0; i < projCore.length; i += 1) {
      for (let j = i + 1; j < projCore.length; j += 1) {
        const dx = projCore[i].x - projCore[j].x
        const dy = projCore[i].y - projCore[j].y
        if (dx * dx + dy * dy < 2400) {
          const cascade = st === 'reasoning' && (i + Math.floor(animT * 14)) % 4 === 0
          ctx.strokeStyle = cascade ? 'rgba(227, 243, 255, 0.9)' : 'rgba(140, 207, 246, 0.28)'
          ctx.lineWidth = cascade ? 1.6 : 0.85
          ctx.beginPath()
          ctx.moveTo(projCore[i].x, projCore[i].y)
          ctx.lineTo(projCore[j].x, projCore[j].y)
          ctx.stroke()
        }
      }
    }

    projCore.forEach((p, idx) => {
      const pulse = 0.7 + 0.3 * Math.sin(animT * 3 + idx)
      ctx.fillStyle = st === 'reasoning' ? 'rgba(227, 243, 255, 0.95)' : `rgba(140, 207, 246, ${pulse})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, 2.5 * p.scale, 0, Math.PI * 2)
      ctx.fill()
    })

    satellites.forEach((sat) => {
      const ang = sat.angle + animT * 0.32
      const p = project(Math.cos(ang) * sat.dist, sat.yOff, Math.sin(ang) * sat.dist, cx, cy)
      const isTarget = sat.id === state.targetNodeId

      ctx.strokeStyle = isTarget
        ? st === 'error_fallback' || st === 'approval_required'
          ? 'rgba(255, 180, 171, 0.9)'
          : 'rgba(255, 186, 72, 0.9)'
        : 'rgba(55, 126, 162, 0.35)'
      ctx.lineWidth = isTarget ? 2 : 1
      ctx.setLineDash(st === 'error_fallback' && isTarget ? [5, 5] : [])
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
      ctx.setLineDash([])

      if (isTarget && st !== 'error_fallback' && st !== 'approval_required') {
        const prog = st === 'read_file' || st === 'read_mail' ? 1 - ((animT * 1.4) % 1) : (animT * 1.4) % 1
        const px = cx + (p.x - cx) * prog
        const py = cy + (p.y - cy) * prog
        ctx.fillStyle = st === 'read_file' ? '#8CCFF6' : '#FFBA48'
        if (st === 'write_file') {
          ctx.fillRect(px - 4, py - 4, 8, 8)
        } else {
          ctx.beginPath()
          ctx.arc(px, py, 4.5, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      if (isTarget) {
        ctx.strokeStyle = st === 'error_fallback' ? '#FFB4AB' : '#FFBA48'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(p.x, p.y, 14 + Math.sin(animT * 6) * 3, 0, Math.PI * 2)
        ctx.stroke()
      }

      ctx.fillStyle = isTarget ? (st === 'error_fallback' ? '#BA1A1A' : '#FFBA48') : '#0E1622'
      ctx.strokeStyle = isTarget ? '#FFEEDB' : '#8CCFF6'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(p.x, p.y, 7 * p.scale, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      ctx.font = '700 10px "Space Mono", monospace'
      ctx.fillStyle = isTarget ? '#FFBA48' : '#94A3B8'
      ctx.textAlign = 'center'
      ctx.fillText(sat.label, p.x, p.y + 18)
    })
  }

  rafId = window.requestAnimationFrame(draw)
}

function stopAuraCanvas() {
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
}

onMounted(() => {
  if (props.insideAura) startAuraCanvas()
})

watch(
  () => props.insideAura,
  (val) => {
    stopAuraCanvas()
    if (val) startAuraCanvas()
  }
)

onUnmounted(stopAuraCanvas)
</script>

<template>
  <main class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-10 gap-gutter-sm animate-batnet-enter">
    <!-- Columna Izquierda (20%) -->
    <aside
      class="lg:col-span-2 min-h-0 flex flex-col gap-gutter-sm transition-opacity duration-panel-focus ease-panel-focus"
      :class="[sideOpacityClass, insideAura ? '' : 'console-tilt-left']"
    >
      <McpNodesPanel
        :nodes="state.mcpNodes"
        :healthy-count="healthyMcpCount"
        :latency-ms="state.latencyMs"
        :target-node-id="state.targetNodeId"
        :highlighted="state.focusPanel === 'mcp'"
      />
      <FilesIoPanel
        :files="state.files"
        :highlighted="state.focusPanel === 'files'"
      />
    </aside>

    <!-- Monitor Central (60%) -->
    <section class="lg:col-span-6 min-h-0 bg-surface-container-lowest border border-outline chamfer-panel flex flex-col relative overflow-hidden">
      <!-- Selector de depuración de los 8 estados -->
      <div class="shrink-0 z-10 bg-surface-container-low/95 border-b border-outline-variant px-gutter-md py-gutter-xs flex flex-wrap items-center justify-between gap-gutter-xs">
        <span class="font-label text-label-sm text-on-surface uppercase">ESTADO 3D:</span>
        <div class="flex flex-wrap items-center gap-gutter-xs" role="tablist" aria-label="Simulador de estados 3D">
          <button
            v-for="btn in STATE_BUTTONS"
            :key="btn.id"
            type="button"
            class="px-gutter-sm py-0.5 rounded-sm border font-label text-label-sm uppercase cursor-pointer transition-colors"
            :class="
              state.visualState === btn.id
                ? 'border-primary bg-primary text-on-primary'
                : 'border-outline bg-surface-container text-on-surface-variant hover:text-primary'
            "
            @click="triggerDebugState(btn.id)"
          >
            {{ btn.label }}
          </button>
        </div>
      </div>

      <!-- Escena 3D (WebGL en Modo Estándar, Canvas proyectado en Modo Aura) -->
      <div class="flex-1 min-h-0 relative bg-surface">
        <canvas v-if="insideAura" ref="auraCanvasRef" class="w-full h-full block" />
        <NeuralCoreScene
          v-else
          :visual-state="state.visualState"
          :target-node-id="state.targetNodeId"
        />

        <!-- HUD Superior Izquierdo -->
        <div class="pointer-events-none absolute top-gutter-md left-gutter-md max-w-xs bg-surface-container-low/90 border border-outline chamfer-sm px-gutter-md py-gutter-sm flex flex-col gap-gutter-xs">
          <div class="flex items-center gap-gutter-xs">
            <span class="w-2 h-2 rounded-full" :class="hudDotClass" />
            <span class="font-label text-label-lg text-primary uppercase">{{ state.stateLabel }}</span>
          </div>
          <p class="font-body text-body-sm text-on-surface">
            {{ state.stateDescription }}
          </p>
        </div>

        <!-- HUD Superior Derecho -->
        <div class="pointer-events-none hidden sm:flex absolute top-gutter-md right-gutter-md bg-surface-container-low/90 border border-outline chamfer-sm px-gutter-md py-gutter-sm flex-col gap-gutter-xs min-w-[200px] max-w-[250px]">
          <span class="font-label text-label-sm text-on-surface-variant uppercase">
            {{ hudRightCard.eyebrow }}
          </span>
          <span class="font-label text-label-lg text-primary tabular-nums truncate">
            {{ hudRightCard.value }}
          </span>
          <span class="font-body text-body-sm text-on-surface truncate">
            {{ hudRightCard.sub }}
          </span>
        </div>

        <!-- Barra de escaneo sutil en estados activos (Modo Estándar) -->
        <div
          v-if="!insideAura && isBusy"
          class="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-outline-variant/40"
        >
          <div class="h-full w-1/3 bg-primary/80 animate-scan-bar" />
        </div>

        <!-- Última respuesta del asistente compacta (bottom strip) -->
        <div
          v-if="state.messages.length > 0"
          class="pointer-events-none hidden md:flex absolute bottom-gutter-sm inset-x-gutter-md bg-surface-container-low/85 border border-outline-variant rounded-sm px-gutter-md py-gutter-xs items-center gap-gutter-sm"
        >
          <span class="font-label text-label-sm text-secondary uppercase shrink-0">
            {{ state.messages[state.messages.length - 1].role === 'assistant' ? 'BATNET:' : 'ORDEN:' }}
          </span>
          <span class="font-mono text-body-sm text-on-surface truncate">
            {{ state.messages[state.messages.length - 1].content }}
          </span>
        </div>

        <!-- Modal de Aprobación Humana -->
        <ApprovalModal
          :approval="state.pendingApproval"
          @respond="(d) => respondApproval(d)"
        />
      </div>

      <!-- Barra de comandos + voz -->
      <CommandBar
        :busy="isBusy"
        @submit="(p) => submitCommand(p, 'tactical')"
        @cancel="cancelCommand"
        @toggle-voice="emit('toggle-voice')"
      />
    </section>

    <!-- Columna Derecha (20%) -->
    <aside
      class="lg:col-span-2 min-h-0 flex flex-col gap-gutter-sm transition-opacity duration-panel-focus ease-panel-focus"
      :class="[sideOpacityClass, insideAura ? '' : 'console-tilt-right']"
    >
      <CommsMailPanel
        :emails="state.emails"
        :highlighted-id="state.highlightedMailId"
        :highlighted="state.focusPanel === 'comms'"
      />
      <TelemetryPanel
        :series="state.telemetrySeries"
        :tokens-per-sec="state.tokensPerSec"
        :logs="state.logs"
        :highlighted="state.focusPanel === 'telemetry'"
      />
    </aside>
  </main>
</template>
