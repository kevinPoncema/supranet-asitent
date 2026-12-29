import fs from 'node:fs/promises'
import path from 'node:path'

export interface PersistedSettings {
  workspaceRoot?: string
  activeModelId?: string
  fallbackModelId?: string
}

/**
 * Persistencia atómica en `backend/data/settings.json` para preferencias
 * editables desde la UI (directorio de escritura, modelo activo).
 */
export class SettingsStore {
  private readonly filePath: string

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'settings.json')
  }

  async read(): Promise<PersistedSettings> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as PersistedSettings
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {}
      return {}
    }
  }

  async write(next: PersistedSettings): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const tmp = `${this.filePath}.tmp`
    await fs.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
    await fs.rename(tmp, this.filePath)
  }
}
