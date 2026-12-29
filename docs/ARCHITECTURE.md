# Arquitectura Frontend — BATNET // NEURAL CORE

El frontend está construido con **Vue 3 + TypeScript + Vite 8 + Tailwind CSS v4 + Vue Router + Three.js**. La capa de comunicación está desacoplada para que la interfaz **no sepa** si habla con el simulador local o con un backend real.

## Estructura de carpetas

```text
frontend/src/
├── main.ts                        # Punto de entrada Vue + Vue Router
├── App.vue                        # Shell raíz que alterna entre Aura, Estándar y 💤 Utilitario
├── env.d.ts                       # Tipos de entorno Vite y módulos .vue
├── assets/
│   └── main.css                   # Tokens de diseño extraídos de Stitch + utilidades tácticas
├── router/
│   └── index.ts                   # Rutas reales: /, /centro-mando, /utilitario
├── types/
│   └── batnet-ws.ts               # Contrato formal ClientWsMessage / ServerWsEvent
├── services/ws/
│   ├── BatnetTransport.ts         # Interfaz común de transporte
│   ├── RealWebSocketTransport.ts  # Cliente WebSocket nativo con reconexión exponencial y heartbeat
│   ├── MockWebSocketTransport.ts  # Simulador realista sin servidor externo
│   └── createTransport.ts         # Fábrica basada en VITE_USE_MOCK_WS
├── composables/
│   ├── useBatnetSocket.ts         # Store reactivo singleton (fuente única de verdad)
│   ├── useVoiceCommands.ts        # Comandos de voz con Web Speech API (es-MX)
│   └── useTacticalClock.ts        # Reloj táctico UTC
├── engine3d/
│   ├── ScreenMount3D.ts           # Abstracción WebGLRenderer + CSS3DRenderer sincronizados
│   ├── buildSupercomputer.ts      # Modelo 3D de la súper computadora BATNET
│   └── buildNeuralCore.ts         # Núcleo neuronal 3D + 6 satélites MCP
└── components/
    ├── TopBar.vue                 # Barra superior, selector de modos y estado WS
    ├── CommandBar.vue             # Barra de comandos con botón de voz
    ├── VoiceHudPill.vue           # Indicador flotante de transcripción de voz
    ├── ApprovalModal.vue          # Modal crítico Aprobar / Rechazar
    ├── NeuralCoreScene.vue        # Wrapper aislado del núcleo neuronal Three.js
    ├── SupercomputerScene.vue     # Wrapper aislado de la súper computadora 3D (Modo Aura)
    ├── panels/
    │   ├── McpNodesPanel.vue
    │   ├── FilesIoPanel.vue
    │   ├── CommsMailPanel.vue
    │   └── TelemetryPanel.vue
    └── views/
        ├── TacticalWallView.vue
        ├── CommandCenterView.vue
        └── UtilityChatView.vue
```

## Cómo funciona el simulador (`MockWebSocketTransport`)

Activado por defecto (`VITE_USE_MOCK_WS=true`):
1. Al conectar emite `connection.ready` y `snapshot.state` con 6 nodos MCP, correos, archivos recientes, telemetría, modelos y facturación.
2. Emite `telemetry.tick` cada `3.2 s` con ligeras variaciones de latencia y `tok/s`.
3. Analiza palabras clave en `command.submit`:
   - `correo` / `mail` / `comms` → flujo `read_mail` + `mail.updated`.
   - `leer` / `archivo` → flujo `read_file` + `file.activity(LEER)`.
   - `escribir` / `editar` / `parche` → flujo `write_file` + `file.activity(ESCRIBIR, +12/-3)`.
   - `llaves` / `crítico` / `rotar` / `borrar` → pausa en `approval_required` esperando `approval.respond`.
   - `error` / `fallo` / `timeout` → `error_fallback` + aviso de respaldo.
   - Cualquier otro texto → `tool_call` genérico + streaming `assistant.delta`.
4. `command.cancel` limpia todos los timers pendientes y devuelve el estado a `idle`.
5. `config.mcp.update` valida y actualiza la lista de nodos en vivo.
6. Cada `assistant.done` incrementa gasto mensual y actualiza `billing.updated`.

## Cómo conectar un backend real (`VITE_USE_MOCK_WS=false`)

1. Crea `frontend/.env` a partir de `frontend/.env.example`:
   ```env
   VITE_USE_MOCK_WS=false
   VITE_WS_URL=ws://localhost:3000/ws/batnet
   ```
2. Implementa un servidor WebSocket (por ejemplo en Node.js 24 con `ws` + **Strands Agents** + **OpenRouter** + clientes **MCP**) que:
   - Acepte `ClientWsMessage` JSON según [`docs/WS_CONTRACT.md`](./WS_CONTRACT.md).
   - Al recibir conexión, envíe `connection.ready` (`mode: "live"`) seguido de `snapshot.state`.
   - Traduzca los callbacks de herramientas de Strands Agents en `state.changed`, `tool.start`, `tool.end`, `file.activity`, `mail.updated`, `assistant.delta` y `assistant.done`.
   - Pause la ejecución ante herramientas sensibles emitiendo `approval.required` y esperando `approval.respond`.
3. Reinicia `npm run dev` (o recompila con `npm run build`). La UI cambiará automáticamente el badge de `WS SIMULADO` a `WS EN VIVO` sin tocar ningún componente Vue.
