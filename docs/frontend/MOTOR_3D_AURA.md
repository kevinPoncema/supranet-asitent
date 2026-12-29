# Motor 3D y Modo Aura (`ScreenMount3D`)

Nota técnica: el paquete `3dtree` no existe en el registro público de npm (`404`), por lo que el motor 3D se implementó con **Three.js (`three` v0.188.0)** y su renderizador oficial **`CSS3DRenderer`**.

## ¿Cómo se pinta la UI real de Vue dentro de la Súper Computadora 3D?

En lugar de rasterizar una textura estática o falsa, se creó la abstracción [`ScreenMount3D.ts`](../../frontend/src/engine3d/ScreenMount3D.ts) que sincroniza dos renderizadores sobre la **misma `PerspectiveCamera` y `OrbitControls`**:

1. **`WebGLRenderer`**: dibuja el entorno físico de la súper computadora ([`buildSupercomputer.ts`](../../frontend/src/engine3d/buildSupercomputer.ts)):
   - Plataforma metálica elevada con rejilla táctica.
   - Bisel monolítico central con barra LED reactiva al `AgentVisualState`.
   - Racks laterales de cómputo con LEDs animados.
   - Dos pantallas auxiliares laterales con `CanvasTexture` viva (nodos MCP, modelo activo, caché, latencia y saldo USD).
   - Escritorio táctico y silla ergonómica.
   - Partículas ambientales e iluminación dinámica.
2. **`CSS3DRenderer`**: monta el elemento DOM real de Vue (`<TacticalWallView />` o `<CommandCenterView />`) como un `CSS3DObject` escalado con precisión (`worldWidth / virtualWidth`) justo dentro del bisel del monitor central.

Así, **todos los botones, inputs, scrollbars, modales y comandos de voz funcionan de forma nativa en 3D**.

## Controles de cámara e interacción

En la parte inferior de `SupercomputerScene.vue`:
- **`Órbita 3D`**: movimiento orbital suave automático.
- **`Frontal`**: encuadre frontal completo del búnker.
- **`Zoom Monolito`**: acercamiento al monitor principal.
- **`Pantalla`**: encuadre exacto para trabajar directamente en la UI real.
- **`Usando UI` / `Orbitando 3D`**: alterna si el puntero interactúa con los componentes de Vue dentro del monitor o arrastra la cámara 3D con `OrbitControls`.

## Decisión de rendimiento dentro de Modo Aura

Cuando `TacticalWallView` se monta dentro de `CSS3DRenderer` (`insideAura = true`), la gráfica del núcleo neuronal usa un `<canvas>` 2D con proyección 3D liviana para evitar anidar un segundo contexto WebGL dentro de una transformación CSS3D. En **Modo Estándar**, se monta directamente [`NeuralCoreScene.vue`](../../frontend/src/components/NeuralCoreScene.vue) en WebGL puro con Three.js.

## Cómo reemplazar la geometría procedural por un modelo `.glb`

Para cargar un modelo GLTF/GLB sin tocar la red ni las vistas Vue:
1. Importa `GLTFLoader` de `three/examples/jsm/loaders/GLTFLoader.js` dentro de `buildSupercomputer.ts`.
2. Carga tu archivo `.glb` (por ejemplo `/models/batcomputer.glb`) y añádelo a `group`.
3. Alinea `screenPos`, `screenWorldWidth` y `screenWorldHeight` en `SupercomputerScene.vue` con el plano del monitor del `.glb`.
4. Conserva el método `update()` para seguir cambiando colores emisivos según `AgentVisualState`.
