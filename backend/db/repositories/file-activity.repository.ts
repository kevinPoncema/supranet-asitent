import type { DatabaseSync } from 'node:sqlite'
import type { FileActivityItem } from '../../contracts/batnet-ws.js'

interface FileRow {
  id: string
  action: 'LEER' | 'ESCRIBIR'
  path: string
  added: number | null
  removed: number | null
  created_at: string
}

export class FileActivityRepository {
  private readonly db: DatabaseSync

  constructor(db: DatabaseSync) {
    this.db = db
  }

  append(chatId: string | null, item: FileActivityItem): void {
    this.db
      .prepare(
        `INSERT INTO file_activity (id, chat_id, action, path, added, removed, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.id,
        chatId,
        item.action,
        item.path,
        item.added ?? null,
        item.removed ?? null,
        item.timestamp
      )
  }

  listRecent(limit = 20): FileActivityItem[] {
    const rows = this.db
      .prepare(
        `SELECT id, action, path, added, removed, created_at
         FROM file_activity
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(limit) as unknown as FileRow[]

    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      path: r.path,
      ...(r.added !== null ? { added: r.added } : {}),
      ...(r.removed !== null ? { removed: r.removed } : {}),
      relativeTime: r.created_at.slice(11, 16),
      timestamp: r.created_at,
    }))
  }
}
