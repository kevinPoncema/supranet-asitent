import type { Model, BaseModelConfig } from '@strands-agents/sdk'
import type { ModelOption, OllamaStatus } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'
import { createOllamaModel, isOllamaModelId, probeOllama } from './ollama.js'
import { OPENROUTER_MODELS, createOpenRouterModel } from './openrouter.js'

/**
 * Servicio unificado de proveedores para el agente Strands.
 * Combina OpenRouter (API) y Ollama (local, autodetectado si está corriendo).
 */
export class ModelProviderService {
  private readonly env: AppEnv
  private ollamaStatus: OllamaStatus

  constructor(env: AppEnv) {
    this.env = env
    this.ollamaStatus = {
      available: false,
      baseUrl: env.OLLAMA_BASE_URL,
      models: [],
    }
  }

  getOllamaStatus(): OllamaStatus {
    return this.ollamaStatus
  }

  getAllModels(): ModelOption[] {
    return [...OPENROUTER_MODELS, ...this.ollamaStatus.models]
  }

  isLocalModel(modelId: string): boolean {
    return isOllamaModelId(modelId)
  }

  canRunModel(modelId: string): { ok: boolean; reason?: string } {
    if (isOllamaModelId(modelId)) {
      if (!this.ollamaStatus.available) {
        return {
          ok: false,
          reason: `Ollama no está corriendo en ${this.env.OLLAMA_BASE_URL}. Inícialo o selecciona un modelo de OpenRouter.`,
        }
      }
      return { ok: true }
    }
    if (!this.env.OPENROUTER_API_KEY) {
      return {
        ok: false,
        reason:
          'Falta OPENROUTER_API_KEY en backend/.env. Configúrala o inicia Ollama para usar modelos locales.',
      }
    }
    return { ok: true }
  }

  async refreshOllama(): Promise<{ ollama: OllamaStatus; models: ModelOption[] }> {
    this.ollamaStatus = await probeOllama(this.env.OLLAMA_BASE_URL, this.env.OLLAMA_TIMEOUT_MS)
    return { ollama: this.ollamaStatus, models: this.getAllModels() }
  }

  resolveModel(modelId: string): Model<BaseModelConfig> {
    if (isOllamaModelId(modelId)) {
      return createOllamaModel(modelId, this.env)
    }
    return createOpenRouterModel(modelId, this.env)
  }
}
