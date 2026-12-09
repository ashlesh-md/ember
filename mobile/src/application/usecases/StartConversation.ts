import { Character } from '@/domain/entities/Character';
import { ChatStateStore, Clock, IdGenerator } from '@/domain/ports';
import { createConversation } from '@/domain/rules/conversationRules';

/** Open a chat: creates it with the character's greeting the first time, otherwise a no-op. */
export class StartConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(character: Pick<Character, 'id' | 'greeting'>): void {
    this.state.update(
      character.id,
      (c) => c ?? createConversation(character.id, character.greeting, this.ids.next('m_'), this.clock.now()),
    );
  }
}
