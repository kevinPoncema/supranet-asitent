<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBatnetSocket } from './composables/useBatnetSocket'
import { useFloatingWindows } from './composables/useFloatingWindows'
import { useVoiceCommands } from './composables/useVoiceCommands'
import type { TacticalRouteName, UiExperienceMode } from './types/batnet-ws'
import FloatingWindow from './components/FloatingWindow.vue'
import QuickConfigModal from './components/QuickConfigModal.vue'
import TopBar from './components/TopBar.vue'
import VoiceHudPill from './components/VoiceHudPill.vue'
import FilesIoPanel from './components/panels/FilesIoPanel.vue'
import McpNodesPanel from './components/panels/McpNodesPanel.vue'
import TelemetryPanel from './components/panels/TelemetryPanel.vue'
import CommandCenterView from './components/views/CommandCenterView.vue'
import TacticalWallView from './components/views/TacticalWallView.vue'

const route = useRoute()
const router = useRouter()
const showQuickConfig = ref(false)

const {
  state,
  healthyMcpCount,
  initConnection,
  disposeConnection,
  submitCommand,
  cancelCommand,
  respondApproval,
  triggerDebugState,
  setExperienceMode,
  notifyUiModeChange,
} = useBatnetSocket()

const { markUnread, closeFocused } = useFloatingWindows()
const { startListening, registerHandlers } = useVoiceCommands()

function navigateTo(target: TacticalRouteName) {
  const nextRoute: TacticalRouteName = target === 'command_center' ? 'command_center' : 'tactical'
  notifyUiModeChange(nextRoute)
  const path = nextRoute === 'command_center' ? '/centro-mando' : '/'
  if (route.path !== path) {
    void router.push(path)
  }
}

function handleChangeMode(mode: UiExperienceMode) {
  setExperienceMode(mode === 'aura' ? 'aura' : 'standard')
  if (route.path === '/utilitario') {
    void router.push('/')
  }
}

function toggleVoice() {
  startListening({
    onCommandText: (text) => submitCommand(text),
    onSwitchMode: (mode) => handleChangeMode(mode),
    onNavigate: (target) => navigateTo(target),
    onCancel: () => cancelCommand(),
    onApprove: () => respondApproval('approve'),
    onReject: () => respondApproval('reject'),
  })
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (showQuickConfig.value) {
      showQuickConfig.value = false
    } else {
      closeFocused()
    }
  }
}

// Indicadores sutiles de actividad nueva mientras una ventana flotante está cerrada
watch(
  () => state.files.length,
  (next, prev) => {
    if (prev > 0 && next > prev) markUnread('files')
  }
)
watch(
  () => state.logs[0]?.id,
  () => {
    if (state.logs[0]?.level === 'ERROR') markUnread('telemetry')
  }
)
watch(
  () => state.mcpValidation?.message,
  (msg) => {
    if (msg) markUnread('mcp')
  }
)

watch(
  () => route.name,
  (name) => {
    if (name === 'command_center') {
      notifyUiModeChange('command_center')
    } else {
      notifyUiModeChange('tactical')
    }
  }
)

onMounted(() => {
  initConnection()
  window.addEventListener('keydown', onKeyDown)
  registerHandlers({
    onCommandText: (text) => submitCommand(text),
    onSwitchMode: (mode) => handleChangeMode(mode),
    onNavigate: (target) => navigateTo(target),
    onCancel: () => cancelCommand(),
    onApprove: () => respondApproval('approve'),
    onReject: () => respondApproval('reject'),
  })
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
  disposeConnection()
})
</script>

<template>
  <!-- Overlay sutil de scanlines tácticas -->
  <div class="pointer-events-none fixed inset-0 z-40 scanlines" aria-hidden="true" />

  <div class="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-surface text-on-surface p-gutter-sm gap-gutter-sm">
    <!-- Barra superior fina con acceso a ventanas flotantes -->
    <TopBar
      @change-mode="handleChangeMode"
      @navigate="navigateTo"
      @open-config="showQuickConfig = true"
    />

    <!-- Vistas principales -->
    <CommandCenterView v-if="state.activeRoute === 'command_center'" />
    <TacticalWallView
      v-else
      :show3d="state.experienceMode === 'aura'"
      @toggle-voice="toggleVoice"
    />
  </div>

  <!-- Ventanas flotantes movibles, redimensionables y NO bloqueantes -->
  <FloatingWindow window-id="telemetry">
    <TelemetryPanel
      :series="state.telemetrySeries"
      :tokens-per-sec="state.tokensPerSec"
      :logs="state.logs"
      :visual-state="state.visualState"
      @trigger-state="triggerDebugState"
    />
  </FloatingWindow>

  <FloatingWindow window-id="mcp">
    <McpNodesPanel
      :nodes="state.mcpNodes"
      :healthy-count="healthyMcpCount"
      :latency-ms="state.latencyMs"
      :target-node-id="state.targetNodeId"
      :highlighted="state.focusPanel === 'mcp'"
    />
  </FloatingWindow>

  <FloatingWindow window-id="files">
    <FilesIoPanel
      :files="state.files"
      :highlighted="state.focusPanel === 'files'"
    />
  </FloatingWindow>

  <!-- Modal rápido Editor JSON de MCP y Directorio de Trabajo -->
  <QuickConfigModal :open="showQuickConfig" @close="showQuickConfig = false" />

  <!-- Indicador flotante de comandos de voz -->
  <VoiceHudPill />
</template>
