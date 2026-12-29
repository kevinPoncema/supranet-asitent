import { OpenAIModel } from '@strands-agents/sdk/models/openai'
import type { ModelOption, OllamaStatus } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'

export const OLLAMA_PREFIX = 'ollama/'

interface OllamaTagsResponse {
  models?: Array<{
    name?: string
    model?: string
    size?: number
    details?: {
      parameter_size?: string
      quantization_level?: string
      family?: string
    }
  }>
}

function formatBytes(bytes?: number): string | undefined {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return undefined
  const gb = bytes / 1024 ** 3
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`
}

export function isOllamaModelId(modelId: string): boolean {
  return modelId.startsWith(OLLAMA_PREFIX)
}

export function stripOllamaPrefix(modelId: string): string {
  return isOllamaModelId(modelId) ? modelId.slice(OLLAMA_PREFIX.length) : modelId
}

/**
 * Consulta si Ollama está corriendo localmente y transforma sus modelos instalados
 * al formato `ModelOption` consumido por la UI.
 */
export async function probeOllama(baseUrl: string, timeoutMs = 1500): Promise<OllamaStatus> {
  const checkedAt = new Date().toISOString()
  try {
    const res = await fetch(`${baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) {
      return {
        available: false,
        baseUrl,
        models: [],
        checkedAt,
        error: `HTTP ${res.status}`,
      }
    }

    const data = (await res.json()) as OllamaTagsResponse
    const models: ModelOption[] = (data.models ?? [])
      .map((entry): ModelOption | null => {
        const rawName = entry.name || entry.model
        if (!rawName) return null
        const paramSize = entry.details?.parameter_size
        const quant = entry.details?.quantization_level
        const sizeLabel = formatBytes(entry.size)
        const details = [entry.details?.family, paramSize, quant].filter(Boolean).join(' · ')

        return {
          id: `${OLLAMA_PREFIX}${rawName}`,
          name: rawName,
          provider: 'Ollama',
          providerId: 'ollama',
          isLocal: true,
          sizeLabel,
          role: 'LOCAL',
          description: details || 'Modelo local detectado en Ollama',
          latencyMs: 0,
          pricePerMillionUsd: 0,
          contextWindow: 'Local',
        }
      })
      .filter((m): m is ModelOption => m !== null)

    return {
      available: true,
      baseUrl,
      models,
      checkedAt,
    }
  } catch (err) {
    return {
      available: false,
      baseUrl,
      models: [],
      checkedAt,
      error: err instanceof Error ? err.message : 'Ollama no disponible',
    }
  }
}

/**
 * Crea una instancia Strands `OpenAIModel` apuntando al endpoint compatible con OpenAI
 * de Ollama (`/v1`). No requiere API key.
 */
export function createOllamaModel(modelId: string, env: AppEnv): OpenAIModel {
  return new OpenAIModel({
    api: 'chat',
    apiKey: 'ollama',
    modelId: stripOllamaPrefix(modelId),
    clientConfig: {
      baseURL: `${env.OLLAMA_BASE_URL}/v1`,
    },
  })
}
