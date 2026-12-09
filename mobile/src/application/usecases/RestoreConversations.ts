import { Conversation } from '@/domain/entities/Conversation';
import { ChatStateStore, ConversationRepository } from '@/domain/ports';
import { failInFlight } from '@/domain/rules/conversationRules';

/** Load saved chats at launch. Replies that were mid-stream when the app died become retryable errors. */
export class RestoreConversations {
  constructor(
    private readonly repository: ConversationRepository,
    private readonly state: ChatStateStore,
  ) {}

  async execute(): Promise<void> {
    const saved = await this.repository.loadAll();
    const restored: Record<string, Conversation> = {};
    for (const [id, convo] of Object.entries(saved)) {
      restored[id] = failInFlight(convo, 'Reply was interrupted.');
    }
    this.state.restore(restored);
  }
}
