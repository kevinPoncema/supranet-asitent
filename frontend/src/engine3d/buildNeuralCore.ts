import * as THREE from 'three'
import type { AgentVisualState } from '../types/batnet-ws'

interface SatelliteVisual {
  id: string
  angle: number
  yOffset: number
  radius: number
  mesh: THREE.Mesh
  ring: THREE.Mesh
  edge: THREE.Line
  pulse: THREE.Mesh
  block: THREE.Mesh
}

export interface NeuralCoreSceneHandle {
  update: (state: AgentVisualState, targetNodeId: string | null) => void
  resize: () => void
  dispose: () => void
}

const DEFAULT_SATELLITES = [
  { id: 'fs-kernel', angle: 0, yOffset: 0.72, radius: 3.1 },
  { id: 'comms-imap', angle: 1.05, yOffset: -0.58, radius: 3.25 },
  { id: 'web-oracle', angle: 2.1, yOffset: 0.48, radius: 3.15 },
  { id: 'git-vault', angle: 3.15, yOffset: -0.68, radius: 3.05 },
  { id: 'sec-audit', angle: 4.2, yOffset: 0.56, radius: 3.25 },
  { id: 'telemetry', angle: 5.25, yOffset: -0.45, radius: 3.1 },
]

/**
 * Escena aislada Three.js del Núcleo Neuronal 3D con 6 satélites MCP
 * y animaciones reactivas para los 8 estados del agente BATNET.
 */
