import type { InvokableTool } from '@strands-agents/sdk'
import type { BatnetTool, ToolExecutionContext } from './types.js'
import { listDirTool } from './fs/list-dir.js'
import { findFilesTool, grepTextTool } from './fs/search.js'
import { readFileTool } from './fs/read-file.js'
import { editFileTool } from './fs/edit-file.js'
import { writeFileTool } from './fs/write-file.js'
import { deleteOrMoveTool } from './fs/delete-or-move.js'
import { runCommandTool } from './shell/run-command.js'
import { gitDiffTool, gitLogTool, gitStatusTool } from './git/git-readonly.js'
import { systemMetricsTool } from './system/metrics.js'
import { fetchUrlTool, webSearchTool } from './web/oracle.js'
import { memoryReadTool, memorySaveTool } from './memory/notes.js'

export const ALL_BATNET_TOOLS: BatnetTool[] = [
  listDirTool,
  findFilesTool,
  grepTextTool,
  readFileTool,
  editFileTool,
  writeFileTool,
  deleteOrMoveTool,
  runCommandTool,
  gitStatusTool,
  gitDiffTool,
  gitLogTool,
  systemMetricsTool,
  fetchUrlTool,
  webSearchTool,
  memoryReadTool,
  memorySaveTool,
]

export class ToolRegistryManager {
  private readonly byName = new Map<string, BatnetTool>()

  constructor(tools: BatnetTool[] = ALL_BATNET_TOOLS) {
    for (const def of tools) {
      this.byName.set(def.name, def)
    }
  }

  getMetadata(toolName: string): BatnetTool | undefined {
    return this.byName.get(toolName)
  }

  listMetadata(): Array<Pick<BatnetTool, 'name' | 'mcpServer' | 'category' | 'risk' | 'requiresApproval' | 'description'>> {
    return Array.from(this.byName.values()).map((t) => ({
      name: t.name,
      mcpServer: t.mcpServer,
      category: t.category,
      risk: t.risk,
      requiresApproval: t.requiresApproval,
      description: t.description,
    }))
  }

  buildSdkTools(ctx: ToolExecutionContext): InvokableTool<any, any>[] {
    return Array.from(this.byName.values()).map((def) => def.build(ctx))
  }
}
