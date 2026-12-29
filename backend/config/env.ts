import 'dotenv/config'
import path from 'node:path'
import { z } from 'zod'

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  WS_HOST: z.string().min(1).default('127.0.0.1'),
  WS_PATH: z.string().startsWith('/').default('/ws/batnet'),

  OPENROUTER_API_KEY: z.string().default(''),
  OPENROUTER_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  OPENROUTER_DEFAULT_MODEL: z.string().min(1).default('deepseek/deepseek-r1'),
  OPENROUTER_FALLBACK_MODEL: z.string().min(1).default('anthropic/claude-3.7-sonnet'),
  OPENROUTER_SITE_URL: z.string().default('http://localhost:5173'),
  OPENROUTER_APP_NAME: z.string().default('BATNET-Neural-Core'),

  OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().min(300).max(15000).default(1500),
  OLLAMA_POLL_INTERVAL_MS: z.coerce.number().int().min(2000).default(15000),

  WORKSPACE_ROOT: z.string().default('..'),
  DATA_DIR: z.string().default('./data'),
  LOGS_DIR: z.string().default('./logs'),
  DB_PATH: z.string().default('./data/batnet.sqlite'),

  APPROVAL_TIMEOUT_MS: z.coerce.number().int().min(5000).default(180000),
  COMMAND_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),

  WEB_SEARCH_API_KEY: z.string().default(''),
  WEB_SEARCH_PROVIDER: z.enum(['none', 'brave', 'tavily']).default('none'),

  BILLING_INITIAL_BALANCE_USD: z.coerce.number().nonnegative().default(42.8),
  BILLING_MONTHLY_LIMIT_USD: z.coerce.number().positive().default(100),
  BILLING_AUTO_RELOAD_USD: z.coerce.number().nonnegative().default(25),
})

export type AppEnv = z.infer<typeof envSchema> & {
  WORKSPACE_ROOT_ABS: string
  DATA_DIR_ABS: string
  LOGS_DIR_ABS: string
  DB_PATH_ABS: string
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n')
    throw new Error(`Configuración de entorno inválida:\n${details}`)
  }

  return {
    ...parsed.data,
    OLLAMA_BASE_URL: parsed.data.OLLAMA_BASE_URL.replace(/\/+$/, ''),
    WORKSPACE_ROOT_ABS: path.resolve(process.cwd(), parsed.data.WORKSPACE_ROOT),
    DATA_DIR_ABS: path.resolve(process.cwd(), parsed.data.DATA_DIR),
    LOGS_DIR_ABS: path.resolve(process.cwd(), parsed.data.LOGS_DIR),
    DB_PATH_ABS: path.resolve(process.cwd(), parsed.data.DB_PATH),
  }
}