export function mountNeuralCoreScene(container: HTMLElement): NeuralCoreSceneHandle {
  const width = Math.max(240, container.clientWidth)
  const height = Math.max(200, container.clientHeight)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100)
  camera.position.set(0, 1.3, 8.6)
  camera.lookAt(0, 0, 0)

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(width, height)
  renderer.setClearColor(0x04070b, 1)
  container.appendChild(renderer.domElement)

  // Luces
  scene.add(new THREE.AmbientLight(0x8ccff6, 0.7))
  const centerLight = new THREE.PointLight(0x8ccff6, 4.5, 16)
  scene.add(centerLight)

  const root = new THREE.Group()
  scene.add(root)

  // Núcleo interior icosaédrico con malla sináptica
  const coreGeo = new THREE.IcosahedronGeometry(1.05, 1)
  const coreWire = new THREE.LineSegments(
    new THREE.WireframeGeometry(coreGeo),
    new THREE.LineBasicMaterial({ color: 0x8ccff6, transparent: true, opacity: 0.65 })
  )
  root.add(coreWire)

  const innerCoreMat = new THREE.MeshBasicMaterial({
    color: 0x126588,
    transparent: true,
    opacity: 0.35,
  })
  const innerCore = new THREE.Mesh(new THREE.SphereGeometry(0.68, 24, 24), innerCoreMat)
  root.add(innerCore)

  // Anillos orbitales
  const orbitalRingMat = new THREE.MeshBasicMaterial({
    color: 0x377ea2,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.4,
  })
  const orbitalRing = new THREE.Mesh(new THREE.RingGeometry(3.05, 3.1, 72), orbitalRingMat)
  orbitalRing.rotation.x = Math.PI / 2.2
  root.add(orbitalRing)

  const alertRingMat = new THREE.MeshBasicMaterial({
    color: 0xba1a1a,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
  })
  const alertRing = new THREE.Mesh(new THREE.RingGeometry(1.48, 1.62, 64), alertRingMat)
  alertRing.rotation.x = Math.PI / 2
  root.add(alertRing)

  // Láminas forenses (solo visibles en read_mail)
  const mailSheets: THREE.Mesh[] = []
  for (let i = 0; i < 3; i += 1) {
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 1.2),
      new THREE.MeshBasicMaterial({
        color: 0xffba48,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        wireframe: i === 2,
      })
    )
    sheet.position.set(1.4 + i * 0.2, 0.05 * i, 0.5)
    root.add(sheet)
    mailSheets.push(sheet)
  }

  // Nodos sinápticos en esfera de Fibonacci
  const coreNodesCount = 24
  const nodePositions = new Float32Array(coreNodesCount * 3)
  for (let i = 0; i < coreNodesCount; i += 1) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / coreNodesCount)
    const theta = Math.PI * (1 + Math.sqrt(5)) * i
    nodePositions[i * 3] = Math.sin(phi) * Math.cos(theta) * 1.15
    nodePositions[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * 1.15
    nodePositions[i * 3 + 2] = Math.cos(phi) * 1.15
  }
  const nodeGeo = new THREE.BufferGeometry()
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePositions, 3))
  const nodeMat = new THREE.PointsMaterial({ color: 0xe3f3ff, size: 0.14 })
  const nodePoints = new THREE.Points(nodeGeo, nodeMat)
  root.add(nodePoints)

  // Satélites MCP
  const satellites: SatelliteVisual[] = DEFAULT_SATELLITES.map((def) => {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({ color: 0x0e1622 })
    )
    const wire = new THREE.LineSegments(
      new THREE.WireframeGeometry(new THREE.OctahedronGeometry(0.25, 0)),
      new THREE.LineBasicMaterial({ color: 0x8ccff6 })
    )
    mesh.add(wire)
    root.add(mesh)

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.43, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffba48,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      })
    )
    mesh.add(ring)

    const edgeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)])
    const edge = new THREE.Line(
      edgeGeo,
      new THREE.LineBasicMaterial({ color: 0x377ea2, transparent: true, opacity: 0.45 })
    )
    root.add(edge)

    const pulse = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffba48, transparent: true, opacity: 0 })
    )
    root.add(pulse)

    const block = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.22, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffba48, transparent: true, opacity: 0 })
    )
    root.add(block)

    return { ...def, mesh, ring, edge, pulse, block }
  })

  let currentState: AgentVisualState = 'idle'
  let currentTargetId: string | null = null
  let elapsed = 0
  let last = performance.now()
  let rafId = 0

  const resize = () => {
    const w = Math.max(240, container.clientWidth)
    const h = Math.max(200, container.clientHeight)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
  }

  const ro = new ResizeObserver(resize)
  ro.observe(container)

  const loop = (now: number) => {
    rafId = window.requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    elapsed += dt

    const speed = currentState === 'idle' ? 0.28 : currentState === 'reasoning' ? 1.15 : 0.6
    coreWire.rotation.y += dt * speed
    coreWire.rotation.x += dt * speed * 0.45
    nodePoints.rotation.y -= dt * speed * 0.7

    // Color del núcleo según estado
    const coreHex =
      currentState === 'approval_required' || currentState === 'error_fallback'
        ? 0xba1a1a
        : currentState === 'reasoning'
          ? 0xe3f3ff
          : currentState === 'write_file' || currentState === 'read_mail'
            ? 0xffba48
            : 0x8ccff6
    const wireMat = coreWire.material as THREE.LineBasicMaterial
    wireMat.color.lerp(new THREE.Color(coreHex), dt * 5)
    innerCoreMat.color.lerp(new THREE.Color(coreHex), dt * 5)
    centerLight.color.lerp(new THREE.Color(coreHex), dt * 4)

    const breath = 1 + Math.sin(elapsed * (currentState === 'reasoning' ? 6 : 2.2)) * (currentState === 'reasoning' ? 0.14 : 0.05)
    innerCore.scale.setScalar(breath)

    // Anillo de alerta para approval_required / error_fallback
    if (currentState === 'approval_required' || currentState === 'error_fallback') {
      alertRingMat.opacity = 0.45 + Math.abs(Math.sin(elapsed * 6)) * 0.45
      alertRing.scale.setScalar(1 + Math.sin(elapsed * 4) * 0.18)
      orbitalRingMat.color.setHex(0xba1a1a)
    } else {
      alertRingMat.opacity = THREE.MathUtils.lerp(alertRingMat.opacity, 0, dt * 6)
      orbitalRingMat.color.setHex(0x377ea2)
    }

    // Láminas forenses para read_mail
    mailSheets.forEach((sheet, idx) => {
      const mat = sheet.material as THREE.MeshBasicMaterial
      if (currentState === 'read_mail') {
        mat.opacity = 0.25 + idx * 0.12
        sheet.position.x = 1.65 + Math.sin(elapsed * 2 + idx) * 0.25
        sheet.position.y = Math.sin(elapsed * 3.5 + idx) * 0.35
        sheet.rotation.y = elapsed * 0.9 + idx * 0.4
      } else {
        mat.opacity = THREE.MathUtils.lerp(mat.opacity, 0, dt * 6)
      }
    })

    // Actualizar satélites MCP
    satellites.forEach((sat) => {
      const ang = sat.angle + elapsed * 0.22
      const sx = Math.cos(ang) * sat.radius
      const sz = Math.sin(ang) * sat.radius
      sat.mesh.position.set(sx, sat.yOffset + Math.sin(elapsed * 1.4 + sat.angle) * 0.08, sz)
      sat.mesh.rotation.y += dt * 0.8
      sat.ring.lookAt(camera.position)

      const fallbackNode =
        currentState === 'tool_call'
          ? 'web-oracle'
          : currentState === 'read_file' || currentState === 'write_file'
            ? 'fs-kernel'
            : currentState === 'read_mail'
              ? 'comms-imap'
              : currentState === 'approval_required' || currentState === 'error_fallback'
                ? 'sec-audit'
                : null

      const isTarget = sat.id === (currentTargetId ?? fallbackNode)

      // Actualizar arista
      const posAttr = sat.edge.geometry.getAttribute('position') as THREE.BufferAttribute
      posAttr.setXYZ(0, 0, 0, 0)
      posAttr.setXYZ(1, sat.mesh.position.x, sat.mesh.position.y, sat.mesh.position.z)
      posAttr.needsUpdate = true

      const edgeMat = sat.edge.material as THREE.LineBasicMaterial
      const ringMat = sat.ring.material as THREE.MeshBasicMaterial
      const pulseMat = sat.pulse.material as THREE.MeshBasicMaterial
      const blockMat = sat.block.material as THREE.MeshBasicMaterial
      const bodyMat = sat.mesh.material as THREE.MeshBasicMaterial

      if (isTarget) {
        const isError = currentState === 'error_fallback' || currentState === 'approval_required'
        const flicker = isError ? (Math.sin(elapsed * 18) > 0 ? 1 : 0.25) : 0.95
        edgeMat.color.setHex(isError ? 0xba1a1a : currentState === 'read_file' ? 0x8ccff6 : 0xffba48)
        edgeMat.opacity = flicker
        ringMat.color.setHex(isError ? 0xffb4ab : 0xffba48)
        ringMat.opacity = 0.85
        sat.ring.scale.setScalar(1 + Math.sin(elapsed * 6) * 0.16)
        bodyMat.color.setHex(isError ? 0xba1a1a : 0xffba48)

        // Haz entrante (read_file / read_mail) o bloque saliente (write_file) o pulso genérico
        const t = (elapsed * 1.15) % 1
        if (currentState === 'write_file') {
          blockMat.opacity = 0.95
          pulseMat.opacity = 0
          sat.block.position.copy(sat.mesh.position).multiplyScalar(t)
          sat.block.rotation.x += dt * 4
          sat.block.rotation.y += dt * 4
        } else if (!isError) {
          pulseMat.opacity = 0.95
          blockMat.opacity = 0
          const dir = currentState === 'read_file' || currentState === 'read_mail' ? 1 - t : t
          pulseMat.color.setHex(currentState === 'read_file' ? 0x8ccff6 : 0xffba48)
          sat.pulse.position.copy(sat.mesh.position).multiplyScalar(dir)
        } else {
          pulseMat.opacity = 0
          blockMat.opacity = 0
        }
      } else {
        edgeMat.color.setHex(0x377ea2)
        edgeMat.opacity = 0.35
        ringMat.opacity = 0
        pulseMat.opacity = 0
        blockMat.opacity = 0
        bodyMat.color.setHex(0x0e1622)
      }
    })

    renderer.render(scene, camera)
  }

  rafId = window.requestAnimationFrame(loop)

  return {
    update(state, targetNodeId) {
      currentState = state
      currentTargetId = targetNodeId
    },
    resize,
    dispose() {
      window.cancelAnimationFrame(rafId)
      ro.disconnect()
      renderer.dispose()
      renderer.domElement.remove()
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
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
