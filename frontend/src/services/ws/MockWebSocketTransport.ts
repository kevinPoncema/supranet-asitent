import {
  createEnvelope,
  type AgentSnapshot,
  type AgentVisualState,
  type BillingSnapshot,
  type ClientWsMessage,
  type ConnectionStatus,
  type FileActivityItem,
  type FocusPanel,
  type MailItem,
  type McpNodeStatus,
  type McpServerConfig,
  type ModelOption,
  type PendingApproval,
  type ServerWsEvent,
  type TransportMode,
} from '../../types/batnet-ws'
import type { BatnetTransport, ServerEventListener, StatusListener } from './BatnetTransport'

const STATE_META: Record<
  AgentVisualState,
  { label: string; description: string; focusPanel: FocusPanel; defaultNode: string | null }
> = {
  idle: {
    label: 'REPOSO (IDLE)',
    description: 'Rotación orbital lenta en azul acero. Paneles laterales atenuados al 65% de opacidad.',
    focusPanel: null,
    defaultNode: null,
  },
  reasoning: {
    label: 'RAZONAMIENTO (REASONING)',
    description: 'Sinapsis internas en cascada dentro del núcleo con bloom blanco frío y conteo en vivo.',
    focusPanel: 'telemetry',
    defaultNode: null,
  },
  tool_call: {
    label: 'HERRAMIENTA (TOOL_CALL)',
    description: 'Pulso luminoso del núcleo al nodo satélite con anillo radial girando.',
    focusPanel: 'mcp',
    defaultNode: 'web-oracle',
  },
  read_file: {
    label: 'LECTURA I/O (READ_FILE)',
    description: 'Haz de datos entrante hacia el núcleo con barrido cilíndrico sobre fs-kernel.',
    focusPanel: 'files',
    defaultNode: 'fs-kernel',
  },
  write_file: {
    label: 'ESCRITURA I/O (WRITE_FILE)',
    description: 'Pulso saliente de bloques ordenados y destello ámbar al confirmar guardado.',
    focusPanel: 'files',
    defaultNode: 'fs-kernel',
  },
  read_mail: {
    label: 'CORREO (READ_MAIL)',
    description: 'Interceptación de láminas translúcidas desde COMMS con escaneo forense vertical.',
    focusPanel: 'comms',
    defaultNode: 'comms-imap',
  },
  approval_required: {
    label: 'APROBACIÓN HUMANA',
    description: 'Pausa visual obligatoria con anillo de alerta ámbar/rojo y modal táctico.',
    focusPanel: 'mcp',
    defaultNode: 'sec-audit',
  },
  error_fallback: {
    label: 'ERROR / FALLBACK',
    description: 'Arista en rojo parpadeante, dispersión de partículas y aviso de reconexión.',
    focusPanel: 'telemetry',
    defaultNode: 'sec-audit',
  },
}

const DEFAULT_MODELS: ModelOption[] = [
  {
    id: 'deepseek/deepseek-r1',
    name: 'DeepSeek-R1 // OpenRouter',
    provider: 'OpenRouter',
    role: 'PRIMARIO',
    description: 'Razonamiento profundo · Contexto 128K · Caché de prompt activo',
    latencyMs: 118,
    pricePerMillionUsd: 0.55,
    contextWindow: '128K',
  },
  {
    id: 'deepseek/deepseek-chat',
    name: 'DeepSeek-V3 // OpenRouter',
    provider: 'OpenRouter',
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
    role: 'FALLBACK',
    description: 'Ruta de respaldo automática ante timeouts o errores de proveedor',
    latencyMs: 146,
    pricePerMillionUsd: 3.0,
    contextWindow: '200K',
  },
]

