import * as THREE from 'three'
import type { AgentVisualState } from '../types/batnet-ws'

export interface WingTelemetryData {
  mcpOkCount: number
  mcpTotalCount: number
  modelName: string
  cacheStatus: 'HIT' | 'MISS'
  cacheHitRate: number
  latencyMs: number
  balanceUsd: number
  visualState: AgentVisualState
}

export interface SupercomputerHandle {
  group: THREE.Group
  update: (elapsed: number, dt: number, state: AgentVisualState, pulseBoost: number) => void
  updateWingScreens: (data: WingTelemetryData) => void
  dispose: () => void
}

function drawWingCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  side: 'left' | 'right',
  data: WingTelemetryData
) {
  ctx.fillStyle = '#060A10'
  ctx.fillRect(0, 0, width, height)

  // Sutil rejilla
  ctx.strokeStyle = 'rgba(55, 126, 162, 0.16)'
  ctx.lineWidth = 1
  for (let x = 0; x < width; x += 32) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = 0; y < height; y += 32) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  // Marco
  const accent =
    data.visualState === 'error_fallback' || data.visualState === 'approval_required'
      ? '#BA1A1A'
      : data.visualState === 'write_file' || data.visualState === 'read_mail'
        ? '#FFBA48'
        : '#8CCFF6'

  ctx.strokeStyle = accent
  ctx.lineWidth = 4
  ctx.strokeRect(8, 8, width - 16, height - 16)

  ctx.font = '700 22px "Space Mono", monospace'
  ctx.fillStyle = accent
  ctx.textAlign = 'left'

  if (side === 'left') {
    ctx.fillText('MCP // NODOS LOCALES', 28, 52)
    ctx.fillStyle = '#34D399'
    ctx.font = '700 34px "Space Grotesk", sans-serif'
    ctx.fillText(`${data.mcpOkCount}/${data.mcpTotalCount} EN LÍNEA`, 28, 108)

    ctx.font = '400 18px "Space Mono", monospace'
    const items = ['fs-kernel · stdio', 'web-oracle · http', 'git-vault · stdio', 'sec-audit · prot', 'telemetry · local']
    items.forEach((txt, i) => {
      ctx.fillStyle = i === 4 ? '#FFBA48' : '#94A3B8'
      ctx.fillText(`> ${txt}`, 28, 168 + i * 38)
    })

    ctx.fillStyle = '#8CCFF6'
    ctx.font = '700 18px "Space Mono", monospace'
    ctx.fillText(`LATENCIA: ${data.latencyMs} ms`, 28, height - 74)
    ctx.fillStyle = '#34D399'
    ctx.fillText(`ESTADO: ${data.visualState.toUpperCase()}`, 28, height - 38)
  } else {
    ctx.fillText('OPENROUTER // ROUTER', 28, 52)
    ctx.fillStyle = '#DFE2E9'
    ctx.font = '700 28px "Space Grotesk", sans-serif'
    ctx.fillText(data.modelName.slice(0, 19), 28, 106)

    ctx.fillStyle = data.cacheStatus === 'HIT' ? '#34D399' : '#FFBA48'
    ctx.font = '700 22px "Space Mono", monospace'
    ctx.fillText(`CACHÉ: ${data.cacheStatus} ${data.cacheHitRate}%`, 28, 164)

    ctx.fillStyle = '#FFBA48'
    ctx.font = '700 44px "Space Grotesk", sans-serif'
    ctx.fillText(`$${data.balanceUsd.toFixed(2)}`, 28, 250)

    ctx.fillStyle = '#94A3B8'
    ctx.font = '400 18px "Space Mono", monospace'
    ctx.fillText('SALDO DISPONIBLE USD', 28, 286)

    // Mini barras
    const bars = [0.42, 0.65, 0.38, 0.78, 0.56, 0.9, 0.48]
    bars.forEach((v, i) => {
      const bx = 28 + i * 38
      const bh = v * 92
      ctx.fillStyle = i === 5 ? '#FFBA48' : i === 3 ? '#8CCFF6' : '#377EA2'
      ctx.fillRect(bx, height - 42 - bh, 26, bh)
    })
  }
}

