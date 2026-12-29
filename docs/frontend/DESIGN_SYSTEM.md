# Sistema de Diseño — Extraído de Stitch

Los tokens fueron extraídos del proyecto de Stitch **`Batnet Neural Core UI`** (`18279543386176887396`) e integrados en [`frontend/src/assets/main.css`](../../frontend/src/assets/main.css) mediante `@theme` de Tailwind CSS v4.

## Pantallas inspeccionadas en Stitch

1. `BATNET // Muro Táctico 3D` (`node_16024781942233289128`)
2. `BATNET // Modo 💤 Utilitario` (`node_12336496007253378348`)
3. `BATNET // Centro de Mando 3D (Config & Facturación)` (`node_1960767394400177186`)

## Paleta oscura táctica

| Token | Hex | Uso |
| --- | --- | --- |
| `--color-background` / `surface` | `#04070B` | Fondo global |
| `--color-surface-container-lowest` | `#060A10` | Contenedores profundos y monitor central |
| `--color-surface-container-low` | `#090F18` | Paneles laterales y barra superior |
| `--color-surface-container` | `#0E1622` | Tarjetas internas y modales |
| `--color-surface-container-high` | `#141F2E` | Elementos activos/hover |
| `--color-primary` | `#8CCFF6` | Acento cian táctico principal |
| `--color-secondary` | `#FFBA48` | Ámbar de escritura, correo, voz y saldo |
| `--color-tertiary` | `#34D399` | Éxito y enlaces saludables |
| `--color-alert-critical` | `#BA1A1A` | Alertas críticas y aprobación humana |
| `--color-outline` / `outline-variant` | `#334155` / `#1E293B` | Bordes técnicos |

## Tipografía

- **Títulos / Display:** `Space Grotesk`
- **Cuerpo:** `Ubuntu`
- **Etiquetas / telemetría / chat / JSON / logs:** `Space Mono`

## Clases utilitarias tácticas

- `.chamfer-panel`: recorte biselado de `10px` en paneles principales.
- `.chamfer-sm`: recorte biselado de `6px` en barra superior y HUD.
- `.scanlines`: overlay sutil CRT con `pointer-events-none`.
- `.console-tilt-left` / `.console-tilt-right`: inclinación `perspective(1400px) rotateY(±3.2deg)` en escritorio (`>=1024px`).

## Limpieza aplicada sobre el prototipo de Stitch

- Se eliminaron todos los enlaces relativos a archivos `.html` y se reemplazaron por **Vue Router** (`/`, `/centro-mando`, `/utilitario`).
- Se reemplazaron alturas fijas por layouts responsivos (`min-h-screen lg:h-screen lg:overflow-hidden`).
- Se eliminaron referencias irreales de hardware (`8x H200`, `400 Gbps`) y se usaron métricas realistas de un asistente de escritorio conectado a **OpenRouter** y servidores **MCP**.
