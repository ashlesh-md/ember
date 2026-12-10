import { IdGenerator } from '@/shared/domain/ports';
import { ChatGateway, ChatStateStore } from '../domain/ports';
import { canRetry, prepareRetry } from '../domain/conversationRules';

import { PendingReplies } from './PendingReplies';
import { requestReply } from './requestReply';

export class RetryReply {
  constructor(
    private readonly state: ChatStateStore,
    private readonly gateway: ChatGateway,
    private readonly pending: PendingReplies,
    private readonly ids: IdGenerator,
  ) {}

  execute(characterId: string, messageId: string): boolean {
    if (!canRetry(this.state.getConversation(characterId), messageId)) return false;
    const requestId = this.ids.next('r_');
    this.state.update(characterId, (c) => (c ? prepareRetry(c, messageId, requestId) : c));
    requestReply({ state: this.state, gateway: this.gateway, pending: this.pending }, characterId, requestId);
    return true;
  }
}
