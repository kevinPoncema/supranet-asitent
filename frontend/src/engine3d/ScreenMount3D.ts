import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS3DObject, CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js'

export type CameraPreset = 'orbit' | 'front' | 'focus' | 'screen'

export interface ScreenMountOptions {
  /** Contenedor DOM donde se montan tanto WebGLRenderer como CSS3DRenderer */
  container: HTMLElement
  /** Elemento DOM real de Vue que se proyecta dentro de la pantalla 3D */
  screenElement: HTMLElement
  /** Resolución virtual del lienzo CSS (px) */
  virtualWidth?: number
  virtualHeight?: number
  /** Ancho físico en unidades del mundo 3D */
  worldWidth?: number
  /** Posición local del centro de la pantalla en el espacio 3D */
  screenPosition?: THREE.Vector3
  /** Rotación Euler local de la pantalla */
  screenRotation?: THREE.Euler
}

export interface CameraTarget {
  position: THREE.Vector3
  target: THREE.Vector3
}

/**
 * Abstracción propia ScreenMount3D:
 * Sincroniza un WebGLRenderer (modelo 3D físico de la súper computadora) y un
 * CSS3DRenderer (UI real e interactiva de Vue) sobre la misma PerspectiveCamera
 * y OrbitControls. De este modo, botones, inputs, scroll y comandos de voz viven
 * directamente dentro del monitor 3D.
 */
export class ScreenMount3D {
  readonly webglScene = new THREE.Scene()
  readonly cssScene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly webglRenderer: THREE.WebGLRenderer
  readonly cssRenderer: CSS3DRenderer
  readonly controls: OrbitControls
  readonly cssObject: CSS3DObject
  readonly screenScale: number
  readonly worldWidth: number
  readonly worldHeight: number

  private readonly container: HTMLElement
  private readonly resizeObserver: ResizeObserver
  private activePreset: CameraPreset = 'orbit'
  private desiredPosition: THREE.Vector3 | null = null
  private desiredTarget: THREE.Vector3 | null = null
  private autoOrbit = true
  private elapsed = 0
  private animationFrameId: number | null = null
  private lastTime = performance.now()
  private onTickCallbacks: Array<(elapsed: number, dt: number) => void> = []

  constructor(options: ScreenMountOptions) {
    this.container = options.container
    const virtualWidth = options.virtualWidth ?? 1360
    const virtualHeight = options.virtualHeight ?? 800
    this.worldWidth = options.worldWidth ?? 8.2
    this.screenScale = this.worldWidth / virtualWidth
    this.worldHeight = virtualHeight * this.screenScale

    const width = Math.max(320, this.container.clientWidth)
    const height = Math.max(240, this.container.clientHeight)

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100)
    this.camera.position.set(0, 1.55, 13.8)

    // Renderizador WebGL para la súper computadora 3D
    this.webglRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.webglRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.webglRenderer.setSize(width, height)
    this.webglRenderer.setClearColor(0x04070b, 1)
    this.webglRenderer.domElement.style.position = 'absolute'
    this.webglRenderer.domElement.style.inset = '0'
    this.webglRenderer.domElement.style.width = '100%'
    this.webglRenderer.domElement.style.height = '100%'
    this.webglRenderer.domElement.style.zIndex = '1'
    this.container.appendChild(this.webglRenderer.domElement)

    // Renderizador CSS3D para los componentes reales de Vue en pantalla
    this.cssRenderer = new CSS3DRenderer()
    this.cssRenderer.setSize(width, height)
    this.cssRenderer.domElement.style.position = 'absolute'
    this.cssRenderer.domElement.style.inset = '0'
    this.cssRenderer.domElement.style.zIndex = '2'
    this.cssRenderer.domElement.style.pointerEvents = 'none'
    this.container.appendChild(this.cssRenderer.domElement)

    // Montaje del elemento Vue real dentro del plano 3D
    options.screenElement.style.width = `${virtualWidth}px`
    options.screenElement.style.height = `${virtualHeight}px`
    options.screenElement.style.pointerEvents = 'auto'
    options.screenElement.style.backfaceVisibility = 'hidden'
    options.screenElement.style.transformStyle = 'preserve-3d'

    this.cssObject = new CSS3DObject(options.screenElement)
    this.cssObject.scale.set(this.screenScale, this.screenScale, this.screenScale)
    if (options.screenPosition) {
      this.cssObject.position.copy(options.screenPosition)
    } else {
      this.cssObject.position.set(0, 1.35, -1.2)
    }
    if (options.screenRotation) {
      this.cssObject.rotation.copy(options.screenRotation)
    }
    this.cssScene.add(this.cssObject)

