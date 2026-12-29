import type { ChatMessage, ChatSummary } from '../contracts/batnet-ws.js'
import type { ChatRepository } from '../db/repositories/chat.repository.js'
import type { MessageRepository } from '../db/repositories/message.repository.js'

/**
 * Servicio de dominio para la gestión de chats persistentes en SQLite.
 * Coordina `ChatRepository` y `MessageRepository` y mantiene el chat activo.
 */
export class ChatService {
  private activeChatId: string | null = null

  constructor(
    private readonly chatRepo: ChatRepository,
    private readonly messageRepo: MessageRepository
  ) {}

  ensureActiveChat(defaultModelId?: string): ChatSummary {
    const existing = this.chatRepo.list()
    if (existing.length > 0) {
      this.activeChatId = existing[0].id
      return existing[0]
    }
    return this.createChat('Nueva sesión', defaultModelId)
  }

  getActiveChatId(): string | null {
    return this.activeChatId
  }

  listChats(): ChatSummary[] {
    return this.chatRepo.list()
  }

  getMessages(chatId: string): ChatMessage[] {
    return this.messageRepo.listByChat(chatId)
  }

  getActiveMessages(): ChatMessage[] {
    if (!this.activeChatId) return []
    return this.messageRepo.listByChat(this.activeChatId)
  }

  createChat(title = 'Nuevo chat', modelId?: string): ChatSummary {
    const cleanTitle = title.trim().slice(0, 80) || 'Nuevo chat'
    const id = `chat-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`
    const created = this.chatRepo.create({ id, title: cleanTitle, modelId })
    this.activeChatId = created.id
    return created
  }

  selectChat(chatId: string): { chat: ChatSummary; messages: ChatMessage[] } | null {
    const chat = this.chatRepo.getById(chatId)
    if (!chat) return null
    this.activeChatId = chat.id
    return { chat, messages: this.messageRepo.listByChat(chat.id) }
  }

  renameChat(chatId: string, title: string): ChatSummary | null {
    const clean = title.trim().slice(0, 80)
    if (!clean) return null
    const ok = this.chatRepo.rename(chatId, clean)
    return ok ? this.chatRepo.getById(chatId) : null
  }

  deleteChat(chatId: string, fallbackModelId?: string): {
    chats: ChatSummary[]
    activeChatId: string
    messages: ChatMessage[]
  } {
    this.chatRepo.delete(chatId)
    const remaining = this.chatRepo.list()
    if (remaining.length === 0) {
      const created = this.createChat('Nuevo chat', fallbackModelId)
      return { chats: [created], activeChatId: created.id, messages: [] }
    }
    if (this.activeChatId === chatId) {
      this.activeChatId = remaining[0].id
    }
    const nextActive = this.activeChatId ?? remaining[0].id
    return {
      chats: remaining,
      activeChatId: nextActive,
      messages: this.messageRepo.listByChat(nextActive),
    }
  }

  recordMessage(chatId: string, msg: ChatMessage): void {
    this.messageRepo.create(chatId, msg)
    this.chatRepo.touch(chatId)

    // Auto-titular si es el primer mensaje del operador y aún tiene nombre por defecto
    if (msg.role === 'operator') {
      const chat = this.chatRepo.getById(chatId)
      if (chat && (chat.title === 'Nuevo chat' || chat.title === 'Nueva sesión')) {
        const autoTitle = msg.content.trim().replace(/\s+/g, ' ').slice(0, 42)
        if (autoTitle) this.chatRepo.rename(chatId, autoTitle)
      }
    }
  }

  editMessage(chatId: string, messageId: string, content: string): ChatMessage[] | null {
    const clean = content.trim()
    if (!clean) return null
    const ok = this.messageRepo.updateContent(chatId, messageId, clean)
    if (!ok) return null
    this.chatRepo.touch(chatId)
    return this.messageRepo.listByChat(chatId)
  }

  updateChatModel(chatId: string, modelId: string): void {
    this.chatRepo.updateModel(chatId, modelId)
  }
}
