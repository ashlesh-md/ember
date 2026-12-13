import { ChatGateway, ChatStateStore, ReplyOptionsProvider } from '../domain/ports';
import { applyReplyEvent, toHistory } from '../domain/conversationRules';

import { PendingReplies } from './PendingReplies';

export interface ReplyDeps {
  state: ChatStateStore;
  gateway: ChatGateway;
  pending: PendingReplies;
  options: ReplyOptionsProvider;
}

/** Shared by every use case that asks for a reply: send, retry, regenerate, edit. */
export function requestReply({ state, gateway, pending, options }: ReplyDeps, conversationId: string, requestId: string): void {
  const convo = state.getConversation(conversationId);
  if (!convo) return;

  pending.add(requestId, conversationId);
  const accepted = gateway.requestReply({
    requestId,
    characterId: convo.characterId,
    history: toHistory(convo),
    options: options.current(),
  });
  if (!accepted) {
    pending.remove(requestId);
    state.update(conversationId, (c) =>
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
