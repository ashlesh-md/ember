export type MessageRole = 'user' | 'assistant';

export type MessageStatus =
  | 'pending' // assistant placeholder: request sent, waiting for the first token
  | 'streaming'
  | 'done'
  | 'cancelled'
  | 'error';

export interface MessageError {
  readonly message: string;
  readonly retryable: boolean;
  /** Server error code, when known (e.g. blocked_input, daily_limit). */
  readonly code?: string;
}

export interface Helpline {
  readonly name: string;
  readonly phone?: string;
  readonly url?: string;
}

/** A safety moment attached to a reply (PRD FR-1.3). */
export interface SafetyNotice {
  readonly kind: 'crisis';
  readonly helplines: readonly Helpline[];
  /** The user tapped "I'm safe for now". */
  readonly acknowledged?: boolean;
}

export type Rating = 1 | -1;

export interface ChatMessage {
  readonly id: string;
  readonly role: MessageRole;
  readonly text: string;
  readonly createdAt: number;
  readonly status: MessageStatus;
  /** Assistant messages: the request that produced them. */
  readonly requestId?: string;
  /** Last applied stream sequence number, used to drop duplicates. */
  readonly lastSeq?: number;
  readonly error?: MessageError;
  /** Completed versions of this reply (regenerate, PRD FR-4.2); `text` is the selected one. */
  readonly versions?: readonly string[];
  readonly selectedVersion?: number;
  readonly rating?: Rating;
  readonly reported?: boolean;
  readonly safety?: SafetyNotice;
}

/** One chat with a character. A character can have many (PRD FR-7.1). */
export interface Conversation {
  readonly id: string;
  readonly characterId: string;
  readonly messages: readonly ChatMessage[];
  readonly updatedAt: number;
  /** Pinned chats sort first in the chat list (PRD FR-7.3). */
  readonly pinned?: boolean;
}

/** One turn of context sent to the model. */
export interface ChatTurn {
  readonly role: MessageRole;
  readonly content: string;
}

/** Every chat, keyed by conversation id. */
export type ConversationMap = Readonly<Record<string, Conversation>>;

export function isInFlight(m: ChatMessage): boolean {
  return m.status === 'pending' || m.status === 'streaming';
}

/** Who the conversation is with. Chat needs only this, not the full character catalog entry. */
export interface ChatPartner {
  id: string;
  greeting: string;
}
