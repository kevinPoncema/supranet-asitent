import { OpenAIModel } from '@strands-agents/sdk/models/openai'
import type { BillingSnapshot, ModelOption } from '../contracts/batnet-ws.js'
import type { AppEnv } from '../config/env.js'

interface OpenRouterModelsResponse {
  data?: Array<{
    id: string
    name?: string
    description?: string
    context_length?: number
    pricing?: {
      prompt?: string
      completion?: string
    }
  }>
}

interface OpenRouterKeyResponse {
  data?: {
    label?: string
    limit?: number | null
    limit_remaining?: number | null
    usage?: number
    usage_daily?: number
    usage_weekly?: number
    usage_monthly?: number
    is_free_tier?: boolean
  }
}

interface OpenRouterCreditsResponse {
  data?: {
    total_credits?: number
    total_usage?: number
  }
}

const FEATURED_PREFIXES = [
  'deepseek/',
  'anthropic/claude-',
  'openai/gpt-',
  'google/gemini-',
  'qwen/',
  'meta-llama/',
]

function formatContextWindow(tokens?: number): string {
  if (!tokens || !Number.isFinite(tokens)) return '—'
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`
  return `${Math.round(tokens / 1000)}K`
}

function toPerMillion(perTokenStr?: string): number | null {
  if (!perTokenStr) return null
  const val = Number(perTokenStr)
  if (!Number.isFinite(val) || val < 0) return null
  return Number((val * 1_000_000).toFixed(4))
}

function authHeaders(env: AppEnv): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (env.OPENROUTER_API_KEY) {
    headers.Authorization = `Bearer ${env.OPENROUTER_API_KEY}`
  }
  if (env.OPENROUTER_SITE_URL) headers['HTTP-Referer'] = env.OPENROUTER_SITE_URL
  if (env.OPENROUTER_APP_NAME) headers['X-Title'] = env.OPENROUTER_APP_NAME
  return headers
}

/**
 * Obtiene el catálogo real de modelos y precios directamente de la API de OpenRouter.
 * Si no hay red o falla la API, devuelve un arreglo vacío (sin precios inventados).
 */
export async function fetchOpenRouterModels(
  env: AppEnv,
  timeoutMs = 5000
): Promise<{ models: ModelOption[]; error?: string }> {
  try {
    const res = await fetch(`${env.OPENROUTER_BASE_URL}/models`, {
      headers: authHeaders(env),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) {
      return { models: [], error: `OpenRouter /models HTTP ${res.status}` }
    }

    const body = (await res.json()) as OpenRouterModelsResponse
    const rawList = body.data ?? []

    // Priorizar el modelo por defecto, el de respaldo y familias principales
    const preferredOrder = new Map<string, number>([
      [env.OPENROUTER_DEFAULT_MODEL, 0],
      [env.OPENROUTER_FALLBACK_MODEL, 1],
    ])

    const sorted = rawList
      .filter((m) => m.id)
      .sort((a, b) => {
        const pa = preferredOrder.get(a.id)
        const pb = preferredOrder.get(b.id)
        if (pa !== undefined || pb !== undefined) return (pa ?? 99) - (pb ?? 99)
        const fa = FEATURED_PREFIXES.some((p) => a.id.startsWith(p)) ? 0 : 1
        const fb = FEATURED_PREFIXES.some((p) => b.id.startsWith(p)) ? 0 : 1
        if (fa !== fb) return fa - fb
        return a.id.localeCompare(b.id)
      })
      .slice(0, 60)

    const models: ModelOption[] = sorted.map((m) => {
      const promptPrice = toPerMillion(m.pricing?.prompt)
      const completionPrice = toPerMillion(m.pricing?.completion)
      const role: ModelOption['role'] =
        m.id === env.OPENROUTER_DEFAULT_MODEL
          ? 'PRIMARIO'
          : m.id === env.OPENROUTER_FALLBACK_MODEL
            ? 'FALLBACK'
            : 'OPENROUTER'

      return {
        id: m.id,
        name: m.name || m.id,
        provider: 'OpenRouter',
        providerId: 'openrouter',
        isLocal: false,
        role,
        description: (m.description || `Modelo vía OpenRouter (${m.id})`).slice(0, 140),
        latencyMs: null,
        pricePerMillionUsd: promptPrice,
        completionPricePerMillionUsd: completionPrice,
        contextWindow: formatContextWindow(m.context_length),
      }
    })

    return { models }
  } catch (err) {
    return {
      models: [],
      error: err instanceof Error ? err.message : 'No se pudo consultar /models en OpenRouter',
    }
  }
}

/**
 * Consulta créditos y gasto real en OpenRouter (`/credits` y `/key`).
 * Nunca inventa saldos ni límites si la clave no está configurada o la API falla.
 */
export async function fetchOpenRouterBilling(env: AppEnv, timeoutMs = 5000): Promise<BillingSnapshot> {
  const updatedAt = new Date().toISOString()

  if (!env.OPENROUTER_API_KEY) {
    return {
      source: 'unavailable',
      balanceUsd: null,
      totalCreditsUsd: null,
      totalUsageUsd: null,
      monthlySpendUsd: null,
      dailySpendUsd: null,
      monthlyLimitUsd: null,
      autoReloadUsd: null,
      cacheSavingsUsd: null,
      error: 'OPENROUTER_API_KEY no configurada en backend/.env',
      updatedAt,
      breakdown: [],
      dailyUsd: [],
    }
  }

  const headers = authHeaders(env)
  const [creditsRes, keyRes] = await Promise.allSettled([
    fetch(`${env.OPENROUTER_BASE_URL}/credits`, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    }),
    fetch(`${env.OPENROUTER_BASE_URL}/key`, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    }),
  ])

  let totalCredits: number | null = null
  let totalUsage: number | null = null
  let monthlySpend: number | null = null
  let dailySpend: number | null = null
  let monthlyLimit: number | null = null
  let limitRemaining: number | null = null
  const errors: string[] = []

  if (creditsRes.status === 'fulfilled') {
    if (creditsRes.value.ok) {
      const json = (await creditsRes.value.json()) as OpenRouterCreditsResponse
      if (typeof json.data?.total_credits === 'number') totalCredits = json.data.total_credits
      if (typeof json.data?.total_usage === 'number') totalUsage = json.data.total_usage
    } else {
      errors.push(`/credits HTTP ${creditsRes.value.status}`)
    }
  } else {
    errors.push('Error consultando /credits')
  }

  if (keyRes.status === 'fulfilled') {
    if (keyRes.value.ok) {
      const json = (await keyRes.value.json()) as OpenRouterKeyResponse
      if (typeof json.data?.usage_monthly === 'number') monthlySpend = json.data.usage_monthly
      if (typeof json.data?.usage_daily === 'number') dailySpend = json.data.usage_daily
      if (typeof json.data?.usage === 'number' && totalUsage === null) totalUsage = json.data.usage
      if (typeof json.data?.limit === 'number') monthlyLimit = json.data.limit
      if (typeof json.data?.limit_remaining === 'number') limitRemaining = json.data.limit_remaining
    } else {
      errors.push(`/key HTTP ${keyRes.value.status}`)
    }
  } else {
    errors.push('Error consultando /key')
  }

  const computedBalance =
    totalCredits !== null && totalUsage !== null
      ? Number(Math.max(0, totalCredits - totalUsage).toFixed(4))
      : limitRemaining !== null
        ? Number(Math.max(0, limitRemaining).toFixed(4))
        : null

  const hasAnyRealData =
    computedBalance !== null || monthlySpend !== null || dailySpend !== null || totalUsage !== null

  return {
    source: hasAnyRealData ? 'openrouter' : 'unavailable',
    balanceUsd: computedBalance,
    totalCreditsUsd: totalCredits,
    totalUsageUsd: totalUsage,
    monthlySpendUsd: monthlySpend,
    dailySpendUsd: dailySpend,
    monthlyLimitUsd: monthlyLimit,
    autoReloadUsd: null,
    cacheSavingsUsd: null,
    ...(errors.length > 0 && !hasAnyRealData ? { error: errors.join(' · ') } : {}),
    updatedAt,
    breakdown: [],
    dailyUsd:
      dailySpend !== null
        ? [{ day: 'Hoy', amount: Number(dailySpend.toFixed(4)) }]
        : [],
  }
}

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
