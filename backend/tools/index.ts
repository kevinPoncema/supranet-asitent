import { deleteOrMoveTool } from './fs/delete-or-move.js'
import { editFileTool } from './fs/edit-file.js'
import { listDirTool } from './fs/list-dir.js'
import { readFileTool } from './fs/read-file.js'
import { findFilesTool, grepTextTool } from './fs/search.js'
import { writeFileTool } from './fs/write-file.js'
import { gitDiffTool, gitLogTool, gitStatusTool } from './git/git-readonly.js'
import { memoryReadTool, memorySaveTool } from './memory/notes.js'
import { runCommandTool } from './shell/run-command.js'
import { systemMetricsTool } from './system/metrics.js'
import { fetchUrlTool, webSearchTool } from './web/oracle.js'
import type { BatnetTool } from './types.js'

/** Exportación declarativa por dominio para importar herramientas sin verbosidad. */
export const fsTools: BatnetTool[] = [
  listDirTool,
  findFilesTool,
  grepTextTool,
  readFileTool,
  editFileTool,
  writeFileTool,
  deleteOrMoveTool,
]

export const shellTools: BatnetTool[] = [runCommandTool]
export const gitTools: BatnetTool[] = [gitStatusTool, gitDiffTool, gitLogTool]
export const systemTools: BatnetTool[] = [systemMetricsTool]
export const webTools: BatnetTool[] = [fetchUrlTool, webSearchTool]
export const memoryTools: BatnetTool[] = [memoryReadTool, memorySaveTool]

/** Colección completa de herramientas locales propias de BATNET. */
export const batnetTools: BatnetTool[] = [
  ...fsTools,
  ...shellTools,
  ...gitTools,
  ...systemTools,
  ...webTools,
  ...memoryTools,
]
