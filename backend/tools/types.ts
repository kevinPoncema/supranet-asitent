import type { InvokableTool } from '@strands-agents/sdk'
import type { FileActivityItem, PendingApproval, ToolCategory } from '../contracts/batnet-ws.js'
import type { ApprovalDecision } from '../agent/approval-gate.js'

export type ToolRisk = 'low' | 'medium' | 'high' | 'critical'

export interface BatnetToolResult {
  ok: boolean
  summary: string
  data?: unknown
  diff?: {
    path: string
    added: number
    removed: number
  }
}

export interface ToolExecutionContext {
  getWorkspaceRoot: () => string
  dataDir: string
  commandTimeoutMs: number
  webSearchApiKey: string
  webSearchProvider: 'none' | 'brave' | 'tavily'
  requestApproval: (
    proposal: Omit<PendingApproval, 'approvalId'>,
    signal?: AbortSignal
  ) => Promise<ApprovalDecision>
  emitFileActivity: (item: Omit<FileActivityItem, 'id' | 'relativeTime' | 'timestamp'>) => void
  emitLog: (level: 'OK' | 'TOOL' | 'MAIL' | 'RAZONANDO' | 'ERROR', message: string) => void
}

export interface BatnetTool {
  name: string
  mcpServer: string
  category: ToolCategory
  risk: ToolRisk
  description: string
  requiresApproval: boolean
  build: (ctx: ToolExecutionContext) => InvokableTool<any, any>
}

export function countLineDiff(before: string, after: string): { added: number; removed: number } {
  const prevLines = before.split('\n')
  const nextLines = after.split('\n')
  const prevSet = new Map<string, number>()
  const nextSet = new Map<string, number>()

  for (const line of prevLines) prevSet.set(line, (prevSet.get(line) ?? 0) + 1)
  for (const line of nextLines) nextSet.set(line, (nextSet.get(line) ?? 0) + 1)

  let added = 0
  let removed = 0

  for (const [line, count] of nextSet.entries()) {
    const diff = count - (prevSet.get(line) ?? 0)
    if (diff > 0) added += diff
  }
  for (const [line, count] of prevSet.entries()) {
    const diff = count - (nextSet.get(line) ?? 0)
    if (diff > 0) removed += diff
  }
  return { added, removed }
}
