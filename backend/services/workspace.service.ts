import fs from 'node:fs/promises'
import path from 'node:path'
import type { SettingsRepository } from '../db/repositories/settings.repository.js'
import { expandHomePath } from '../tools/fs/path-guard.js'

const KEY_WORKSPACE = 'workspace_root'
const KEY_ACTIVE_MODEL = 'active_model_id'
const KEY_FALLBACK_MODEL = 'fallback_model_id'

/**
 * Servicio de configuración persistente en SQLite (directorio de escritura y modelos).
 */
export class WorkspaceService {
  constructor(
    private readonly settingsRepo: SettingsRepository,
    private readonly defaultWorkspaceRoot: string
  ) {}

  getWorkspaceRoot(): string {
    return this.settingsRepo.get(KEY_WORKSPACE) || this.defaultWorkspaceRoot
  }

  getActiveModelId(fallback: string): string {
    return this.settingsRepo.get(KEY_ACTIVE_MODEL) || fallback
  }

  getFallbackModelId(fallback: string): string {
    return this.settingsRepo.get(KEY_FALLBACK_MODEL) || fallback
  }

  setModels(primaryModelId: string, fallbackModelId?: string): void {
    this.settingsRepo.set(KEY_ACTIVE_MODEL, primaryModelId)
    if (fallbackModelId) {
      this.settingsRepo.set(KEY_FALLBACK_MODEL, fallbackModelId)
    }
  }

  async updateWorkspaceRoot(rawPath: string): Promise<{ valid: boolean; workspaceRoot: string; message: string }> {
    const expanded = path.resolve(expandHomePath(rawPath))
    try {
      await fs.mkdir(expanded, { recursive: true })
      const stat = await fs.stat(expanded)
      if (!stat.isDirectory()) {
        return {
          valid: false,
          workspaceRoot: this.getWorkspaceRoot(),
          message: 'La ruta indicada no es un directorio.',
        }
      }
      const real = await fs.realpath(expanded)
      this.settingsRepo.set(KEY_WORKSPACE, real)
      return {
        valid: true,
        workspaceRoot: real,
        message: `Escritura autorizada en ${real}`,
      }
    } catch (err) {
      return {
        valid: false,
        workspaceRoot: this.getWorkspaceRoot(),
        message: err instanceof Error ? err.message : 'Directorio inválido.',
      }
    }
  }
}
