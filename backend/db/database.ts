import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * Conexión SQLite nativa de Node.js 24 (`node:sqlite` `DatabaseSync`).
 * Configura modo WAL, llaves foráneas e inicializa el esquema idempotente.
 */
export class BatnetDatabase {
  readonly db: DatabaseSync
  readonly dbPath: string

  constructor(dbPath: string) {
    this.dbPath = dbPath
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true })
    }
    this.db = new DatabaseSync(dbPath)
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA foreign_keys = ON;')
    this.migrate()
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        model_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('operator', 'assistant')),
        content TEXT NOT NULL,
        tools_json TEXT NOT NULL DEFAULT '[]',
        usage_json TEXT,
        display_time TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_messages_chat_created ON messages(chat_id, created_at);

      CREATE TABLE IF NOT EXISTS tool_logs (
        id TEXT PRIMARY KEY,
        chat_id TEXT,
        command_id TEXT,
        tool_call_id TEXT NOT NULL,
        mcp_server TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        category TEXT NOT NULL,
        phase TEXT NOT NULL CHECK(phase IN ('start', 'end')),
        status TEXT,
        duration_ms INTEGER,
        args_summary TEXT,
        result_summary TEXT,
        diff_json TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tool_logs_created ON tool_logs(created_at DESC);

      CREATE TABLE IF NOT EXISTS file_activity (
        id TEXT PRIMARY KEY,
        chat_id TEXT,
        action TEXT NOT NULL CHECK(action IN ('LEER', 'ESCRIBIR')),
        path TEXT NOT NULL,
        added INTEGER,
        removed INTEGER,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_file_activity_created ON file_activity(created_at DESC);

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `)
  }

  close(): void {
    this.db.close()
  }
}
