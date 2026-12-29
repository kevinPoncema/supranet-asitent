import type { AgentStreamEvent } from '@strands-agents/sdk'
import {
  createEnvelope,
  type AgentVisualState,
  type ServerWsEvent,
  type ToolCategory,
} from '../contracts/batnet-ws.js'
import { STATE_META, hhmmss } from '../state/session-store.js'
import type { ToolRegistryManager } from '../tools/registry.js'

export interface MapperContext {
  sessionId: string
  commandId: string
  messageId: string
  startedAt: number
  registry: ToolRegistryManager
}

export interface MappedStreamState {
  accumulatedReasoningTokens: number
  promptTokens: number
  completionTokens: number
  cachedTokens: number
  lastLatencyMs: number
  toolStartTimes: Map<string, number>
}

export function createMappedStreamState(): MappedStreamState {
  return {
    accumulatedReasoningTokens: 0,
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: 0,
    lastLatencyMs: 0,
    toolStartTimes: new Map<string, number>(),
  }
}

function categoryToVisualState(category: ToolCategory): AgentVisualState {
  if (category === 'read_file') return 'read_file'
  if (category === 'write_file' || category === 'edit_file') return 'write_file'
  if (category === 'read_mail') return 'read_mail'
  return 'tool_call'
}

function summarizeInput(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  const str = JSON.stringify(input)
  return str.length > 90 ? `${str.slice(0, 87)}...` : str
}

/**
 * Traduce eventos reales de `agent.stream()` del SDK de Strands (`@strands-agents/sdk`)
 * a eventos estrictos `ServerWsEvent` del contrato WebSocket de BATNET.
 */
export function mapStrandsEvent(
  event: AgentStreamEvent,
  ctx: MapperContext,
  acc: MappedStreamState
): ServerWsEvent[] {
  const out: ServerWsEvent[] = []

  const emitState = (state: AgentVisualState, targetNodeId: string | null = null) => {
    const meta = STATE_META[state]
    out.push(
      createEnvelope(
        'state.changed',
        ctx.sessionId,
        {
          state,
          label: meta.label,
          description: meta.description,
          focusPanel: meta.focusPanel,
          targetNodeId,
        },
        ctx.commandId
      )
    )
  }

  switch (event.type) {
    case 'modelStreamUpdateEvent': {
      const inner = event.event
      if (inner.type === 'modelContentBlockDeltaEvent') {
        const delta = inner.delta
        if (delta.type === 'textDelta' && delta.text) {
          out.push(
            createEnvelope(
              'assistant.delta',
              ctx.sessionId,
              { messageId: ctx.messageId, chunk: delta.text },
              ctx.commandId
            )
          )
        } else if (delta.type === 'reasoningContentDelta' && delta.text) {
          acc.accumulatedReasoningTokens += Math.max(1, Math.round(delta.text.length / 4))
          out.push(
            createEnvelope(
              'reasoning.delta',
              ctx.sessionId,
              {
                chunk: delta.text,
                elapsedMs: Date.now() - ctx.startedAt,
                reasoningTokens: acc.accumulatedReasoningTokens,
              },
              ctx.commandId
            )
          )
        }
      } else if (inner.type === 'modelMetadataEvent') {
        if (inner.usage) {
          acc.promptTokens += inner.usage.inputTokens
          acc.completionTokens += inner.usage.outputTokens
          acc.cachedTokens += inner.usage.cacheReadInputTokens ?? 0
        }
        if (inner.metrics) {
          acc.lastLatencyMs = inner.metrics.latencyMs
        }
      }
      break
    }

    case 'beforeToolCallEvent': {
      const toolName = event.toolUse.name
      const meta = ctx.registry.getMetadata(toolName)
      const mcpServer = meta?.mcpServer ?? toolName.split('___')[0] ?? 'mcp'
      const category: ToolCategory = meta?.category ?? (toolName.includes('mail') ? 'read_mail' : 'generic')

      acc.toolStartTimes.set(event.toolUse.toolUseId, Date.now())
      emitState(categoryToVisualState(category), mcpServer)

      out.push(
        createEnvelope(
          'tool.start',
          ctx.sessionId,
          {
            toolCallId: event.toolUse.toolUseId,
            mcpServer,
            toolName,
            category,
            argsSummary: summarizeInput(event.toolUse.input),
          },
          ctx.commandId
        )
      )
      out.push(
        createEnvelope(
          'log.append',
          ctx.sessionId,
          {
            level: category === 'read_mail' ? 'MAIL' : 'TOOL',
            message: `Ejecutando ${mcpServer}.${toolName}`,
            timestamp: hhmmss(),
          },
          ctx.commandId
        )
      )
      break
    }

    case 'afterToolCallEvent': {
      const start = acc.toolStartTimes.get(event.toolUse.toolUseId) ?? Date.now()
      const durationMs = Date.now() - start
      acc.toolStartTimes.delete(event.toolUse.toolUseId)

      const isError = Boolean(event.error) || event.result.status === 'error'
      out.push(
        createEnvelope(
          'tool.end',
          ctx.sessionId,
          {
            toolCallId: event.toolUse.toolUseId,
            status: isError ? 'error' : 'ok',
            durationMs,
            resultSummary: isError
              ? event.error?.message ?? 'Error al ejecutar la herramienta'
              : `Completado en ${durationMs} ms`,
          },
          ctx.commandId
        )
      )
      emitState('reasoning', null)
      break
    }

    case 'agentResultEvent': {
      if (event.result.stopReason === 'cancelled') {
        out.push(
          createEnvelope(
            'log.append',
            ctx.sessionId,
            {
              level: 'OK',
              message: 'Ejecución cancelada por el operador',
              timestamp: hhmmss(),
            },
            ctx.commandId
          )
        )
      }
      break
    }
  }

  return out
}
