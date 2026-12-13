/**
 * Chat ports: the interfaces the chat domain and use cases depend on.
 * Adapters in `../data` and the state store in `../presentation/state`
 * implement them; `../module.ts` wires them together.
 */
import { Unsubscribe } from '@/shared/domain/ports';

import { ChatTurn, Conversation, ConversationMap, Rating } from './Conversation';
import { ConnectionState, ReplyEvent, ReplyOptions, ReplyRequest } from './ReplyEvent';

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
  getConversation(conversationId: string): Conversation | undefined;
  getAll(): ConversationMap;
  /** Return undefined from `fn` to delete the conversation. */
  update(conversationId: string, fn: (c: Conversation | undefined) => Conversation | undefined): void;
  /** Merge restored conversations under any created since launch. */
  restore(conversations: ConversationMap): void;
  setConnection(state: ConnectionState): void;
}

/** Where per-request options come from (the preferences feature, wired in the app shell). */
export interface ReplyOptionsProvider {
  current(): ReplyOptions;
}

export type ReportReason = 'harmful' | 'sexual' | 'hateful' | 'wrong' | 'other';
export type RatingReason = 'out_of_character' | 'too_long' | 'didnt_understand' | 'inappropriate' | 'other';

/** Ratings and reports leave the device through this port (PRD FR-1.4, FR-4.4). */
export interface FeedbackGateway {
  rate(input: { messageId: string; characterId: string; value: Rating; reasons: readonly RatingReason[] }): Promise<void>;
  report(input: {
    messageId: string;
    characterId: string;
    reason: ReportReason;
    note?: string;
    excerpt: readonly ChatTurn[];
  }): Promise<void>;
}
