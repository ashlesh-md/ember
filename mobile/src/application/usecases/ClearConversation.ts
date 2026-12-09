import { Character } from '@/domain/entities/Character';
import { ChatStateStore } from '@/domain/ports';

import { CancelReply } from './CancelReply';
import { StartConversation } from './StartConversation';

/** Start over: stop any reply, wipe the history, and greet again. */
export class ClearConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly cancelReply: CancelReply,
    private readonly startConversation: StartConversation,
  ) {}

  execute(character: Pick<Character, 'id' | 'greeting'>): void {
    this.cancelReply.execute(character.id);
    this.state.update(character.id, () => undefined);
    this.startConversation.execute(character);
  }
}
