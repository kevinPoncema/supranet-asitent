<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBatnetSocket } from './composables/useBatnetSocket'
import { useVoiceCommands } from './composables/useVoiceCommands'
import type { TacticalRouteName, UiExperienceMode } from './types/batnet-ws'
import QuickConfigModal from './components/QuickConfigModal.vue'
import SupercomputerScene from './components/SupercomputerScene.vue'
import TopBar from './components/TopBar.vue'
import VoiceHudPill from './components/VoiceHudPill.vue'
import CommandCenterView from './components/views/CommandCenterView.vue'
import TacticalWallView from './components/views/TacticalWallView.vue'
import UtilityChatView from './components/views/UtilityChatView.vue'

const route = useRoute()
const router = useRouter()
const showQuickConfig = ref(false)

const {
  state,
  activeModel,
  healthyMcpCount,
  initConnection,
  disposeConnection,
  submitCommand,
  cancelCommand,
  respondApproval,
  setExperienceMode,
  notifyUiModeChange,
} = useBatnetSocket()

const { startListening, registerHandlers } = useVoiceCommands()

const shortModelLabel = computed(() =>
  (activeModel.value?.name ?? state.activeModelId).replace(' // OpenRouter', '')
)

function navigateTo(target: TacticalRouteName) {
  if (target === 'utility') {
    handleChangeMode('utility')
    return
  }
  if (state.experienceMode === 'utility') {
    setExperienceMode('standard')
  }
  notifyUiModeChange(target)
  const path = target === 'command_center' ? '/centro-mando' : '/'
  if (route.path !== path) {
    void router.push(path)
  }
}

function handleChangeMode(mode: UiExperienceMode) {
  setExperienceMode(mode)
  if (mode === 'utility') {
    if (route.path !== '/utilitario') void router.push('/utilitario')
  } else {
    const nextRoute: TacticalRouteName =
      state.activeRoute === 'command_center' ? 'command_center' : 'tactical'
    notifyUiModeChange(nextRoute)
    const path = nextRoute === 'command_center' ? '/centro-mando' : '/'
    if (route.path !== path) void router.push(path)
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

watch(
  () => route.name,
  (name) => {
    if (name === 'utility') {
      if (state.experienceMode !== 'utility') setExperienceMode('utility')
    } else if (name === 'command_center') {
      if (state.experienceMode === 'utility') setExperienceMode('standard')
      notifyUiModeChange('command_center')
    } else if (name === 'tactical') {
      if (state.experienceMode === 'utility') setExperienceMode('standard')
      notifyUiModeChange('tactical')
    }
  }
)

onMounted(() => {
  initConnection()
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
  disposeConnection()
})
</script>

<template>
  <!-- Overlay sutil de scanlines tácticas -->
  <div class="pointer-events-none fixed inset-0 z-40 scanlines" aria-hidden="true" />

  <div class="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-surface text-on-surface p-gutter-sm gap-gutter-sm">
    <!-- Barra superior siempre visible -->
    <TopBar
      @change-mode="handleChangeMode"
      @navigate="navigateTo"
      @open-config="showQuickConfig = true"
    />

    <!-- MODO AURA: Súper computadora 3D completa con la UI real de Vue montada DENTRO de su pantalla -->
    <div v-if="state.experienceMode === 'aura'" class="flex-1 min-h-0 relative chamfer-panel border border-outline overflow-hidden">
      <SupercomputerScene
        :visual-state="state.visualState"
        :mcp-ok-count="healthyMcpCount"
        :mcp-total-count="state.mcpNodes.length"
        :model-name="shortModelLabel"
        :cache-status="state.cacheStatus"
        :cache-hit-rate="state.cacheHitRate"
        :latency-ms="state.latencyMs"
        :balance-usd="state.billing.balanceUsd ?? 0"
        :pulse-boost="state.pulseBoost"
      >
        <div class="w-full h-full flex flex-col bg-surface p-gutter-sm gap-gutter-sm overflow-hidden">
          <TopBar
            compact
            @change-mode="handleChangeMode"
            @navigate="navigateTo"
            @open-config="showQuickConfig = true"
          />
          <CommandCenterView v-if="state.activeRoute === 'command_center'" inside-aura />
          <TacticalWallView v-else inside-aura @toggle-voice="toggleVoice" />
        </div>
      </SupercomputerScene>
    </div>

    <!-- MODO ESTÁNDAR: UI completa con animaciones y escena WebGL del núcleo neuronal -->
    <template v-else-if="state.experienceMode === 'standard'">
      <CommandCenterView v-if="state.activeRoute === 'command_center'" />
      <TacticalWallView v-else @toggle-voice="toggleVoice" />
    </template>

    <!-- MODO 💤 UTILITARIO: Desmonta TODO el 3D (v-if) para ahorrar CPU/GPU -->
    <UtilityChatView v-else @toggle-voice="toggleVoice" />
  </div>

  <!-- Modal rápido accesible desde cualquier modo: Editor JSON de MCP y Directorio de Trabajo -->
  <QuickConfigModal :open="showQuickConfig" @close="showQuickConfig = false" />

  <!-- Indicador flotante de comandos de voz -->
  <VoiceHudPill />
</template>