const INITIAL_MCP_NODES: McpNodeStatus[] = [
  {
    id: 'fs-kernel',
    label: 'fs-kernel',
    transport: 'stdio',
    status: 'ok',
    latencyMs: 11,
    description: 'Sistema de archivos local con control de parches',
    config: {
      transport: 'stdio',
      command: 'batnet-mcp-fs',
      args: ['--root', '/workspace/batnet'],
      root: '/workspace/batnet',
      timeoutMs: 3500,
      enabled: true,
    },
  },
  {
    id: 'comms-imap',
    label: 'comms-imap',
    transport: 'sse',
    status: 'ok',
    latencyMs: 28,
    description: 'Buzón IMAP en modo solo lectura segura',
    config: {
      transport: 'sse',
      url: 'https://comms.batnet.local/sse',
      readOnly: true,
      timeoutMs: 5000,
      enabled: true,
    },
  },
  {
    id: 'web-oracle',
    label: 'web-oracle',
    transport: 'http',
    status: 'ok',
    latencyMs: 45,
    description: 'Consultas web y documentación técnica',
    config: {
      transport: 'http',
      url: 'https://oracle.batnet.local/mcp',
      timeoutMs: 6000,
      enabled: true,
    },
  },
  {
    id: 'git-vault',
    label: 'git-vault',
    transport: 'stdio',
    status: 'ok',
    latencyMs: 19,
    description: 'Estado de repositorio, diffs y commits asistidos',
    config: {
      transport: 'stdio',
      command: 'batnet-mcp-git',
      args: ['--repo', '.'],
      timeoutMs: 4000,
      enabled: true,
    },
  },
  {
    id: 'sec-audit',
    label: 'sec-audit',
    transport: 'stdio',
    status: 'protected',
    latencyMs: 34,
    description: 'Requiere aprobación humana en operaciones críticas',
    config: {
      transport: 'stdio',
      command: 'batnet-mcp-sec',
      requireApproval: true,
      timeoutMs: 4500,
      enabled: true,
    },
  },
  {
    id: 'telemetry',
    label: 'telemetry',
    transport: 'sse',
    status: 'ok',
    latencyMs: 14,
    description: 'Métricas de latencia, tokens y caché de sesión',
    config: {
      transport: 'sse',
      url: 'http://localhost:3000/mcp/telemetry',
      timeoutMs: 3000,
      enabled: true,
    },
  },
]

const INITIAL_EMAILS: MailItem[] = [
  {
    id: 'mail-1',
    sender: 'Oráculo // SecOps',
    priority: 'ALTA',
    subject: 'Anomalía en sector 7G',
    preview: 'Paquete cifrado interceptado en el colector de latencia...',
    timeLabel: '20:49',
    unread: true,
  },
  {
    id: 'mail-2',
    sender: 'Núcleo CI/CD',
    priority: 'OK',
    subject: 'Compilación #842 lista',
    preview: 'Pruebas de integración verdes en rama principal.',
    timeLabel: '20:31',
    unread: false,
  },
  {
    id: 'mail-3',
    sender: 'OpenRouter Billing',
    priority: 'MEDIA',
    subject: 'Resumen de ahorro por caché',
    preview: 'Hit rate semanal de 94% en prompts de sistema.',
    timeLabel: '19:15',
    unread: false,
  },
]

function hhmmss(date = new Date()): string {
  return date.toTimeString().slice(0, 8)
}

function makeInitialTelemetry() {
  const base = [142, 128, 134, 118, 126, 108, 122, 115, 119, 112]
  const now = Date.now()
  return base.map((latency, i) => ({
    timestamp: new Date(now - (base.length - i) * 3000).toISOString(),
    latencyMs: latency,
    tokensPerSec: 120 + ((i * 11) % 34),
  }))
}

/**
 * Simulador realista en cliente del backend BATNET (sin servidor externo).
 * Emula eventos WebSocket completos, streaming token a token, flujos por palabras
 * clave, aprobación humana, validación MCP JSON, facturación y telemetría.
 */
export class MockWebSocketTransport implements BatnetTransport {
  readonly mode: TransportMode = 'mock'
  private _status: ConnectionStatus = 'disconnected'
  private eventListeners = new Set<ServerEventListener>()
  private statusListeners = new Set<StatusListener>()
  private sessionId = 'sim-session-094'
  private activeTimers: number[] = []
  private telemetryTimer: number | null = null
  private activeCommandId: string | null = null
  private pendingApproval: { approval: PendingApproval; commandId: string; prompt: string } | null = null

  private activeModelId = DEFAULT_MODELS[0].id
  private fallbackModelId = DEFAULT_MODELS[2].id
  private cacheStatus: 'HIT' | 'MISS' = 'HIT'
  private cacheHitRate = 94
  private latencyMs = 118
  private tokensPerSec = 142
  private mcpNodes: McpNodeStatus[] = structuredClone(INITIAL_MCP_NODES)
  private emails: MailItem[] = structuredClone(INITIAL_EMAILS)
  private billing: BillingSnapshot = {
    balanceUsd: 42.8,
    monthlySpendUsd: 17.2,
    monthlyLimitUsd: 100.0,
    autoReloadUsd: 25.0,
    cacheSavingsUsd: 3.15,
    breakdown: [
      { modelId: 'deepseek/deepseek-r1', label: 'DeepSeek-R1', tokensLabel: '17.1M tokens', costUsd: 9.4 },
      { modelId: 'deepseek/deepseek-chat', label: 'DeepSeek-V3', tokensLabel: '28.8M tokens', costUsd: 7.8 },
    ],
    dailyUsd: [
      { day: 'Lun', amount: 2.1 },
      { day: 'Mar', amount: 2.8 },
      { day: 'Mié', amount: 1.7 },
      { day: 'Jue', amount: 3.2 },
      { day: 'Vie', amount: 2.4 },
      { day: 'Sáb', amount: 3.4 },
      { day: 'Hoy', amount: 1.6 },
    ],
  }

