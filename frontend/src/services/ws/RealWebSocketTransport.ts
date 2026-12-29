import {
  createEnvelope,
  type ClientWsMessage,
  type ConnectionStatus,
  type ServerWsEvent,
  type TransportMode,
} from '../../types/batnet-ws'
import type { BatnetTransport, ServerEventListener, StatusListener } from './BatnetTransport'

export interface RealWebSocketOptions {
  url: string
  sessionId: string
  heartbeatMs?: number
  maxReconnectDelayMs?: number
}

/**
 * Cliente WebSocket nativo con reconexión exponencial y heartbeat
 * para conectarse al futuro backend real (Strands Agents + OpenRouter + MCP).
 */
export class RealWebSocketTransport implements BatnetTransport {
  readonly mode: TransportMode = 'live'
  private _status: ConnectionStatus = 'disconnected'
  private socket: WebSocket | null = null
  private eventListeners = new Set<ServerEventListener>()
  private statusListeners = new Set<StatusListener>()
  private reconnectTimer: number | null = null
  private heartbeatTimer: number | null = null
  private reconnectAttempt = 0
  private manuallyClosed = false
  private readonly url: string
  private readonly sessionId: string
  private readonly heartbeatMs: number
  private readonly maxReconnectDelayMs: number

  constructor(options: RealWebSocketOptions) {
    this.url = options.url
    this.sessionId = options.sessionId
    this.heartbeatMs = options.heartbeatMs ?? 20000
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 15000
  }

  get status(): ConnectionStatus {
    return this._status
  }

  async connect(): Promise<void> {
    this.manuallyClosed = false
    this.clearReconnectTimer()
    this.openSocket()
  }

  disconnect(): void {
    this.manuallyClosed = true
    this.clearReconnectTimer()
    this.clearHeartbeat()
    if (this.socket) {
      this.socket.close(1000, 'Cierre solicitado por el cliente')
      this.socket = null
    }
    this.setStatus('disconnected')
  }

  send(message: ClientWsMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      console.warn('[BATNET WS] No conectado; mensaje descartado:', message.type)
      return
    }
    this.socket.send(JSON.stringify(message))
  }

  onEvent(listener: ServerEventListener): () => void {
    this.eventListeners.add(listener)
    return () => this.eventListeners.delete(listener)
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener)
    return () => this.statusListeners.delete(listener)
  }

  private openSocket(): void {
    this.setStatus(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting')

    try {
      const ws = new WebSocket(this.url)
      this.socket = ws

      ws.addEventListener('open', () => {
        this.reconnectAttempt = 0
        this.setStatus('connected')
        this.startHeartbeat()
        this.send(
          createEnvelope('session.init', this.sessionId, {
            client: 'batnet-vue3-ui',
            version: '1.0.0',
            mode: 'tactical',
          })
        )
      })

      ws.addEventListener('message', (msgEvent) => {
        try {
          const parsed = JSON.parse(String(msgEvent.data)) as ServerWsEvent
          this.emitEvent(parsed)
        } catch (err) {
          console.error('[BATNET WS] Error al decodificar evento:', err)
        }
      })

      ws.addEventListener('error', () => {
        this.setStatus('error')
      })

      ws.addEventListener('close', () => {
        this.clearHeartbeat()
        this.socket = null
        if (!this.manuallyClosed) {
          this.scheduleReconnect()
        } else {
          this.setStatus('disconnected')
        }
      })
    } catch {
      this.setStatus('error')
      if (!this.manuallyClosed) {
        this.scheduleReconnect()
      }
    }
  }

  private startHeartbeat(): void {
    this.clearHeartbeat()
    this.heartbeatTimer = window.setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.send(createEnvelope('session.ping', this.sessionId, { sentAt: Date.now() }))
      }
    }, this.heartbeatMs)
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer()
    const base = Math.min(1000 * 2 ** this.reconnectAttempt, this.maxReconnectDelayMs)
    const jitter = Math.floor(Math.random() * 400)
    const delay = base + jitter
    this.reconnectAttempt += 1
    this.setStatus('reconnecting')

    this.reconnectTimer = window.setTimeout(() => {
      if (!this.manuallyClosed) {
        this.openSocket()
      }
    }, delay)
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private emitEvent(event: ServerWsEvent): void {
    for (const listener of this.eventListeners) {
      listener(event)
    }
  }

  private setStatus(status: ConnectionStatus): void {
    this._status = status
    for (const listener of this.statusListeners) {
      listener(status)
    }
  }
}
