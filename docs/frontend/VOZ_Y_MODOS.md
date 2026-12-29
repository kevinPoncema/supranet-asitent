# Modos de Experiencia y Comandos de Voz

## Los 3 modos de BATNET

El selector de la barra superior (`TopBar.vue`) permite alternar en caliente conservando el estado WebSocket y la conversación:

| Modo | ID | Render 3D | Descripción |
| --- | --- | --- | --- |
| **Modo Aura** | `aura` | **WebGL + CSS3DRenderer** | Modelo 3D completo de la súper computadora con toda la UI real de Vue montada e interactiva dentro de su pantalla central. |
| **Modo Estándar** | `standard` | **WebGL (Núcleo)** | UI táctica a pantalla completa con animaciones suaves, inclinación `console-tilt` en columnas laterales y `NeuralCoreScene` en Three.js. |
| **Modo 💤 Utilitario** | `utility` | **Desmontado (`v-if`)** | Chat monoespaciado de alto contraste con streaming y chips de herramientas. Desmonta por completo todo el 3D para ahorrar CPU/GPU. |

## Comandos de voz (`useVoiceCommands.ts`)

Se implementó reconocimiento de voz usando la **Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition`) configurada en **`es-MX`**.

Está disponible mediante el botón de micrófono (**Voz**) en la `CommandBar` de **todos** los modos (Aura, Estándar y 💤 Utilitario). Mientras escuchas, aparece la píldora flotante `VoiceHudPill.vue` con la transcripción en vivo.

### Órdenes rápidas reconocidas por voz

| Frase dictada | Acción |
| --- | --- |
| `"modo aura"` / `"aura"` | Cambia a Modo Aura 3D |
| `"modo estándar"` / `"sin 3d"` | Cambia a Modo Estándar |
| `"modo utilitario"` / `"modo sueño"` / `"chat simple"` | Cambia a Modo 💤 Utilitario |
| `"centro de mando"` / `"configuración"` / `"facturación"` | Abre Centro de Mando |
| `"muro táctico"` / `"muro"` / `"inicio"` | Vuelve al Muro Táctico |
| `"cancelar"` / `"detener"` | Cancela la orden activa |
| `"aprobar"` / `"autorizar"` | Aprueba el modal crítico activo |
| `"rechazar"` / `"denegar"` | Rechaza el modal crítico activo |
| *Cualquier otra frase* | Se envía directamente como `command.submit` al agente |

### Compatibilidad y errores

Si el navegador no soporta Web Speech API (por ejemplo algunos entornos sin permiso de micrófono o navegadores headless), la UI muestra un aviso claro sin interrumpir el resto de la aplicación.

## Flujos simulados para probar

Escribe o dicta cualquiera de estas palabras clave:
- **`correo`** / **`mail`** → lectura de bandeja COMMS.
- **`leer`** / **`archivo`** → lectura de `/core/neural_router.ts`.
- **`escribir`** / **`parche`** → escritura en `/kernel/telemetry.rs` (`+12 / -3`).
- **`llaves`** / **`rotar`** / **`crítico`** → pausa obligatoria en modal **Aprobar / Rechazar**.
- **`error`** / **`fallo`** → estado `error_fallback` y recuperación automática.
