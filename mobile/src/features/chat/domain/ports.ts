/**
 * Chat ports: the interfaces the chat domain and use cases depend on.
 * Adapters in `../data` and the state store in `../presentation/state`
 * implement them; `../module.ts` wires them together.
 */
import { Unsubscribe } from '@/shared/domain/ports';

import { Conversation, ConversationMap } from './Conversation';
import { ConnectionState, ReplyEvent, ReplyRequest } from './ReplyEvent';

export interface ConversationRepository {
  loadAll(): Promise<ConversationMap>;
  /** Fire-and-forget; implementations may batch writes. */
  saveAll(conversations: ConversationMap): void;
  /** Persist any batched writes now (app going to background). */
  flush(): Promise<void>;
}

/** Real-time transport for streamed replies. */
export interface ChatGateway {
  connect(): void;
  disconnect(): void;
  /** Returns false if the request could not be sent or queued. */
  requestReply(request: ReplyRequest): boolean;
  cancelReply(requestId: string): void;
  onEvent(listener: (event: ReplyEvent) => void): Unsubscribe;
  onConnectionChange(listener: (state: ConnectionState) => void): Unsubscribe;
}

/** Application state the use cases read and write (implemented by the UI state store). */
export interface ChatStateStore {
  getConversation(characterId: string): Conversation | undefined;
  getAll(): ConversationMap;
  update(characterId: string, fn: (c: Conversation | undefined) => Conversation | undefined): void;
  /** Merge restored conversations under any created since launch. */
  restore(conversations: ConversationMap): void;
  setConnection(state: ConnectionState): void;
}