    // Plano de recorte sutil detrás de la pantalla para evitar sangrado visual
    const occlusionMat = new THREE.MeshBasicMaterial({
      color: 0x04070b,
      side: THREE.FrontSide,
    })
    const occlusionMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.worldWidth, this.worldHeight),
      occlusionMat
    )
    occlusionMesh.position.copy(this.cssObject.position)
    occlusionMesh.position.z -= 0.04
    occlusionMesh.rotation.copy(this.cssObject.rotation)
    this.webglScene.add(occlusionMesh)

    // OrbitControls sobre el canvas WebGL
    this.controls = new OrbitControls(this.camera, this.webglRenderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.06
    this.controls.minDistance = 5.4
    this.controls.maxDistance = 22
    this.controls.maxPolarAngle = Math.PI * 0.56
    this.controls.minPolarAngle = Math.PI * 0.2
    this.controls.target.set(0, 1.15, -1.2)
    this.controls.update()

    // Si el usuario arrastra manualmente la cámara, detener el preset automático
    this.controls.addEventListener('start', () => {
      this.desiredPosition = null
      this.desiredTarget = null
      this.autoOrbit = false
    })

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.container)
    this.resize()
  }

  onTick(callback: (elapsed: number, dt: number) => void): void {
    this.onTickCallbacks.push(callback)
  }

  setInteractiveMode(mode: 'screen' | 'orbit'): void {
    this.cssObject.element.style.pointerEvents = mode === 'screen' ? 'auto' : 'none'
    this.controls.enabled = mode === 'orbit'
  }

  setCameraPreset(preset: CameraPreset, instant = false): void {
    this.activePreset = preset
    const screenPos = this.cssObject.position
    const aspect = Math.max(0.7, this.camera.aspect)

    // Calcular distancia ideal para que la pantalla quepa completa en el viewport en modo 'screen'
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov)
    const distH = (this.worldHeight * 1.07) / (2 * Math.tan(vFovRad / 2))
    const distW = (this.worldWidth * 1.06) / (2 * Math.tan(vFovRad / 2) * aspect)
    const exactScreenDist = Math.max(distH, distW)

    const map: Record<CameraPreset, CameraTarget> = {
      orbit: {
        position: new THREE.Vector3(0, 1.75, 13.6),
        target: new THREE.Vector3(0, 1.05, -1.0),
      },
      front: {
        position: new THREE.Vector3(0, 1.35, 11.8),
        target: new THREE.Vector3(0, 1.2, -1.2),
      },
      focus: {
        position: new THREE.Vector3(0, screenPos.y + 0.1, screenPos.z + exactScreenDist + 1.35),
        target: new THREE.Vector3(0, screenPos.y - 0.05, screenPos.z),
      },
      screen: {
        position: new THREE.Vector3(0, screenPos.y, screenPos.z + exactScreenDist),
        target: new THREE.Vector3(0, screenPos.y, screenPos.z),
      },
    }

    const chosen = map[preset]
    this.autoOrbit = preset === 'orbit'

    if (instant) {
      this.camera.position.copy(chosen.position)
      this.controls.target.copy(chosen.target)
      this.desiredPosition = null
      this.desiredTarget = null
      this.controls.update()
    } else {
      this.desiredPosition = chosen.position.clone()
      this.desiredTarget = chosen.target.clone()
    }
  }

  getPreset(): CameraPreset {
    return this.activePreset
  }

  resize(): void {
    const width = Math.max(320, this.container.clientWidth)
    const height = Math.max(240, this.container.clientHeight)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.webglRenderer.setSize(width, height)
    this.cssRenderer.setSize(width, height)
    if (this.activePreset === 'screen' || this.activePreset === 'focus') {
      this.setCameraPreset(this.activePreset, true)
    }
  }

  start(): void {
    if (this.animationFrameId !== null) return
    this.lastTime = performance.now()
    const loop = (now: number) => {
      this.animationFrameId = window.requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - this.lastTime) / 1000)
      this.lastTime = now
      this.elapsed += dt

      // Animación suave de órbita en reposo
      if (this.autoOrbit && !this.desiredPosition && this.activePreset === 'orbit') {
        const swayX = Math.sin(this.elapsed * 0.24) * 2.45
        const swayY = 1.68 + Math.sin(this.elapsed * 0.35) * 0.18
        this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, swayX, dt * 1.4)
        this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, swayY, dt * 1.4)
        this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, 13.6, dt * 1.4)
      }

      if (this.desiredPosition && this.desiredTarget) {
        this.camera.position.lerp(this.desiredPosition, Math.min(1, dt * 5.2))
        this.controls.target.lerp(this.desiredTarget, Math.min(1, dt * 5.2))
        if (
          this.camera.position.distanceTo(this.desiredPosition) < 0.03 &&
          this.controls.target.distanceTo(this.desiredTarget) < 0.03
        ) {
          this.camera.position.copy(this.desiredPosition)
          this.controls.target.copy(this.desiredTarget)
          this.desiredPosition = null
          this.desiredTarget = null
        }
      }

      for (const cb of this.onTickCallbacks) {
        cb(this.elapsed, dt)
      }

      this.controls.update()
      this.webglRenderer.render(this.webglScene, this.camera)
      this.cssRenderer.render(this.cssScene, this.camera)
    }
    this.animationFrameId = window.requestAnimationFrame(loop)
  }

  dispose(): void {
    if (this.animationFrameId !== null) {
      window.cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }
    this.resizeObserver.disconnect()
    this.controls.dispose()
    this.webglRenderer.dispose()
    this.webglRenderer.domElement.remove()
    this.cssRenderer.domElement.remove()
    this.onTickCallbacks = []
  }
}
