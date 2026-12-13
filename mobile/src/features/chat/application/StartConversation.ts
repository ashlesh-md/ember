import { ChatPartner } from '../domain/Conversation';
import { Clock, IdGenerator } from '@/shared/domain/ports';
import { ChatStateStore } from '../domain/ports';
import { createConversation, refreshGreeting } from '../domain/conversationRules';

/** Open a chat: creates it with the character's greeting the first time; an untouched chat gets the current greeting. */
export class StartConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(character: ChatPartner): void {
    this.state.update(character.id, (c) =>
      c
        ? refreshGreeting(c, character.greeting)
        : createConversation(character.id, character.greeting, this.ids.next('m_'), this.clock.now()),
    );
  }
}
