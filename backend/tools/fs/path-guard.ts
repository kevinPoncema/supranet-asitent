import fs from 'node:fs/promises'
import os from 'node:os'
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
  /^shadow$/i,
  /^gshadow$/i,
]

const BLOCKED_SYSTEM_PREFIXES = ['/proc', '/sys', '/dev', '/root/.ssh']

export function isExcludedSegment(name: string): boolean {
  return EXCLUDED_SEGMENTS.has(name)
}

export function isSensitivePath(targetPath: string): boolean {
  const normalized = targetPath.replace(/\\/g, '/')
  if (normalized.includes('/.ssh/') || normalized.endsWith('/.ssh')) return true
  if (normalized.includes('/.gnupg/') || normalized.endsWith('/.gnupg')) return true
  if (normalized.includes('/.aws/') || normalized.endsWith('/.aws')) return true
  const base = path.basename(normalized)
  if (base.toLowerCase() === '.env.example') return false
  return SENSITIVE_PATTERNS.some((re) => re.test(base))
}

export function expandHomePath(input: string): string {
  const trimmed = input.trim()
  if (trimmed === '~') return os.homedir()
  if (trimmed.startsWith('~/')) return path.join(os.homedir(), trimmed.slice(2))
  return trimmed
}

export function toWorkspaceRelative(workspaceRoot: string, absPath: string): string {
  const rel = path.relative(workspaceRoot, absPath).split(path.sep).join('/')
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
    return rel ? `/${rel}` : '/'
  }
  return absPath
}

export interface SafePathResult {
  absPath: string
  relPath: string
}

/**
 * LECTURA LIBRE SEGURA:
 * Permite leer cualquier carpeta o archivo del sistema (absoluto, `~/` o relativo al workspace),
 * bloqueando únicamente rutas críticas de sistema (`/proc`, `/sys`, `/dev`) y archivos sensibles
 * (`.env`, `.ssh`, llaves privadas, credenciales).
 */
export async function resolveReadPath(
  workspaceRoot: string,
  userPath: string
): Promise<SafePathResult> {
  const expanded = expandHomePath(userPath || '.')
  const candidate = path.isAbsolute(expanded)
    ? path.resolve(expanded)
    : path.resolve(workspaceRoot, expanded)

  const realPath = await fs.realpath(candidate).catch((err) => {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`No existe la ruta "${userPath}".`)
    }
    throw err
  })

  if (BLOCKED_SYSTEM_PREFIXES.some((p) => realPath === p || realPath.startsWith(`${p}/`))) {
    throw new Error(`Acceso bloqueado por seguridad: ruta de sistema "${realPath}".`)
  }
  if (isSensitivePath(realPath)) {
    throw new Error(`Acceso bloqueado por seguridad: "${realPath}" es un archivo o carpeta sensible.`)
  }

  return {
    absPath: realPath,
    relPath: toWorkspaceRelative(workspaceRoot, realPath),
  }
}

/**
 * SANDBOX ESTRICTO DE ESCRITURA:
 * Restringe `write_file`, `edit_file`, `delete_or_move` y mutaciones al directorio de trabajo
 * configurado (`workspaceRoot`). Bloquea path traversal (`../`) y escapes mediante symlinks.
 */
export async function resolveSafePath(
  workspaceRoot: string,
  userPath: string,
  options: { allowSensitive?: boolean; allowMissing?: boolean } = {}
): Promise<SafePathResult> {
  const rootReal = await fs.realpath(workspaceRoot)
  const expanded = expandHomePath(userPath || '.')
  const candidate = path.isAbsolute(expanded)
    ? path.resolve(expanded)
    : path.resolve(rootReal, expanded || '.')

  const relativeFromRoot = path.relative(rootReal, candidate)
  if (relativeFromRoot.startsWith('..') || path.isAbsolute(relativeFromRoot)) {
    throw new Error(
      `Escritura bloqueada: "${userPath}" está fuera del directorio de trabajo (${rootReal}). Puedes leer fuera, pero solo escribir dentro del directorio configurado.`
    )
  }

  let probe = candidate
  while (true) {
    try {
      const realProbe = await fs.realpath(probe)
      const relReal = path.relative(rootReal, realProbe)
      if (relReal.startsWith('..') || path.isAbsolute(relReal)) {
        throw new Error(`Acceso denegado: symlink "${userPath}" apunta fuera del directorio de trabajo.`)
      }
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        if (!options.allowMissing && probe === candidate) {
          throw new Error(`No existe la ruta "${userPath}" dentro del directorio de trabajo.`)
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
