import { IdGenerator } from '@/shared/domain/ports';
import { canRetry, prepareRetry } from '../domain/conversationRules';

import { ReplyDeps, requestReply } from './requestReply';

export class RetryReply {
  constructor(
    private readonly deps: ReplyDeps,
    private readonly ids: IdGenerator,
  ) {}

  execute(conversationId: string, messageId: string): boolean {
    const { state } = this.deps;
    if (!canRetry(state.getConversation(conversationId), messageId)) return false;
    const requestId = this.ids.next('r_');
    state.update(conversationId, (c) => (c ? prepareRetry(c, messageId, requestId) : c));
    requestReply(this.deps, conversationId, requestId);
    return true;
  }
}
