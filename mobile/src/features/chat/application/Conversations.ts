import { Analytics } from '@/shared/domain/analytics';
import { Clock, IdGenerator } from '@/shared/domain/ports';
import { ChatPartner } from '../domain/Conversation';
import { hasUserTurn, latestFor } from '../domain/conversationList';
import { createConversation, refreshGreeting } from '../domain/conversationRules';
import { ChatStateStore } from '../domain/ports';

import { CancelReply } from './CancelReply';

/** Creates a chat that starts with the character's greeting. */
function create(state: ChatStateStore, ids: IdGenerator, clock: Clock, character: ChatPartner): string {
  const id = ids.next('c_');
  state.update(id, () => createConversation(id, character.id, character.greeting, ids.next('m_'), clock.now()));
  return id;
}

/**
 * Open a chat with a character and return its id: the one asked for if it is
 * still there, else the most recent one, else a new one. A chat with only the
 * greeting gets the greeting in the catalog's current language.
 */
export class OpenConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(character: ChatPartner, conversationId?: string): string {
    const asked = conversationId ? this.state.getConversation(conversationId) : undefined;
    const convo = asked?.characterId === character.id ? asked : latestFor(this.state.getAll(), character.id);
    if (!convo) return create(this.state, this.ids, this.clock, character);
    this.state.update(convo.id, (c) => (c ? refreshGreeting(c, character.greeting) : c));
    return convo.id;
  }
}

/**
 * "New chat" (PRD FR-7.1): a fresh chat; earlier ones stay in the chat list.
 * If the latest chat is still untouched it is reused, so tapping twice doesn't
 * leave empty chats behind.
 */
export class NewConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly analytics: Analytics,
  ) {}

  execute(character: ChatPartner): string {
    const latest = latestFor(this.state.getAll(), character.id);
    if (latest && !hasUserTurn(latest)) return latest.id;
    this.analytics.track({ name: 'conversation_created', characterId: character.id });
    return create(this.state, this.ids, this.clock, character);
  }
}

/** Delete a chat for good (PRD FR-7.3); a reply still streaming into it is stopped first. */
export class DeleteConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly cancelReply: CancelReply,
    private readonly analytics: Analytics,
  ) {}

  execute(conversationId: string): void {
    const convo = this.state.getConversation(conversationId);
    if (!convo) return;
    this.cancelReply.execute(conversationId);
    this.state.update(conversationId, () => undefined);
    this.analytics.track({ name: 'conversation_deleted', characterId: convo.characterId });
  }
}

/** Pin or unpin a chat (PRD FR-7.3). Pinning doesn't count as activity, so it never reorders the rest. */
export class PinConversation {
  constructor(
    private readonly state: ChatStateStore,
    private readonly analytics: Analytics,
  ) {}

  execute(conversationId: string, pinned: boolean): void {
    const convo = this.state.getConversation(conversationId);
    if (!convo || !!convo.pinned === pinned) return;
    this.state.update(conversationId, (c) => (c ? { ...c, pinned: pinned || undefined } : c));
    this.analytics.track({ name: 'conversation_pinned', characterId: convo.characterId, pinned });
  }
}
