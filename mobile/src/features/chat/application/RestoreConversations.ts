import { Conversation } from '../domain/Conversation';
import { ChatStateStore, ConversationRepository } from '../domain/ports';
import { failInFlight } from '../domain/conversationRules';

/**
 * Load saved chats at launch. Replies that were mid-stream when the app died
 * become retryable errors. If storage fails, the app starts with no history.
 */
export class RestoreConversations {
  constructor(
    private readonly repository: ConversationRepository,
    private readonly state: ChatStateStore,
  ) {}

  async execute(): Promise<void> {
    let saved: Awaited<ReturnType<ConversationRepository['loadAll']>> = {};
    try {
      saved = await this.repository.loadAll();
    } catch {
      // Never block startup on storage: the app waits for this before it connects,
      // so a failure here would otherwise leave it on a spinner forever.
    }
    const restored: Record<string, Conversation> = {};
    for (const [id, convo] of Object.entries(saved)) {
      restored[id] = failInFlight(convo, 'Reply was interrupted.', 'interrupted');
    }
    this.state.restore(restored);
  }
}