  private files: FileActivityItem[] = [
    {
      id: 'f-1',
      action: 'LEER',
      path: '/core/neural_router.ts',
      relativeTime: 'hace 3s',
      timestamp: new Date(Date.now() - 3000).toISOString(),
    },
    {
      id: 'f-2',
      action: 'ESCRIBIR',
      path: '/kernel/telemetry.rs',
      added: 12,
      removed: 3,
      relativeTime: 'hace 18s',
      timestamp: new Date(Date.now() - 18000).toISOString(),
    },
    {
      id: 'f-3',
      action: 'LEER',
      path: '/etc/batnet/policy.yaml',
      relativeTime: 'hace 41s',
      timestamp: new Date(Date.now() - 41000).toISOString(),
    },
  ]

  get status(): ConnectionStatus {
    return this._status
  }

  async connect(): Promise<void> {
    this.setStatus('connecting')
    await new Promise((r) => window.setTimeout(r, 180))
    this.setStatus('connected')

    this.emit(
      createEnvelope('connection.ready', this.sessionId, {
        protocolVersion: '1.0.0',
        mode: 'mock',
      })
    )

    this.emit(createEnvelope('snapshot.state', this.sessionId, this.buildSnapshot()))
    this.startTelemetryLoop()
  }

  disconnect(): void {
    this.clearCommandTimers()
    if (this.telemetryTimer !== null) {
      window.clearInterval(this.telemetryTimer)
      this.telemetryTimer = null
    }
    this.setStatus('disconnected')
  }

  send(message: ClientWsMessage): void {
    switch (message.type) {
      case 'session.init':
        this.emit(
          createEnvelope('log.append', this.sessionId, {
            level: 'OK',
            message: `Sesión iniciada (${message.payload.client} v${message.payload.version})`,
            timestamp: hhmmss(),
          })
        )
        break

      case 'session.ping':
        this.emit(
          createEnvelope('telemetry.tick', this.sessionId, {
            latencyMs: this.latencyMs,
            tokensPerSec: this.tokensPerSec,
            cacheHitRate: this.cacheHitRate,
            cacheStatus: this.cacheStatus,
            seriesPoint: {
              timestamp: new Date().toISOString(),
              latencyMs: this.latencyMs,
              tokensPerSec: this.tokensPerSec,
            },
          })
        )
        break

      case 'command.submit':
        this.handleCommandSubmit(message.payload.commandId, message.payload.prompt, message.payload.modelId)
        break

      case 'command.cancel':
        this.handleCancel(message.payload.commandId)
        break

      case 'approval.respond':
        this.handleApprovalResponse(
          message.payload.approvalId,
          message.payload.decision,
          message.payload.comment
        )
        break

      case 'config.mcp.update':
        this.handleMcpUpdate(message.payload.source, message.payload.servers)
        break

      case 'config.model.select':
        this.handleModelSelect(message.payload.primaryModelId, message.payload.fallbackModelId)
        break

      case 'config.ollama.refresh':
        this.emit(
          createEnvelope('models.updated', this.sessionId, {
            models: structuredClone(DEFAULT_MODELS),
            ollama: {
              available: false,
              baseUrl: 'http://127.0.0.1:11434',
              models: [] as ModelOption[],
              checkedAt: new Date().toISOString(),
            },
            activeModelId: this.activeModelId,
            fallbackModelId: this.fallbackModelId,
          })
        )
        break

      case 'billing.refresh':
        this.emit(createEnvelope('billing.updated', this.sessionId, structuredClone(this.billing)))
        break

      case 'config.workspace.update':
        this.emit(
          createEnvelope('workspace.updated', this.sessionId, {
            workspaceRoot: message.payload.workspaceRoot,
            readAccess: 'unrestricted_except_secrets',
            valid: true,
            message: `Modo simulado: directorio de escritura fijado en ${message.payload.workspaceRoot}`,
          })
        )
        break

      case 'ui.mode.change':
        this.emit(
          createEnvelope('log.append', this.sessionId, {
            level: 'OK',
            message: `Modo de interfaz cambiado a ${message.payload.mode.toUpperCase()}`,
            timestamp: hhmmss(),
          })
        )
        break

      case 'debug.trigger_state':
        this.handleDebugState(message.payload.state, message.payload.targetNodeId)
        break
    }
  }

