<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { mountNeuralCoreScene, type NeuralCoreSceneHandle } from '../engine3d/buildNeuralCore'
import type { AgentVisualState } from '../types/batnet-ws'

const props = defineProps<{
  visualState: AgentVisualState
  targetNodeId: string | null
}>()

const hostRef = ref<HTMLElement | null>(null)
let handle: NeuralCoreSceneHandle | null = null

onMounted(() => {
  if (!hostRef.value) return
  handle = mountNeuralCoreScene(hostRef.value)
  handle.update(props.visualState, props.targetNodeId)
})

watch(
  () => [props.visualState, props.targetNodeId] as const,
  ([nextState, nextNode]) => {
    handle?.update(nextState, nextNode)
  }
)

onUnmounted(() => {
  handle?.dispose()
  handle = null
})
</script>

<template>
  <div ref="hostRef" class="w-full h-full relative" aria-label="Escena 3D del núcleo neuronal BATNET" />
</template>
