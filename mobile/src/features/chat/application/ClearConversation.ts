import { ChatPartner } from '../domain/Conversation';
import { ChatStateStore } from '../domain/ports';

import { CancelReply } from './CancelReply';
import { StartConversation } from './StartConversation';

/** Start over: stop any reply, wipe the history, and greet again. */
export class ClearConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly cancelReply: CancelReply,
    private readonly startConversation: StartConversation,
  ) {}

  execute(character: ChatPartner): void {
    this.cancelReply.execute(character.id);
    this.state.update(character.id, () => undefined);
    this.startConversation.execute(character);
  }
}
