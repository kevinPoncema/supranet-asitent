const READ_ONLY_PREFIXES = [
  'ls',
  'pwd',
  'whoami',
  'uname',
  'date',
  'cat ',
  'head ',
  'tail ',
  'wc ',
  'node -v',
  'node --version',
  'npm -v',
  'npm --version',
  'git status',
  'git log',
  'git diff',
  'git branch',
  'df ',
  'du ',
  'free ',
  'uptime',
]

const FORBIDDEN_PATTERNS = [
  /\brm\s+-rf\s+\/(\s|$)/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  /\bshutdown\b/i,
  /\breboot\b/i,
  /:(){.*};:/,
]

const SHELL_OPERATORS = /[;&|`$<>]/

export interface CommandClassification {
  allowed: boolean
  readOnly: boolean
  reason: string
}

/**
 * Clasifica comandos shell en:
 * - Prohibidos (destructivos a nivel sistema).
 * - Solo lectura segura (ejecución directa sin aprobación).
 * - Mutantes / compuestos (requieren aprobación humana explícita).
 */
export function classifyShellCommand(rawCommand: string): CommandClassification {
  const cmd = rawCommand.trim()
  if (!cmd) {
    return { allowed: false, readOnly: false, reason: 'El comando está vacío.' }
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(cmd)) {
      return { allowed: false, readOnly: false, reason: 'Comando bloqueado por política de seguridad crítica.' }
    }
  }

  // Si contiene pipes, redirecciones o encadenamientos, exigir aprobación humana
  if (SHELL_OPERATORS.test(cmd)) {
    return {
      allowed: true,
      readOnly: false,
      reason: 'Contiene operadores shell compuestos; requiere aprobación humana.',
    }
  }

  const lower = cmd.toLowerCase()
  const isReadOnly = READ_ONLY_PREFIXES.some(
    (prefix) => lower === prefix.trim() || lower.startsWith(prefix)
  )

  return isReadOnly
    ? { allowed: true, readOnly: true, reason: 'Comando en lista de solo lectura segura.' }
    : { allowed: true, readOnly: false, reason: 'Comando fuera de la lista de solo lectura; requiere aprobación humana.' }
}
