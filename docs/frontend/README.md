# Documentación Frontend — BATNET // NEURAL CORE

Índice de documentación técnica del frontend en español:

- [Contrato WebSocket completo](../WS_CONTRACT.md) — Uniones discriminadas, diagrama Mermaid y ejemplos JSON exactos.
- [Arquitectura general y migración a backend real](../ARCHITECTURE.md) — Estructura, simulador y pasos para `VITE_USE_MOCK_WS=false`.
- [Sistema de diseño (Stitch)](./DESIGN_SYSTEM.md) — Paleta oscura táctica, tipografía, utilidades y limpieza aplicada.
- [Motor 3D y Modo Aura (`ScreenMount3D`)](./MOTOR_3D_AURA.md) — Cómo se monta la UI real de Vue dentro de la pantalla de la súper computadora 3D.
- [Modos de experiencia y comandos de voz](./VOZ_Y_MODOS.md) — Modo Aura, Modo Estándar, Modo 💤 Utilitario y diccionario de órdenes por voz.

## Comandos rápidos

```bash
npm run dev           # Levanta backend (:3000) y frontend (:5173)
npm run dev:frontend  # Solo frontend Vite (:5173)
npm run typecheck     # Verificación estricta de TypeScript (vue-tsc)
npm run build         # Build de producción (dist/)
```
