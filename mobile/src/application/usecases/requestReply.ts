import { ChatGateway, ChatStateStore } from '@/domain/ports';
import { applyReplyEvent, toHistory } from '@/domain/rules/conversationRules';

import { PendingReplies } from '../PendingReplies';

interface Deps {
  state: ChatStateStore;
  gateway: ChatGateway;
  pending: PendingReplies;
}

/** Shared by SendMessage and RetryReply: ask the gateway for a reply to the current history. */
export function requestReply({ state, gateway, pending }: Deps, characterId: string, requestId: string): void {
  const convo = state.getConversation(characterId);
  if (!convo) return;

  pending.add(requestId, characterId);
  const accepted = gateway.requestReply({ requestId, characterId, history: toHistory(convo) });
  if (!accepted) {
    pending.remove(requestId);
    state.update(characterId, (c) =>
      c
        ? applyReplyEvent(c, {
            kind: 'failed',
            requestId,
            code: 'offline',
            message: "You're offline.",
            retryable: true,
          })
        : c,
    );
  }
}
