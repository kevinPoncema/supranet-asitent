import type {
  ClientWsMessage,
  ConnectionStatus,
  ServerWsEvent,
  TransportMode,
} from '../../types/batnet-ws'

export type ServerEventListener = (event: ServerWsEvent) => void
export type StatusListener = (status: ConnectionStatus) => void

/**
 * Interfaz común de transporte para desacoplar la UI de la fuente de datos.
 * Permite intercambiar MockWebSocketTransport y RealWebSocketTransport
 * sin modificar componentes ni composables.
 */
export interface BatnetTransport {
  readonly mode: TransportMode
  readonly status: ConnectionStatus
  connect(): Promise<void>
  disconnect(): void
  send(message: ClientWsMessage): void
  onEvent(listener: ServerEventListener): () => void
  onStatusChange(listener: StatusListener): () => void
}
