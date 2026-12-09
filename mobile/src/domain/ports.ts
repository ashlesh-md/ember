/**
 * Ports: interfaces the domain/application layers depend on. Concrete
 * implementations live in the data layer (adapters) and the presentation
 * state layer, and are wired together only in the DI composition root.
 */
import { Character } from './entities/Character';
import { Conversation, ConversationMap } from './entities/Conversation';
import { ConnectionState, ReplyEvent, ReplyRequest } from './entities/ReplyEvent';

export type Unsubscribe = () => void;

export interface CharacterRepository {
  /** Fresh catalog from the network, falling back to the last cached copy. */
  getAll(): Promise<Character[]>;
}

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

export interface IdGenerator {
  next(prefix: string): string;
}

export interface Clock {
  now(): number;
}