  onEvent(listener: ServerEventListener): () => void {
    this.eventListeners.add(listener)
    return () => this.eventListeners.delete(listener)
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener)
    return () => this.statusListeners.delete(listener)
  }

  private buildSnapshot(): AgentSnapshot {
    return {
      sessionId: this.sessionId,
      visualState: 'idle',
      stateLabel: STATE_META.idle.label,
      stateDescription: STATE_META.idle.description,
      focusPanel: null,
      targetNodeId: null,
      activeModelId: this.activeModelId,
      fallbackModelId: this.fallbackModelId,
      models: structuredClone(DEFAULT_MODELS),
      cacheStatus: this.cacheStatus,
      cacheHitRate: this.cacheHitRate,
      latencyMs: this.latencyMs,
      tokensPerSec: this.tokensPerSec,
      telemetrySeries: makeInitialTelemetry(),
      mcpNodes: structuredClone(this.mcpNodes),
      files: structuredClone(this.files),
      emails: structuredClone(this.emails),
      highlightedMailId: null,
      logs: [
        { id: 'l-1', level: 'OK', message: 'Enlace MCP fs-kernel verificado', timestamp: '20:49:12' },
        { id: 'l-2', level: 'TOOL', message: 'telemetry.rs actualizado (+12/-3)', timestamp: '20:49:28' },
        { id: 'l-3', level: 'MAIL', message: 'COMMS: 1 mensaje prioritario detectado', timestamp: '20:49:44' },
        { id: 'l-4', level: 'RAZONANDO', message: 'Caché de prompt activa (HIT 94%)', timestamp: '20:50:01' },
      ],
      billing: structuredClone(this.billing),
      pendingApproval: null,
      messages: [
        {
          id: 'm-init-1',
          role: 'operator',
          content: 'Audita el último paquete recibido en COMMS y verifica si /kernel/telemetry.rs requiere parche.',
          timestamp: '20:48:11',
          tools: [],
        },
        {
          id: 'm-init-2',
          role: 'assistant',
          content:
            '1. Correo prioritario de Oráculo // SecOps analizado: la anomalía del sector 7G corresponde a un desfase de firma en el colector de latencia.\n\n2. Se aplicó el parche en /kernel/telemetry.rs (+12 / -3 líneas) para validar el sello temporal antes de emitir al bus WebSocket.\n\n3. Estado actual: enlaces MCP estables, 0 errores en cola.',
          timestamp: '20:48:14',
          streaming: false,
          tools: [
            {
              toolCallId: 'tc-init-1',
              mcpServer: 'comms-imap',
              toolName: 'leer_correo',
              category: 'read_mail',
              status: 'ok',
              summary: 'Anomalía en sector 7G',
            },
            {
              toolCallId: 'tc-init-2',
              mcpServer: 'fs-kernel',
              toolName: 'leer_archivo',
              category: 'read_file',
              status: 'ok',
              summary: '/kernel/telemetry.rs',
            },
            {
              toolCallId: 'tc-init-3',
              mcpServer: 'fs-kernel',
              toolName: 'aplicar_parche',
              category: 'write_file',
              status: 'ok',
              summary: '+12 / -3 líneas',
            },
          ],
          usage: {
            promptTokens: 640,
            completionTokens: 480,
            cachedTokens: 590,
            costUsd: 0.0042,
            latencyMs: 1180,
          },
        },
      ],
    }
  }

  private startTelemetryLoop(): void {
    if (this.telemetryTimer !== null) window.clearInterval(this.telemetryTimer)
    this.telemetryTimer = window.setInterval(() => {
      this.latencyMs = Math.max(58, Math.min(240, Math.round(this.latencyMs + (Math.random() - 0.5) * 18)))
      this.tokensPerSec = Math.max(78, Math.min(188, Math.round(this.tokensPerSec + (Math.random() - 0.5) * 14)))
      this.emit(
        createEnvelope('telemetry.tick', this.sessionId, {
          latencyMs: this.latencyMs,
          tokensPerSec: this.tokensPerSec,
          cacheHitRate: this.cacheHitRate,
          cacheStatus: this.cacheStatus,
          seriesPoint: {
            timestamp: new Date().toISOString(),
            latencyMs: this.latencyMs,
            tokensPerSec: this.tokensPerSec,
          },
        })
      )
    }, 3200)
  }

  private schedule(delayMs: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.activeTimers = this.activeTimers.filter((t) => t !== id)
      fn()
    }, delayMs)
    this.activeTimers.push(id)
  }

  private clearCommandTimers(): void {
    for (const id of this.activeTimers) {
      window.clearTimeout(id)
    }
    this.activeTimers = []
  }

  private emitState(state: AgentVisualState, targetNodeId?: string | null, commandId?: string): void {
    const meta = STATE_META[state]
    this.emit(
      createEnvelope(
        'state.changed',
        this.sessionId,
        {
          state,
          label: meta.label,
          description: meta.description,
          focusPanel: meta.focusPanel,
          targetNodeId: targetNodeId !== undefined ? targetNodeId : meta.defaultNode,
        },
        commandId
      )
    )
  }

  private handleCommandSubmit(commandId: string, prompt: string, modelId: string): void {
    this.clearCommandTimers()
    this.pendingApproval = null
    this.activeCommandId = commandId

    const lower = prompt.toLowerCase()
    const msgId = `asst-${Date.now()}`

    this.emit(
      createEnvelope(
        'log.append',
        this.sessionId,
        { level: 'RAZONANDO', message: `Orden recibida: "${prompt.slice(0, 48)}"`, timestamp: hhmmss() },
        commandId
      )
    )
    this.emitState('reasoning', null, commandId)

    // Deltas de razonamiento
    this.schedule(260, () => {
      this.emit(
        createEnvelope(
          'reasoning.delta',
          this.sessionId,
          { chunk: 'Analizando intención y seleccionando servidores MCP...', elapsedMs: 320, reasoningTokens: 210 },
          commandId
        )
      )
    })
    this.schedule(680, () => {
      this.emit(
        createEnvelope(
          'reasoning.delta',
          this.sessionId,
          { chunk: 'Verificando contexto en caché y políticas de seguridad...', elapsedMs: 740, reasoningTokens: 540 },
          commandId
        )
      )
    })

    // Escenario crítico -> requiere aprobación humana
    if (/(llaves|crítico|critico|rotar|borrar|eliminar)/.test(lower)) {
      this.schedule(1100, () => {
        const approval: PendingApproval = {
          approvalId: `apr-${Date.now()}`,
          mcpServer: 'sec-audit',
          toolName: 'rotar_llaves',
          targetPath: '/etc/batnet/keys.enc',
          summary: `La orden "${prompt}" solicita una operación protegida que modifica credenciales cifradas.`,
          severity: 'critical',
        }
        this.pendingApproval = { approval, commandId, prompt }
        this.emitState('approval_required', 'sec-audit', commandId)
        this.emit(createEnvelope('approval.required', this.sessionId, approval, commandId))
        this.emit(
          createEnvelope(
            'log.append',
            this.sessionId,
            { level: 'ERROR', message: 'Pausa obligatoria: esperando aprobación humana', timestamp: hhmmss() },
            commandId
          )
        )
      })
      return
    }

    // Escenario error / fallback
    if (/(error|fallo|timeout|caída|caida)/.test(lower)) {
      this.schedule(1050, () => {
        this.emitState('error_fallback', 'sec-audit', commandId)
        this.emit(
          createEnvelope(
            'error.occurred',
            this.sessionId,
            {
              code: 'MCP_PROVIDER_TIMEOUT',
              message: `Timeout en ${modelId}. Activando ruta de respaldo ${this.fallbackModelId}.`,
              recoverable: true,
              fallbackModel: this.fallbackModelId,
              retryInMs: 2200,
            },
            commandId
          )
        )
        this.emit(
          createEnvelope(
            'log.append',
            this.sessionId,
            { level: 'ERROR', message: 'Timeout detectado — fallback activado', timestamp: hhmmss() },
            commandId
          )
        )
      })
      this.schedule(3250, () => {
        this.streamAssistantResponse(
          commandId,
          msgId,
          'Se detectó una interrupción temporal en el nodo primario. Activé el fallback automático y recuperé el estado de la sesión sin pérdida de contexto.'
        )
      })
      return
    }

    // Escenario correo / mail
    if (/(correo|mail|inbox|comms|bandeja)/.test(lower)) {
      const tcId = `tc-mail-${Date.now()}`
      this.schedule(1000, () => {
        this.emitState('read_mail', 'comms-imap', commandId)
        this.emit(
          createEnvelope(
            'tool.start',
            this.sessionId,
            {
              toolCallId: tcId,
              mcpServer: 'comms-imap',
              toolName: 'leer_bandeja',
              category: 'read_mail',
              argsSummary: 'limite=5, filtro="prioridad:ALTA"',
            },
            commandId
          )
        )
        this.emit(
          createEnvelope(
            'mail.updated',
            this.sessionId,
            { emails: structuredClone(this.emails), highlightedId: 'mail-1' },
            commandId
          )
        )
        this.emit(
          createEnvelope(
            'log.append',
            this.sessionId,
            { level: 'MAIL', message: 'COMMS: escaneo forense de 3 correos completado', timestamp: hhmmss() },
            commandId
          )
        )
      })
      this.schedule(2100, () => {
        this.emit(
          createEnvelope(
            'tool.end',
            this.sessionId,
            {
              toolCallId: tcId,
              status: 'ok',
              durationMs: 920,
              resultSummary: '1 mensaje de prioridad ALTA encontrado',
            },
            commandId
          )
        )
        this.streamAssistantResponse(
          commandId,
          msgId,
          'Revisé tu bandeja mediante comms-imap:\n\n• [ALTA] Oráculo // SecOps — "Anomalía en sector 7G": reporta un paquete cifrado interceptado en el colector de latencia.\n• [OK] Núcleo CI/CD — Compilación #842 verde.\n• [MEDIA] OpenRouter Billing — Ahorro semanal por caché al 94%.'
        )
      })
      return
    }

    // Escenario escribir / editar / parche
    if (/(escribir|editar|parche|modificar|actualizar|patch)/.test(lower)) {
      const tcId = `tc-write-${Date.now()}`
      const targetPath = '/kernel/telemetry.rs'
      this.schedule(1000, () => {
        this.emitState('write_file', 'fs-kernel', commandId)
        this.emit(
          createEnvelope(
            'tool.start',
            this.sessionId,
            {
              toolCallId: tcId,
              mcpServer: 'fs-kernel',
              toolName: 'aplicar_parche',
              category: 'write_file',
              argsSummary: `ruta="${targetPath}"`,
            },
            commandId
          )
        )
      })
      this.schedule(2200, () => {
        const entry: FileActivityItem = {
          id: `f-${Date.now()}`,
          action: 'ESCRIBIR',
          path: targetPath,
          added: 12,
          removed: 3,
          relativeTime: 'ahora',
          timestamp: new Date().toISOString(),
        }
        this.files = [entry, ...this.files.slice(0, 7)]
        this.emit(createEnvelope('file.activity', this.sessionId, entry, commandId))
        this.emit(
          createEnvelope(
            'tool.end',
            this.sessionId,
            {
              toolCallId: tcId,
              status: 'ok',
              durationMs: 1120,
              resultSummary: 'Parche aplicado y validado',
              diff: { path: targetPath, added: 12, removed: 3 },
            },
            commandId
          )
        )
        this.emit(
          createEnvelope(
            'log.append',
            this.sessionId,
            { level: 'TOOL', message: `${targetPath} actualizado (+12/-3)`, timestamp: hhmmss() },
            commandId
          )
        )
        this.streamAssistantResponse(
          commandId,
          msgId,
          `Parche aplicado correctamente sobre ${targetPath} (+12 / -3 líneas) usando fs-kernel. Se validó la verificación de sello temporal y el bus no registra errores.`
        )
      })
      return
    }

    // Escenario leer / archivo
    if (/(leer|archivo|inspeccionar|abrir|codigo|código)/.test(lower)) {
      const tcId = `tc-read-${Date.now()}`
      const targetPath = '/core/neural_router.ts'
      this.schedule(1000, () => {
        this.emitState('read_file', 'fs-kernel', commandId)
        this.emit(
          createEnvelope(
            'tool.start',
            this.sessionId,
            {
              toolCallId: tcId,
              mcpServer: 'fs-kernel',
              toolName: 'leer_archivo',
              category: 'read_file',
              argsSummary: `ruta="${targetPath}"`,
            },
            commandId
          )
        )
      })
      this.schedule(2100, () => {
        const entry: FileActivityItem = {
          id: `f-${Date.now()}`,
          action: 'LEER',
          path: targetPath,
          relativeTime: 'ahora',
          timestamp: new Date().toISOString(),
        }
        this.files = [entry, ...this.files.slice(0, 7)]
        this.emit(createEnvelope('file.activity', this.sessionId, entry, commandId))
        this.emit(
          createEnvelope(
            'tool.end',
            this.sessionId,
            {
              toolCallId: tcId,
              status: 'ok',
              durationMs: 740,
              resultSummary: '214 líneas leídas desde caché local',
            },
            commandId
          )
        )
        this.emit(
          createEnvelope(
            'log.append',
            this.sessionId,
            { level: 'OK', message: `Lectura completada: ${targetPath}`, timestamp: hhmmss() },
            commandId
          )
        )
        this.streamAssistantResponse(
          commandId,
          msgId,
          `Leí ${targetPath} (214 líneas) mediante fs-kernel. El enrutador mantiene fallback automático hacia ${this.fallbackModelId} y respeta los límites de timeout configurados.`
        )
      })
      return
    }

    // Flujo genérico (tool_call)
    const tcId = `tc-gen-${Date.now()}`
    this.schedule(1050, () => {
      this.emitState('tool_call', 'web-oracle', commandId)
      this.emit(
        createEnvelope(
          'tool.start',
          this.sessionId,
          {
            toolCallId: tcId,
            mcpServer: 'web-oracle',
            toolName: 'consultar_indice',
            category: 'generic',
            argsSummary: `query="${prompt.slice(0, 32)}"`,
          },
          commandId
        )
      )
    })
    this.schedule(2050, () => {
      this.emit(
        createEnvelope(
          'tool.end',
          this.sessionId,
          {
            toolCallId: tcId,
            status: 'ok',
            durationMs: 880,
            resultSummary: 'Contexto táctico sintetizado correctamente',
          },
          commandId
        )
      )
      this.streamAssistantResponse(
        commandId,
        msgId,
        `He procesado tu orden "${prompt}" con el modelo ${modelId} y verificado el grafo MCP. Todos los nodos responden con latencia estable (${this.latencyMs} ms) y caché ${this.cacheStatus} (${this.cacheHitRate}%).`
      )
    })
  }

  private handleApprovalResponse(approvalId: string, decision: 'approve' | 'reject', comment?: string): void {
    const pending = this.pendingApproval
    if (!pending || pending.approval.approvalId !== approvalId) return
    this.pendingApproval = null
    const msgId = `asst-apr-${Date.now()}`

    if (decision === 'approve') {
      this.emit(
        createEnvelope(
          'log.append',
          this.sessionId,
          { level: 'OK', message: `Operación crítica aprobada${comment ? `: ${comment}` : ''}`, timestamp: hhmmss() },
          pending.commandId
        )
      )
      const tcId = `tc-apr-${Date.now()}`
      this.emitState('write_file', 'sec-audit', pending.commandId)
      this.emit(
        createEnvelope(
          'tool.start',
          this.sessionId,
          {
            toolCallId: tcId,
            mcpServer: pending.approval.mcpServer,
            toolName: pending.approval.toolName,
            category: 'write_file',
            argsSummary: `target="${pending.approval.targetPath}"`,
          },
          pending.commandId
        )
      )
      this.schedule(1400, () => {
        const entry: FileActivityItem = {
          id: `f-${Date.now()}`,
          action: 'ESCRIBIR',
          path: pending.approval.targetPath,
          added: 4,
          removed: 4,
          relativeTime: 'ahora',
          timestamp: new Date().toISOString(),
        }
        this.files = [entry, ...this.files.slice(0, 7)]
        this.emit(createEnvelope('file.activity', this.sessionId, entry, pending.commandId))
        this.emit(
          createEnvelope(
            'tool.end',
            this.sessionId,
            {
              toolCallId: tcId,
              status: 'ok',
              durationMs: 1380,
              resultSummary: 'Llaves rotadas y sello verificado',
              diff: { path: pending.approval.targetPath, added: 4, removed: 4 },
            },
            pending.commandId
          )
        )
        this.streamAssistantResponse(
          pending.commandId,
          msgId,
          `Autorización confirmada. Se ejecutó ${pending.approval.mcpServer}.${pending.approval.toolName} sobre ${pending.approval.targetPath} y la bóveda quedó sincronizada.`
        )
      })
    } else {
      this.emit(
        createEnvelope(
          'log.append',
          this.sessionId,
          { level: 'ERROR', message: 'Operación crítica rechazada por el operador', timestamp: hhmmss() },
          pending.commandId
        )
      )
      this.emitState('idle', null, pending.commandId)
      this.activeCommandId = null
    }
  }

  private handleCancel(commandId: string): void {
    this.clearCommandTimers()
    this.pendingApproval = null
    this.activeCommandId = null
    this.emitState('idle', null, commandId)
    this.emit(
      createEnvelope(
        'log.append',
        this.sessionId,
        { level: 'OK', message: 'Ejecución cancelada por el operador', timestamp: hhmmss() },
        commandId
      )
    )
  }

  private streamAssistantResponse(commandId: string, messageId: string, fullText: string): void {
    const words = fullText.split(' ')
    let index = 0

    const pushChunk = () => {
      if (this.activeCommandId !== commandId) return
      const slice = words.slice(index, index + 3).join(' ')
      const chunk = index === 0 ? slice : ` ${slice}`
      this.emit(createEnvelope('assistant.delta', this.sessionId, { messageId, chunk }, commandId))
      index += 3

      if (index < words.length) {
        this.schedule(48, pushChunk)
      } else {
        const promptTokens = 420 + Math.floor(Math.random() * 180)
        const completionTokens = Math.max(40, words.length * 2)
        const cachedTokens = this.cacheStatus === 'HIT' ? Math.round(promptTokens * 0.92) : 0
        const costUsd = Number((0.0018 + Math.random() * 0.0045).toFixed(4))
        const latencyMs = 820 + Math.floor(Math.random() * 640)

        this.emit(
          createEnvelope(
            'assistant.done',
            this.sessionId,
            {
              messageId,
              usage: { promptTokens, completionTokens, cachedTokens, costUsd, latencyMs },
            },
            commandId
          )
        )

        // Actualizar facturación incrementalmente
        const prevBalance = this.billing.balanceUsd ?? 0
        const prevSpend = this.billing.monthlySpendUsd ?? 0
        const prevSavings = this.billing.cacheSavingsUsd ?? 0
        this.billing = {
          ...this.billing,
          source: 'mock',
          balanceUsd: Number(Math.max(0, prevBalance - costUsd).toFixed(2)),
          monthlySpendUsd: Number((prevSpend + costUsd).toFixed(2)),
          cacheSavingsUsd: Number(
            (prevSavings + (this.cacheStatus === 'HIT' ? 0.01 : 0)).toFixed(2)
          ),
          dailyUsd: this.billing.dailyUsd.map((d, i, arr) =>
            i === arr.length - 1 ? { ...d, amount: Number((d.amount + costUsd * 10).toFixed(2)) } : d
          ),
        }
        this.emit(createEnvelope('billing.updated', this.sessionId, structuredClone(this.billing), commandId))

        this.emitState('idle', null, commandId)
        this.activeCommandId = null
      }
    }

    pushChunk()
  }

  private handleMcpUpdate(source: 'simple' | 'json', servers: Record<string, McpServerConfig>): void {
    const entries = Object.entries(servers)
    if (entries.length === 0) {
      this.emit(
        createEnvelope('mcp.status', this.sessionId, {
          servers: structuredClone(this.mcpNodes),
          validation: { valid: false, message: 'Debe existir al menos un servidor MCP configurado.' },
        })
      )
      return
    }

    const updated: McpNodeStatus[] = entries.map(([id, cfg]) => {
      const existing = this.mcpNodes.find((n) => n.id === id)
      return {
        id,
        label: id,
        transport: cfg.transport || 'stdio',
        status: cfg.requireApproval ? 'protected' : cfg.enabled === false ? 'offline' : 'ok',
        latencyMs: existing?.latencyMs ?? 18 + Math.floor(Math.random() * 26),
        description: existing?.description ?? `Servidor MCP (${cfg.transport}) sincronizado desde ${source}`,
        config: structuredClone(cfg),
      }
    })

    this.mcpNodes = updated
    this.emit(
      createEnvelope('mcp.status', this.sessionId, {
        servers: structuredClone(this.mcpNodes),
        validation: { valid: true, message: `Sincronizado con el núcleo 3D (${updated.length} nodos)` },
      })
    )
    this.emit(
      createEnvelope('log.append', this.sessionId, {
        level: 'OK',
        message: `Configuración MCP actualizada (${source.toUpperCase()} · ${updated.length} nodos)`,
        timestamp: hhmmss(),
      })
    )
  }

  private handleModelSelect(primaryModelId: string, fallbackModelId?: string): void {
    this.activeModelId = primaryModelId
    if (fallbackModelId) this.fallbackModelId = fallbackModelId
    this.emit(
      createEnvelope('log.append', this.sessionId, {
        level: 'OK',
        message: `Modelo activo cambiado a ${primaryModelId}`,
        timestamp: hhmmss(),
      })
    )
  }

  private handleDebugState(state: AgentVisualState, targetNodeId?: string): void {
    this.clearCommandTimers()
    this.emitState(state, targetNodeId ?? STATE_META[state].defaultNode)

    if (state === 'approval_required') {
      const approval: PendingApproval = {
        approvalId: `apr-debug-${Date.now()}`,
        mcpServer: 'sec-audit',
        toolName: 'rotar_llaves',
        targetPath: '/etc/batnet/keys.enc',
        summary: 'Prueba visual del flujo de aprobación humana crítica sobre credenciales cifradas.',
        severity: 'critical',
      }
      this.pendingApproval = { approval, commandId: `dbg-${Date.now()}`, prompt: 'debug approval' }
      this.emit(createEnvelope('approval.required', this.sessionId, approval))
    }

    if (state === 'error_fallback') {
      this.emit(
        createEnvelope('error.occurred', this.sessionId, {
          code: 'SIMULATED_FAULT',
          message: 'Fallo simulado en enlace secundario. Preparando reconexión...',
          recoverable: true,
          fallbackModel: this.fallbackModelId,
          retryInMs: 2000,
        })
      )
    }

    if (state === 'read_mail') {
      this.emit(
        createEnvelope('mail.updated', this.sessionId, {
          emails: structuredClone(this.emails),
          highlightedId: 'mail-1',
        })
      )
    }
  }

  /** Toggle público solo para pruebas de interfaz (HIT/MISS) desde la barra superior */
  toggleCacheStatus(): { cacheStatus: 'HIT' | 'MISS'; cacheHitRate: number } {
    this.cacheStatus = this.cacheStatus === 'HIT' ? 'MISS' : 'HIT'
    this.cacheHitRate = this.cacheStatus === 'HIT' ? 94 : 12
    this.emit(
      createEnvelope('telemetry.tick', this.sessionId, {
        latencyMs: this.latencyMs,
        tokensPerSec: this.tokensPerSec,
        cacheHitRate: this.cacheHitRate,
        cacheStatus: this.cacheStatus,
        seriesPoint: {
          timestamp: new Date().toISOString(),
          latencyMs: this.latencyMs,
          tokensPerSec: this.tokensPerSec,
        },
      })
    )
    return { cacheStatus: this.cacheStatus, cacheHitRate: this.cacheHitRate }
  }

  private emit(event: ServerWsEvent): void {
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
