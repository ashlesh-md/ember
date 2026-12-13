import { Analytics } from '@/shared/domain/analytics';
import { Clock, IdGenerator } from '@/shared/domain/ports';
import { addUserTurn, hasReplyInFlight, normaliseUserText } from '../domain/conversationRules';

import { ReplyDeps, requestReply } from './requestReply';

export type SendResult = 'sent' | 'empty' | 'busy' | 'no_conversation';

export class SendMessage {
  constructor(
    private readonly deps: ReplyDeps,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly analytics: Analytics,
  ) {}

  execute(conversationId: string, rawText: string): SendResult {
    const text = normaliseUserText(rawText);
    if (!text) return 'empty';
    const { state } = this.deps;
    const convo = state.getConversation(conversationId);
    if (!convo) return 'no_conversation';
    if (hasReplyInFlight(convo)) return 'busy'; // one reply at a time per conversation

    const requestId = this.ids.next('r_');
    state.update(conversationId, (c) =>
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
    requestReply(this.deps, conversationId, requestId);
    this.analytics.track({ name: 'message_sent', characterId: convo.characterId });
    return 'sent';
  }
}
