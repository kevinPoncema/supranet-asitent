import type { InvokableTool } from '@strands-agents/sdk'
import { batnetTools } from './index.js'
import type { BatnetTool, ToolExecutionContext } from './types.js'

export class ToolRegistryManager {
  private readonly byName: Map<string, BatnetTool>

  constructor(tools: BatnetTool[] = batnetTools) {
    this.byName = new Map(tools.map((def) => [def.name, def]))
  }

  getMetadata(toolName: string): BatnetTool | undefined {
    return this.byName.get(toolName)
  }

  listMetadata() {
    return [...this.byName.values()].map(
      ({ name, mcpServer, category, risk, requiresApproval, description }) => ({
        name,
        mcpServer,
        category,
        risk,
        requiresApproval,
        description,
      })
    )
  }

  buildSdkTools(ctx: ToolExecutionContext): InvokableTool<any, any>[] {
    return [...this.byName.values()].map((def) => def.build(ctx))
  }
}

export { batnetTools } from './index.js'
