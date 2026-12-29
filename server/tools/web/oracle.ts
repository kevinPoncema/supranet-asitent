import { tool } from '@strands-agents/sdk'
import { z } from 'zod'
import type { BatnetTool } from '../types.js'

const MAX_RESPONSE_CHARS = 18_000

function isPrivateOrLocalUrl(rawUrl: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return true
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return true
  const host = parsed.hostname.toLowerCase()
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  )
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export const fetchUrlTool: BatnetTool = {
  name: 'fetch_url',
  mcpServer: 'web-oracle',
  category: 'web',
  risk: 'medium',
  description: 'Descarga y resume texto de una URL pública HTTP/HTTPS.',
  requiresApproval: false,
  build: () =>
    tool({
      name: 'fetch_url',
      description: 'Obtiene el contenido textual de una URL pública (bloquea hosts locales/privados por seguridad SSRF).',
      inputSchema: z.object({
        url: z.string().url().describe('URL pública http(s) a consultar.'),
      }),
      callback: async ({ url }, toolContext) => {
        if (isPrivateOrLocalUrl(url)) {
          throw new Error('Acceso bloqueado: no se permiten URLs locales o de red privada (protección SSRF).')
        }
        const res = await fetch(url, {
          headers: { 'User-Agent': 'BATNET-Neural-Core/1.0' },
          signal: toolContext?.cancelSignal ?? AbortSignal.timeout(12000),
        })
        const contentType = res.headers.get('content-type') || ''
        const text = await res.text()
        const cleaned = contentType.includes('html') ? stripHtml(text) : text
        return {
          ok: res.ok,
          status: res.status,
          url,
          contentType,
          content: cleaned.slice(0, MAX_RESPONSE_CHARS),
        }
      },
    }),
}

export const webSearchTool: BatnetTool = {
  name: 'web_search',
  mcpServer: 'web-oracle',
  category: 'web',
  risk: 'low',
  description: 'Búsqueda web usando Brave Search o Tavily si WEB_SEARCH_API_KEY está configurada.',
  requiresApproval: false,
  build: (ctx) =>
    tool({
      name: 'web_search',
      description: 'Realiza una búsqueda web si hay un proveedor configurado en el entorno del servidor.',
      inputSchema: z.object({
        query: z.string().min(2).describe('Consulta de búsqueda.'),
        limit: z.number().int().min(1).max(10).default(5),
      }),
      callback: async ({ query, limit }, toolContext) => {
        if (!ctx.webSearchApiKey || ctx.webSearchProvider === 'none') {
          return {
            ok: false,
            configured: false,
            message:
              'La búsqueda web no está configurada. Define WEB_SEARCH_PROVIDER (brave|tavily) y WEB_SEARCH_API_KEY en server/.env.',
          }
        }

        if (ctx.webSearchProvider === 'brave') {
          const endpoint = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`
          const res = await fetch(endpoint, {
            headers: { 'X-Subscription-Token': ctx.webSearchApiKey, Accept: 'application/json' },
            signal: toolContext?.cancelSignal ?? AbortSignal.timeout(10000),
          })
          const json = (await res.json()) as {
            web?: { results?: Array<{ title: string; url: string; description: string }> }
          }
          return {
            ok: res.ok,
            provider: 'brave',
            results: (json.web?.results ?? []).map((r) => ({
              title: r.title,
              url: r.url,
              snippet: r.description,
            })),
          }
        }

        const res = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: ctx.webSearchApiKey, query, max_results: limit }),
          signal: toolContext?.cancelSignal ?? AbortSignal.timeout(10000),
        })
        const json = (await res.json()) as {
          results?: Array<{ title: string; url: string; content: string }>
        }
        return {
          ok: res.ok,
          provider: 'tavily',
          results: (json.results ?? []).map((r) => ({
            title: r.title,
            url: r.url,
            snippet: r.content,
          })),
        }
      },
    }),
}
