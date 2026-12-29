# Contrato WebSocket — BATNET // NEURAL CORE

Versión del protocolo: **`1.0.0`**  
Fuente de tipos en TypeScript: [`frontend/src/types/batnet-ws.ts`](../frontend/src/types/batnet-ws.ts)

Todos los mensajes bidireccionales usan un **envelope** JSON común:

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440000",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735488000000",
  "timestamp": "2026-12-29T15:50:00.000Z",
  "type": "command.submit",
  "payload": {}
}
```

> `commandId` es opcional en eventos de sesión/telemetría y obligatorio en eventos asociados a una orden del operador.
>
> **Extensión retrocompatible (v1.0.x):** `ToolCategory` se amplió con `'edit_file' | 'run_command' | 'git' | 'system' | 'web' | 'memory'` y `PendingApproval` incluye los campos opcionales `risk?`, `argsSummary?`, `diffPreview?` y `commandPreview?` para soportar las herramientas locales del backend real (`server/`).

---

## 1. Tabla de estados visuales (`AgentVisualState`)

| Estado | Etiqueta HUD | Panel enfocado | Nodo objetivo típico | Efecto visual |
| --- | --- | --- | --- | --- |
| `idle` | `REPOSO (IDLE)` | `null` | `null` | Rotación lenta en azul acero; paneles laterales al 65%. |
| `reasoning` | `RAZONAMIENTO (REASONING)` | `telemetry` | `null` | Cascada sináptica en blanco frío + contador de tokens/tiempo. |
| `tool_call` | `HERRAMIENTA (TOOL_CALL)` | `mcp` | `web-oracle` | Pulso luminoso núcleo → satélite con anillo radial giratorio. |
| `read_file` | `LECTURA I/O (READ_FILE)` | `files` | `fs-kernel` | Haz de datos entrante hacia el núcleo; panel Archivos iluminado. |
| `write_file` | `ESCRITURA I/O (WRITE_FILE)` | `files` | `fs-kernel` | Bloques salientes ordenados y destello ámbar. |
| `read_mail` | `CORREO (READ_MAIL)` | `comms` | `comms-imap` | Láminas translúcidas con escaneo forense y correo prioritario resaltado. |
| `approval_required` | `APROBACIÓN HUMANA` | `mcp` | `sec-audit` | Anillo rojo/ámbar pulsante y modal obligatorio Aprobar/Rechazar. |
| `error_fallback` | `ERROR / FALLBACK` | `telemetry` | `sec-audit` | Arista roja parpadeante y aviso de reconexión/fallback. |

---

## 2. Flujo de secuencia (`command.submit`)

```mermaid
sequenceDiagram
  autonumber
  participant UI as Vue 3 UI
  participant WS as Transporte WS (Mock / Real)
  participant Agent as Orquestador Strands / MCP

  UI->>WS: session.init
  WS-->>UI: connection.ready
  WS-->>UI: snapshot.state

  UI->>WS: command.submit (prompt, mode, modelId)
  WS->>Agent: Ejecutar agente
  Agent-->>UI: log.append (RAZONANDO)
  Agent-->>UI: state.changed (reasoning)
  Agent-->>UI: reasoning.delta

  alt Operación estándar (correo / archivo / parche / tool)
    Agent-->>UI: state.changed (read_mail | read_file | write_file | tool_call)
    Agent-->>UI: tool.start
    opt Actividad de archivos o correo
      Agent-->>UI: file.activity / mail.updated
    end
    Agent-->>UI: tool.end
    loop Streaming
      Agent-->>UI: assistant.delta
    end
    Agent-->>UI: assistant.done (usage)
    Agent-->>UI: billing.updated
    Agent-->>UI: state.changed (idle)
  else Operación crítica (llaves / rotar / borrar)
    Agent-->>UI: state.changed (approval_required)
    Agent-->>UI: approval.required
    UI->>WS: approval.respond (approve | reject)
    alt Aprobado
      Agent-->>UI: state.changed (write_file)
      Agent-->>UI: tool.start / file.activity / tool.end
      Agent-->>UI: assistant.delta / assistant.done / billing.updated
      Agent-->>UI: state.changed (idle)
    else Rechazado
      Agent-->>UI: log.append (ERROR)
      Agent-->>UI: state.changed (idle)
    end
  end
