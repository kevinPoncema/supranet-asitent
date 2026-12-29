# Bati PC — Vue 3 + Node.js 24 LTS

Proyecto inicial con:
- **Node.js 24 LTS** (configurado con `nvm` y archivo `.nvmrc`).
- **Backend** (`backend/`): API sencilla en Node.js (`node:http`, sin dependencias) que responde **Hola Mundo**.
- **Frontend** (`frontend/`): Aplicación **Vue 3** con **Vite** conectada al backend mediante proxy `/api`.

## Requisitos

Usar Node 24 LTS:

```bash
nvm use
```

## Estructura

```text
.
├── .nvmrc
├── package.json
├── scripts/dev.mjs
├── backend/
│   ├── package.json
│   └── src/server.js
└── frontend/
    ├── vite.config.js
    └── src/App.vue
```

## Comandos

Ejecutar backend y frontend al mismo tiempo:

```bash
npm run dev
```

Ejecutar por separado:

```bash
npm run dev:backend   # http://localhost:3000
npm run dev:frontend  # http://localhost:5173
```

Compilar el frontend:

```bash
npm run build
```

## Endpoints de la API

- `GET http://localhost:3000/` → `{ "message": "Hola Mundo", ... }`
- `GET http://localhost:3000/api/hola` → `{ "message": "Hola Mundo", "node": "v24.x.x", "timestamp": "..." }`
- `GET http://localhost:3000/api/health` → `{ "status": "ok" }`
