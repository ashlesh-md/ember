import { Clock, IdGenerator } from '@/shared/domain/ports';
import { ChatGateway, ChatStateStore } from '../domain/ports';
import { addUserTurn, hasReplyInFlight, normaliseUserText } from '../domain/conversationRules';

import { PendingReplies } from './PendingReplies';
import { requestReply } from './requestReply';

export type SendResult = 'sent' | 'empty' | 'busy' | 'no_conversation';

export class SendMessage {
  constructor(
    private readonly state: ChatStateStore,
    private readonly gateway: ChatGateway,
    private readonly pending: PendingReplies,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(characterId: string, rawText: string): SendResult {
    const text = normaliseUserText(rawText);
    if (!text) return 'empty';
    const convo = this.state.getConversation(characterId);
    if (!convo) return 'no_conversation';
    if (hasReplyInFlight(convo)) return 'busy'; // one reply at a time per conversation

    const requestId = this.ids.next('r_');
    this.state.update(characterId, (c) =>
      c
        ? addUserTurn(c, {
            text,
            requestId,
            userMessageId: this.ids.next('m_'),
            replyMessageId: this.ids.next('m_'),
            now: this.clock.now(),
          })
        : c,
    );
    requestReply({ state: this.state, gateway: this.gateway, pending: this.pending }, characterId, requestId);
    return 'sent';
  }
}
