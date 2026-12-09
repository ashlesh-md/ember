import { ChatGateway, ChatStateStore } from '@/domain/ports';
import { activeRequestId, cancelReply } from '@/domain/rules/conversationRules';

import { PendingReplies } from '../PendingReplies';

export class CancelReply {
  constructor(
    private readonly state: ChatStateStore,
    private readonly gateway: ChatGateway,
    private readonly pending: PendingReplies,
  ) {}

  execute(characterId: string): void {
    const requestId = activeRequestId(this.state.getConversation(characterId));
    if (!requestId) return;
    this.pending.remove(requestId);
    this.gateway.cancelReply(requestId);
    this.state.update(characterId, (c) => (c ? cancelReply(c, requestId) : c));
  }
}
