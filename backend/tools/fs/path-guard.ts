import fs from 'node:fs/promises'
import path from 'node:path'

const EXCLUDED_SEGMENTS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.cache',
  '.nuxt',
  '.output',
])

const SENSITIVE_PATTERNS = [
  /^\.env($|\.)/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /^id_rsa/i,
  /^id_ed25519/i,
  /^credentials\.json$/i,
  /^secrets?\./i,
]

export function isExcludedSegment(name: string): boolean {
  return EXCLUDED_SEGMENTS.has(name)
}

export function isSensitivePath(relPath: string): boolean {
  const base = path.basename(relPath)
  if (base.toLowerCase() === '.env.example') return false
  return SENSITIVE_PATTERNS.some((re) => re.test(base))
}

export function toWorkspaceRelative(workspaceRoot: string, absPath: string): string {
  const rel = path.relative(workspaceRoot, absPath).split(path.sep).join('/')
  return rel ? `/${rel}` : '/'
}

export interface SafePathResult {
  absPath: string
  relPath: string
}

/**
 * Valida y resuelve una ruta dentro del sandbox `WORKSPACE_ROOT`.
 * Bloquea path traversal (`../`), rutas absolutas fuera del workspace,
 * symlinks que escapen de la raíz y archivos sensibles (`.env`, llaves privadas).
 */
export async function resolveSafePath(
  workspaceRoot: string,
  userPath: string,
  options: { allowSensitive?: boolean; allowMissing?: boolean } = {}
): Promise<SafePathResult> {
  const rootReal = await fs.realpath(workspaceRoot)
  const normalizedInput = userPath.trim().replace(/^\/+/, '')
  const candidate = path.isAbsolute(userPath) && userPath.startsWith(rootReal)
    ? path.resolve(userPath)
    : path.resolve(rootReal, normalizedInput || '.')

  const relativeFromRoot = path.relative(rootReal, candidate)
  if (relativeFromRoot.startsWith('..') || path.isAbsolute(relativeFromRoot)) {
    throw new Error(`Acceso denegado: la ruta "${userPath}" está fuera del sandbox del workspace.`)
  }

  // Verificar symlinks en el archivo existente o en su directorio padre más cercano
  let probe = candidate
  while (true) {
    try {
      const realProbe = await fs.realpath(probe)
      const relReal = path.relative(rootReal, realProbe)
      if (relReal.startsWith('..') || path.isAbsolute(relReal)) {
        throw new Error(`Acceso denegado: symlink "${userPath}" apunta fuera del sandbox.`)
      }
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        if (!options.allowMissing && probe === candidate) {
          throw new Error(`No existe la ruta "${userPath}" dentro del workspace.`)
        }
        const parent = path.dirname(probe)
        if (parent === probe) break
        probe = parent
        continue
      }
      throw err
    }
  }

  const relPath = toWorkspaceRelative(rootReal, candidate)
  if (!options.allowSensitive && isSensitivePath(relPath)) {
    throw new Error(`Acceso bloqueado por seguridad: "${relPath}" es un archivo sensible.`)
  }

  return { absPath: candidate, relPath }
}