```

---

## 3. Ejemplos JSON: Cliente → Servidor (`ClientWsMessage`)

### `session.init`
```json
{
  "eventId": "evt-1",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:00.000Z",
  "type": "session.init",
  "payload": {
    "client": "batnet-vue3-ui",
    "version": "1.0.0",
    "mode": "tactical"
  }
}
```

### `session.ping`
```json
{
  "eventId": "evt-2",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:20.000Z",
  "type": "session.ping",
  "payload": { "sentAt": 1735487420000 }
}
```

### `command.submit`
```json
{
  "eventId": "evt-3",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:21.000Z",
  "type": "command.submit",
  "payload": {
    "commandId": "cmd-1735487421000",
    "prompt": "Revisa mi correo prioritario",
    "mode": "tactical",
    "modelId": "deepseek/deepseek-r1"
  }
}
```

### `command.cancel`
```json
{
  "eventId": "evt-4",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:22.000Z",
  "type": "command.cancel",
  "payload": { "commandId": "cmd-1735487421000" }
}
```

### `approval.respond`
```json
{
  "eventId": "evt-5",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:25.000Z",
  "type": "approval.respond",
  "payload": {
    "approvalId": "apr-1735487424000",
    "decision": "approve",
    "comment": "Autorizado desde consola"
  }
}
```

### `config.mcp.update`
```json
{
  "eventId": "evt-6",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:30.000Z",
  "type": "config.mcp.update",
  "payload": {
    "source": "json",
    "servers": {
      "fs-kernel": {
        "transport": "stdio",
        "command": "batnet-mcp-fs",
        "args": ["--root", "/workspace/batnet"],
        "timeoutMs": 3500
      }
    }
  }
}
```

### `config.model.select`
```json
{
  "eventId": "evt-7",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:35.000Z",
  "type": "config.model.select",
  "payload": {
    "primaryModelId": "deepseek/deepseek-chat",
    "fallbackModelId": "anthropic/claude-3.7-sonnet"
  }
}
```

### `ui.mode.change`
```json
{
  "eventId": "evt-8",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:40.000Z",
  "type": "ui.mode.change",
  "payload": { "mode": "utility" }
}
```

### `debug.trigger_state` *(solo desarrollo/simulador)*
```json
{
  "eventId": "evt-9",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:45.000Z",
  "type": "debug.trigger_state",
  "payload": {
    "state": "read_mail",
    "targetNodeId": "comms-imap"
  }
}
```

---

## 4. Ejemplos JSON: Servidor → Cliente (`ServerWsEvent`)

### `connection.ready`
```json
{
  "eventId": "srv-1",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:00.100Z",
  "type": "connection.ready",
  "payload": { "protocolVersion": "1.0.0", "mode": "mock" }
}
```

### `snapshot.state`
```json
{
  "eventId": "srv-2",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:00.120Z",
  "type": "snapshot.state",
  "payload": {
    "sessionId": "sim-session-094",
    "visualState": "idle",
    "stateLabel": "REPOSO (IDLE)",
    "stateDescription": "Rotación orbital lenta en azul acero.",
    "focusPanel": null,
    "targetNodeId": null,
    "activeModelId": "deepseek/deepseek-r1",
    "fallbackModelId": "anthropic/claude-3.7-sonnet",
    "models": [],
    "cacheStatus": "HIT",
    "cacheHitRate": 94,
    "latencyMs": 118,
    "tokensPerSec": 142,
    "telemetrySeries": [],
    "mcpNodes": [],
    "files": [],
    "emails": [],
    "highlightedMailId": null,
    "logs": [],
    "billing": {
      "balanceUsd": 42.8,
      "monthlySpendUsd": 17.2,
      "monthlyLimitUsd": 100,
      "autoReloadUsd": 25,
      "cacheSavingsUsd": 3.15,
      "breakdown": [],
      "dailyUsd": []
    },
    "pendingApproval": null,
    "messages": []
  }
}
```

### `state.changed`
```json
{
  "eventId": "srv-3",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:21.100Z",
  "type": "state.changed",
  "payload": {
    "state": "read_file",
    "label": "LECTURA I/O (READ_FILE)",
    "description": "Haz de datos entrante hacia el núcleo.",
    "focusPanel": "files",
    "targetNodeId": "fs-kernel"
  }
}
```

### `reasoning.delta`
```json
{
  "eventId": "srv-4",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:21.400Z",
  "type": "reasoning.delta",
  "payload": {
    "chunk": "Verificando contexto en caché...",
    "elapsedMs": 740,
    "reasoningTokens": 540
  }
}
```

### `tool.start` / `tool.end`
```json
{
  "eventId": "srv-5",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:22.000Z",
  "type": "tool.start",
  "payload": {
    "toolCallId": "tc-write-1",
    "mcpServer": "fs-kernel",
    "toolName": "aplicar_parche",
    "category": "write_file",
    "argsSummary": "ruta=\"/kernel/telemetry.rs\""
  }
}
```
```json
{
  "eventId": "srv-6",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:23.200Z",
  "type": "tool.end",
  "payload": {
    "toolCallId": "tc-write-1",
    "status": "ok",
    "durationMs": 1120,
    "resultSummary": "Parche aplicado y validado",
    "diff": { "path": "/kernel/telemetry.rs", "added": 12, "removed": 3 }
  }
}
```

### `assistant.delta` / `assistant.done`
```json
{
  "eventId": "srv-7",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:23.400Z",
  "type": "assistant.delta",
  "payload": { "messageId": "asst-1", "chunk": "Parche aplicado correctamente " }
}
```
```json
{
  "eventId": "srv-8",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:24.100Z",
  "type": "assistant.done",
  "payload": {
    "messageId": "asst-1",
    "usage": {
      "promptTokens": 480,
      "completionTokens": 62,
      "cachedTokens": 440,
      "costUsd": 0.0024,
      "latencyMs": 980
    }
  }
}
```

### `file.activity`
```json
{
  "eventId": "srv-9",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:23.150Z",
  "type": "file.activity",
  "payload": {
    "id": "f-12",
    "action": "ESCRIBIR",
    "path": "/kernel/telemetry.rs",
    "added": 12,
    "removed": 3,
    "relativeTime": "ahora",
    "timestamp": "2026-12-29T15:50:23.150Z"
  }
}
```

### `mail.updated`
```json
{
  "eventId": "srv-10",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:22.100Z",
  "type": "mail.updated",
  "payload": {
    "emails": [
      {
        "id": "mail-1",
        "sender": "Oráculo // SecOps",
        "priority": "ALTA",
        "subject": "Anomalía en sector 7G",
        "preview": "Paquete cifrado interceptado...",
        "timeLabel": "20:49",
        "unread": true
      }
    ],
    "highlightedId": "mail-1"
  }
}
```

### `approval.required`
```json
{
  "eventId": "srv-11",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:22.000Z",
  "type": "approval.required",
  "payload": {
    "approvalId": "apr-1735487424000",
    "mcpServer": "sec-audit",
    "toolName": "rotar_llaves",
    "targetPath": "/etc/batnet/keys.enc",
    "summary": "Operación protegida que modifica credenciales cifradas.",
    "severity": "critical"
  }
}
```

### `mcp.status`
```json
{
  "eventId": "srv-12",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:30.200Z",
  "type": "mcp.status",
  "payload": {
    "servers": [],
    "validation": { "valid": true, "message": "Sincronizado con el núcleo 3D (6 nodos)" }
  }
}
```

### `telemetry.tick`
```json
{
  "eventId": "srv-13",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:33.000Z",
  "type": "telemetry.tick",
  "payload": {
    "latencyMs": 116,
    "tokensPerSec": 144,
    "cacheHitRate": 94,
    "cacheStatus": "HIT",
    "seriesPoint": {
      "timestamp": "2026-12-29T15:50:33.000Z",
      "latencyMs": 116,
      "tokensPerSec": 144
    }
  }
}
```

### `billing.updated`
```json
{
  "eventId": "srv-14",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:24.120Z",
  "type": "billing.updated",
  "payload": {
    "balanceUsd": 42.79,
    "monthlySpendUsd": 17.21,
    "monthlyLimitUsd": 100,
    "autoReloadUsd": 25,
    "cacheSavingsUsd": 3.16,
    "breakdown": [],
    "dailyUsd": []
  }
}
```

### `log.append`
```json
{
  "eventId": "srv-15",
  "sessionId": "sim-session-094",
  "timestamp": "2026-12-29T15:50:24.150Z",
  "type": "log.append",
  "payload": {
    "level": "TOOL",
    "message": "/kernel/telemetry.rs actualizado (+12/-3)",
    "timestamp": "20:50:24"
  }
}
```

### `error.occurred`
```json
{
  "eventId": "srv-16",
  "sessionId": "sim-session-094",
  "commandId": "cmd-1735487421000",
  "timestamp": "2026-12-29T15:50:22.100Z",
  "type": "error.occurred",
  "payload": {
    "code": "MCP_PROVIDER_TIMEOUT",
    "message": "Timeout en deepseek/deepseek-r1. Activando fallback.",
    "recoverable": true,
    "fallbackModel": "anthropic/claude-3.7-sonnet",
    "retryInMs": 2200
  }
}
```