/**
 * Construye el modelo 3D completo de la Súper Computadora BATNET
 * (plataforma elevada, racks laterales con LEDs animados, bisel monolítico
 * que aloja la pantalla real de Vue vía CSS3DRenderer, pantallas laterales
 * dinámicas, escritorio táctico y silla ergonómica).
 */
export function buildSupercomputer(
  scene: THREE.Scene,
  screenWorldWidth: number,
  screenWorldHeight: number,
  screenPos: THREE.Vector3
): SupercomputerHandle {
  const group = new THREE.Group()
  scene.add(group)

  // Luces tácticas
  const ambient = new THREE.AmbientLight(0x9ec5e6, 0.65)
  scene.add(ambient)

  const keyLight = new THREE.DirectionalLight(0x8ccff6, 1.35)
  keyLight.position.set(5, 9, 8)
  scene.add(keyLight)

  const rimLight = new THREE.PointLight(0x377ea2, 2.8, 24)
  rimLight.position.set(-6, 4, -2)
  scene.add(rimLight)

  const stateLight = new THREE.PointLight(0x8ccff6, 3.0, 20)
  stateLight.position.set(0, 2.2, 1.5)
  scene.add(stateLight)

  // Materiales reutilizables
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x0b121c,
    metalness: 0.78,
    roughness: 0.34,
  })
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x060a10,
    metalness: 0.82,
    roughness: 0.28,
  })
  const bezelAccentMat = new THREE.MeshStandardMaterial({
    color: 0x377ea2,
    emissive: 0x126588,
    emissiveIntensity: 0.9,
    metalness: 0.5,
    roughness: 0.25,
  })
  const floorGlowMat = new THREE.MeshBasicMaterial({
    color: 0x8ccff6,
    transparent: true,
    opacity: 0.72,
  })

  // 1. Piso táctico con rejilla infinita sutil
  const grid = new THREE.GridHelper(38, 38, 0x1e3a52, 0x0d1824)
  grid.position.y = -2.2
  group.add(grid)

  // 2. Plataforma metálica elevada tipo búnker
  const platform = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.38, 8.8), darkMetalMat)
  platform.position.set(0, -1.96, -0.4)
  group.add(platform)

  const platformEdge = new THREE.Mesh(new THREE.BoxGeometry(15.36, 0.06, 8.96), floorGlowMat)
  platformEdge.position.set(0, -1.78, -0.4)
  group.add(platformEdge)

  const step = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.2, 1.1), chassisMat)
  step.position.set(0, -2.08, 4.35)
  group.add(step)

  // 3. Bisel monolítico de la pantalla principal (donde vive la UI real de Vue)
  const bezelThickness = 0.32
  const frameDepth = 0.38
  const bezelGroup = new THREE.Group()
  bezelGroup.position.copy(screenPos)
  group.add(bezelGroup)

  const backPlate = new THREE.Mesh(
    new THREE.BoxGeometry(screenWorldWidth + 0.65, screenWorldHeight + 0.65, frameDepth),
    chassisMat
  )
  backPlate.position.z = -frameDepth * 0.6 - 0.04
  bezelGroup.add(backPlate)

  // Marco superior/inferior/izquierdo/derecho
  const topBar = new THREE.Mesh(
    new THREE.BoxGeometry(screenWorldWidth + bezelThickness * 2, bezelThickness, 0.28),
    darkMetalMat
  )
  topBar.position.set(0, screenWorldHeight / 2 + bezelThickness / 2, -0.02)
  bezelGroup.add(topBar)

  const bottomBar = new THREE.Mesh(
    new THREE.BoxGeometry(screenWorldWidth + bezelThickness * 2, bezelThickness, 0.28),
    darkMetalMat
  )
  bottomBar.position.set(0, -screenWorldHeight / 2 - bezelThickness / 2, -0.02)
  bezelGroup.add(bottomBar)

  const leftBar = new THREE.Mesh(
    new THREE.BoxGeometry(bezelThickness, screenWorldHeight, 0.28),
    darkMetalMat
  )
  leftBar.position.set(-screenWorldWidth / 2 - bezelThickness / 2, 0, -0.02)
  bezelGroup.add(leftBar)

  const rightBar = new THREE.Mesh(
    new THREE.BoxGeometry(bezelThickness, screenWorldHeight, 0.28),
    darkMetalMat
  )
  rightBar.position.set(screenWorldWidth / 2 + bezelThickness / 2, 0, -0.02)
  bezelGroup.add(rightBar)

  // Tira LED perimetral reactiva al estado del agente
  const ledTop = new THREE.Mesh(
    new THREE.BoxGeometry(screenWorldWidth + 0.42, 0.055, 0.06),
    bezelAccentMat
  )
  ledTop.position.set(0, screenWorldHeight / 2 + bezelThickness + 0.01, 0.1)
  bezelGroup.add(ledTop)

  const ledBottom = new THREE.Mesh(
    new THREE.BoxGeometry(screenWorldWidth + 0.42, 0.055, 0.06),
    bezelAccentMat
  )
  ledBottom.position.set(0, -screenWorldHeight / 2 - bezelThickness - 0.01, 0.1)
  bezelGroup.add(ledBottom)

  // Columna vertebral / soporte trasero
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.6, 0.9), darkMetalMat)
  pillar.position.set(0, -0.25, screenPos.z - 0.72)
  group.add(pillar)

  // 4. Monitores auxiliares laterales (CanvasTexture viva)
  const leftCanvas = document.createElement('canvas')
  leftCanvas.width = 320
  leftCanvas.height = 460
  const leftCtx = leftCanvas.getContext('2d')!
  const leftTex = new THREE.CanvasTexture(leftCanvas)

  const rightCanvas = document.createElement('canvas')
  rightCanvas.width = 320
  rightCanvas.height = 460
  const rightCtx = rightCanvas.getContext('2d')!
  const rightTex = new THREE.CanvasTexture(rightCanvas)

  const createWing = (side: 'left' | 'right', texture: THREE.CanvasTexture) => {
    const sign = side === 'left' ? -1 : 1
    const wing = new THREE.Group()
    wing.position.set(sign * (screenWorldWidth / 2 + 1.48), screenPos.y - 0.15, screenPos.z + 0.65)
    wing.rotation.y = sign * -0.44

    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.38, 3.55, 0.18), chassisMat)
    frame.position.z = -0.09
    wing.add(frame)

    const display = new THREE.Mesh(
      new THREE.PlaneGeometry(2.14, 3.22),
      new THREE.MeshBasicMaterial({ map: texture })
    )
    display.position.z = 0.01
    wing.add(display)

    const edge = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.05, 0.08), bezelAccentMat)
    edge.position.set(0, 1.79, 0.02)
    wing.add(edge)

    group.add(wing)
  }

  createWing('left', leftTex)
  createWing('right', rightTex)

  // 5. Racks de cómputo / MCP flanqueando la estación con LEDs animados
  const ledMeshes: Array<{ mesh: THREE.Mesh; phase: number }> = []
  ;[-6.85, 6.85].forEach((rx, rIdx) => {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.35, 5.2, 1.55), chassisMat)
    rack.position.set(rx, 0.85, -1.6)
    group.add(rack)

    const rackCap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.62), bezelAccentMat)
    rackCap.position.set(rx, 3.48, -1.6)
    group.add(rackCap)

    for (let i = 0; i < 10; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0x34d399 : 0x8ccff6 })
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.07, 0.04), mat)
      led.position.set(rx, -1.0 + i * 0.44, -0.8)
      group.add(led)
      ledMeshes.push({ mesh: led, phase: i * 0.7 + rIdx * 2.1 })
    }
  })

  // 6. Escritorio táctico frontal y silueta de silla ergonómica
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.16, 1.7), chassisMat)
  deskTop.position.set(0, -1.12, 1.15)
  group.add(deskTop)

  const deskStrip = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.045, 0.06), bezelAccentMat)
  deskStrip.position.set(0, -1.08, 2.0)
  group.add(deskStrip)

  ;[-3.1, 3.1].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 1.25), darkMetalMat)
    leg.position.set(lx, -1.5, 1.1)
    group.add(leg)
  })

  // Silla del operador minimalista
  const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, 0.14, 16), darkMetalMat)
  chairBase.position.set(0, -1.72, 2.95)
  group.add(chairBase)
  const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.58, 12), darkMetalMat)
  chairStem.position.set(0, -1.42, 2.95)
  group.add(chairStem)
  const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, 0.86), chassisMat)
  chairSeat.position.set(0, -1.12, 2.95)
  group.add(chairSeat)
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.1, 0.12), chassisMat)
  chairBack.position.set(0, -0.58, 3.32)
  chairBack.rotation.x = -0.14
  group.add(chairBack)

  // 7. Anillos holográficos sobre la plataforma
  const holoRing = new THREE.Mesh(
    new THREE.RingGeometry(4.6, 4.72, 64),
    new THREE.MeshBasicMaterial({
      color: 0x377ea2,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
    })
  )
  holoRing.rotation.x = -Math.PI / 2
  holoRing.position.set(0, -1.74, -0.4)
  group.add(holoRing)

  // 8. Partículas ambientales flotantes
  const particleCount = 110
  const particlePositions = new Float32Array(particleCount * 3)
  for (let i = 0; i < particleCount; i += 1) {
    particlePositions[i * 3] = (Math.random() - 0.5) * 18
    particlePositions[i * 3 + 1] = -1.2 + Math.random() * 7.5
    particlePositions[i * 3 + 2] = -5 + Math.random() * 11
  }
  const particleGeo = new THREE.BufferGeometry()
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3))
  const particleMat = new THREE.PointsMaterial({
    color: 0x8ccff6,
    size: 0.055,
    transparent: true,
    opacity: 0.42,
  })
  const particles = new THREE.Points(particleGeo, particleMat)
  group.add(particles)

  // Inicializar pantallas laterales con valores por defecto
  const initialWing: WingTelemetryData = {
    mcpOkCount: 6,
    mcpTotalCount: 6,
    modelName: 'DeepSeek-R1',
    cacheStatus: 'HIT',
    cacheHitRate: 94,
    latencyMs: 118,
    balanceUsd: 42.8,
    visualState: 'idle',
  }
  drawWingCanvas(leftCtx, leftCanvas.width, leftCanvas.height, 'left', initialWing)
  drawWingCanvas(rightCtx, rightCanvas.width, rightCanvas.height, 'right', initialWing)
  leftTex.needsUpdate = true
  rightTex.needsUpdate = true

  return {
    group,
    update(elapsed, dt, state, pulseBoost) {
      const targetHex =
        state === 'approval_required' || state === 'error_fallback'
          ? 0xba1a1a
          : state === 'write_file' || state === 'read_mail' || pulseBoost > 0
            ? 0xffba48
            : state === 'reasoning'
              ? 0xe3f3ff
              : 0x8ccff6

      const targetColor = new THREE.Color(targetHex)
      bezelAccentMat.color.lerp(targetColor, dt * 4)
      bezelAccentMat.emissive.lerp(targetColor, dt * 4)
      bezelAccentMat.emissiveIntensity =
        state === 'approval_required' || state === 'error_fallback'
          ? 1.0 + Math.abs(Math.sin(elapsed * 6)) * 0.9
          : 0.8 + pulseBoost * 1.4

      stateLight.color.lerp(targetColor, dt * 3)
      floorGlowMat.color.lerp(targetColor, dt * 3)
      particleMat.color.lerp(targetColor, dt * 2)

      holoRing.rotation.z = elapsed * 0.08
      particles.rotation.y = elapsed * 0.015

      // Animación de LEDs en racks laterales
      for (const item of ledMeshes) {
        const blink = Math.sin(elapsed * (state === 'idle' ? 2.2 : 5.5) + item.phase)
        const mat = item.mesh.material as THREE.MeshBasicMaterial
        if (state === 'error_fallback' && blink > 0.4) {
          mat.color.setHex(0xba1a1a)
        } else if (blink > 0.65) {
          mat.color.setHex(0xffba48)
        } else if (blink < -0.2) {
          mat.color.setHex(0x34d399)
        } else {
          mat.color.setHex(0x8ccff6)
        }
      }
    },
    updateWingScreens(data) {
      drawWingCanvas(leftCtx, leftCanvas.width, leftCanvas.height, 'left', data)
      drawWingCanvas(rightCtx, rightCanvas.width, rightCanvas.height, 'right', data)
      leftTex.needsUpdate = true
      rightTex.needsUpdate = true
    },
    dispose() {
      leftTex.dispose()
      rightTex.dispose()
      particleGeo.dispose()
      particleMat.dispose()
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose()
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose())
          } else {
            obj.material.dispose()
          }
        }
      })
    },
  }
}
