import { OpenAIModel } from '@strands-agents/sdk/models/openai'
import type { ModelOption } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'

export const OPENROUTER_MODELS: ModelOption[] = [
  {
    id: 'deepseek/deepseek-r1',
    name: 'DeepSeek-R1 // OpenRouter',
    provider: 'OpenRouter',
    providerId: 'openrouter',
    isLocal: false,
    role: 'PRIMARIO',
    description: 'Razonamiento profundo · Contexto 128K · Compatible con tools y caché',
    latencyMs: 118,
    pricePerMillionUsd: 0.55,
    contextWindow: '128K',
  },
  {
    id: 'deepseek/deepseek-chat',
    name: 'DeepSeek-V3 // OpenRouter',
    provider: 'OpenRouter',
    providerId: 'openrouter',
    isLocal: false,
    role: 'RÁPIDO',
    description: 'Ejecución veloz de herramientas MCP y Modo 💤 Utilitario',
    latencyMs: 74,
    pricePerMillionUsd: 0.27,
    contextWindow: '128K',
  },
  {
    id: 'anthropic/claude-3.7-sonnet',
    name: 'Claude 3.7 Sonnet // Fallback',
    provider: 'OpenRouter',
    providerId: 'openrouter',
    isLocal: false,
    role: 'FALLBACK',
    description: 'Ruta de respaldo automática ante timeouts o errores de proveedor',
    latencyMs: 146,
    pricePerMillionUsd: 3.0,
    contextWindow: '200K',
  },
]

export function createOpenRouterModel(modelId: string, env: AppEnv): OpenAIModel {
  if (!env.OPENROUTER_API_KEY) {
    throw new Error(
      'Falta OPENROUTER_API_KEY en backend/.env. Configúrala o selecciona un modelo local de Ollama.'
    )
  }

  return new OpenAIModel({
    api: 'chat',
    apiKey: env.OPENROUTER_API_KEY,
    modelId,
    clientConfig: {
      baseURL: env.OPENROUTER_BASE_URL,
      defaultHeaders: {
        'HTTP-Referer': env.OPENROUTER_SITE_URL,
        'X-Title': env.OPENROUTER_APP_NAME,
      },
    },
  })
}
