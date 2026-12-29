import type { BatnetTransport } from './BatnetTransport'
import { MockWebSocketTransport } from './MockWebSocketTransport'
import { RealWebSocketTransport } from './RealWebSocketTransport'

/**
 * Fábrica de transporte según variables de entorno de Vite.
 * VITE_USE_MOCK_WS=true (por defecto) -> simulador local sin backend externo.
 * VITE_USE_MOCK_WS=false -> WebSocket real hacia VITE_WS_URL.
 */
export function createBatnetTransport(): BatnetTransport {
  const useMock = String(import.meta.env.VITE_USE_MOCK_WS ?? 'true').toLowerCase() !== 'false'
  if (useMock) {
    return new MockWebSocketTransport()
  }

  const wsUrl = String(import.meta.env.VITE_WS_URL || 'ws://localhost:3000/ws/batnet')
  return new RealWebSocketTransport({
    url: wsUrl,
    sessionId: `live-${Date.now()}`,
  })
}
