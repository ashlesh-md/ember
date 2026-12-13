import { ChatGateway, ChatStateStore } from '../domain/ports';
import { activeRequestId, cancelReply } from '../domain/conversationRules';

import { PendingReplies } from './PendingReplies';

export class CancelReply {
  constructor(
    private readonly state: ChatStateStore,
    private readonly gateway: ChatGateway,
    private readonly pending: PendingReplies,
  ) {}

  execute(conversationId: string): void {
    const requestId = activeRequestId(this.state.getConversation(conversationId));
    if (!requestId) return;
    this.pending.remove(requestId);
    this.gateway.cancelReply(requestId);
    this.state.update(conversationId, (c) => (c ? cancelReply(c, requestId) : c));
  }
}
