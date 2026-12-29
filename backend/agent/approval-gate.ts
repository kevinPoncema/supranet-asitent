import type { PendingApproval } from '../contracts/batnet-ws.js'

export interface ApprovalDecision {
  decision: 'approve' | 'reject'
  comment?: string
}

interface PendingEntry {
  approval: PendingApproval
  resolve: (result: ApprovalDecision) => void
  timer: NodeJS.Timeout
  onAbort?: () => void
  signal?: AbortSignal
}

/**
 * Puerta de aprobación humana (Human-in-the-Loop).
 * Mantiene promesas pendientes indexadas por `approvalId` hasta que el operador
 * responde desde la UI vía `approval.respond`, vence el timeout o se cancela la orden.
 */
export class ApprovalGate {
  private pending = new Map<string, PendingEntry>()
  private readonly defaultTimeoutMs: number

  constructor(defaultTimeoutMs = 180_000) {
    this.defaultTimeoutMs = defaultTimeoutMs
  }

  request(
    approval: PendingApproval,
    onRequested: (approval: PendingApproval) => void,
    signal?: AbortSignal
  ): Promise<ApprovalDecision> {
    if (signal?.aborted) {
      return Promise.resolve({
        decision: 'reject',
        comment: 'Orden cancelada antes de solicitar aprobación.',
      })
    }

    onRequested(approval)

    return new Promise<ApprovalDecision>((resolve) => {
      const cleanup = () => {
        const entry = this.pending.get(approval.approvalId)
        if (!entry) return
        clearTimeout(entry.timer)
        if (entry.signal && entry.onAbort) {
          entry.signal.removeEventListener('abort', entry.onAbort)
        }
        this.pending.delete(approval.approvalId)
      }

      const timer = setTimeout(() => {
        cleanup()
        resolve({
          decision: 'reject',
          comment: 'Tiempo de espera de aprobación agotado.',
        })
      }, this.defaultTimeoutMs)

      const onAbort = signal
        ? () => {
            cleanup()
            resolve({
              decision: 'reject',
              comment: 'Orden cancelada por el operador.',
            })
          }
        : undefined

      if (signal && onAbort) {
        signal.addEventListener('abort', onAbort, { once: true })
      }

      this.pending.set(approval.approvalId, {
        approval,
        resolve: (result) => {
          cleanup()
          resolve(result)
        },
        timer,
        onAbort,
        signal,
      })
    })
  }

  respond(approvalId: string, decision: 'approve' | 'reject', comment?: string): boolean {
    const entry = this.pending.get(approvalId)
    if (!entry) return false
    entry.resolve({ decision, comment })
    return true
  }

  cancelAll(reason = 'Cierre del servidor'): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer)
      if (entry.signal && entry.onAbort) {
        entry.signal.removeEventListener('abort', entry.onAbort)
      }
      this.pending.delete(id)
      entry.resolve({ decision: 'reject', comment: reason })
    }
  }

  getActiveApproval(): PendingApproval | null {
    const first = this.pending.values().next()
    return first.done ? null : first.value.approval
  }
}
