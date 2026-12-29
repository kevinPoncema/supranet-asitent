# Backend Agéntico — BATNET // NEURAL CORE

El backend (`server/`) está implementado en **TypeScript + Node.js 24 LTS** usando **`@strands-agents/sdk` (v1.30.0)**, **`OpenAIModel` apuntando a OpenRouter**, **WebSockets nativos (`ws`)**, **Zod v4** y **`McpClient`** para servidores MCP externos.

## Estructura

```text
server/
├─ contracts/batnet-ws.ts      # Contrato compatible 100% con el frontend Vue 3
├─ config/env.ts               # Validación estricta de entorno con Zod
├─ agent/
│  ├─ runner.ts                # Adaptador Strands + OpenRouter + AbortController
│  ├─ prompts.ts               # System prompt de BATNET en español
│  ├─ approval-gate.ts         # Puerta de aprobación humana (Aprobar / Rechazar)
│  └─ event-mapper.ts          # Traducción de AgentStreamEvent → ServerWsEvent
├─ tools/
│  ├─ types.ts                 # ToolCategory, ToolRisk, ToolExecutionContext, BatnetTool
│  ├─ registry.ts              # Registro central de 16 herramientas locales
│  ├─ fs/                      # Sandbox anti path-traversal + list/search/read/edit/write/delete
│  ├─ shell/                   # Allowlist de solo lectura + run_command con aprobación
│  ├─ git/                     # git_status, git_diff, git_log (solo lectura)
│  ├─ system/                  # Métricas reales de CPU, RAM, disco y uptime
│  ├─ web/                     # fetch_url (anti-SSRF) y web_search opcional
│  └─ memory/                  # Notas persistentes locales (server/data/memory.json)
├─ mcp/
│  ├─ mcp_servers.json         # Editable en caliente desde config.mcp.update
│  └─ client-manager.ts        # Ciclo de vida, validación JSON y reconexión MCP
├─ state/session-store.ts      # Estado de sesión, logs, I/O, telemetría y facturación
├─ transport/ws-server.ts      # Servidor HTTP + WebSocket local (127.0.0.1)
└─ index.ts                    # Arranque y cierre elegante (SIGINT / SIGTERM)
```

## Herramientas locales registradas (16)

| Herramienta | Nodo | Categoría | Riesgo | Aprobación |
| --- | --- | --- | --- | --- |
| `list_dir` | `fs-kernel` | `read_file` | `low` | No |
| `find_files` | `fs-kernel` | `read_file` | `low` | No |
| `grep_text` | `fs-kernel` | `read_file` | `low` | No |
| `read_file` | `fs-kernel` | `read_file` | `low` | No |
| `edit_file` | `fs-kernel` | `edit_file` | `high` | **Sí** |
| `write_file` | `fs-kernel` | `write_file` | `high` | **Sí** |
| `delete_or_move` | `sec-audit` | `write_file` | `critical` | **Sí** |
| `run_command` | `sec-audit` | `run_command` | `critical` | Solo si no es lectura segura |
| `git_status` / `git_diff` / `git_log` | `git-vault` | `git` | `low` | No |
| `system_metrics` | `telemetry` | `system` | `low` | No |
| `fetch_url` | `web-oracle` | `web` | `medium` | No (anti-SSRF) |
| `web_search` | `web-oracle` | `web` | `low` | No (requiere API key) |
| `memory_read` / `memory_save` | `telemetry` | `memory` | `low` | No |

## Configuración y arranque

1. Copia el archivo de entorno:
   ```bash
   cp server/.env.example server/.env
   ```
2. Configura al menos `OPENROUTER_API_KEY`.
3. Inicia el servidor:
   ```bash
   npm run dev:server
   ```
4. En el frontend, copia `frontend/.env.example` a `frontend/.env` y define:
   ```env
   VITE_USE_MOCK_WS=false
   VITE_WS_URL=ws://127.0.0.1:3000/ws/batnet
   ```
5. Endpoints HTTP auxiliares:
   - `GET http://127.0.0.1:3000/api/health`
   - `GET http://127.0.0.1:3000/api/tools`
   - `GET http://127.0.0.1:3000/api/hola`

## Extensiones retrocompatibles del contrato WS

- `ToolCategory` ahora incluye `'edit_file' | 'run_command' | 'git' | 'system' | 'web' | 'memory'` además de los valores originales (`'generic' | 'read_file' | 'write_file' | 'read_mail'`).
- `PendingApproval` añade los campos opcionales `risk?`, `argsSummary?`, `diffPreview?` y `commandPreview?`.
