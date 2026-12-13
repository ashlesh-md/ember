import { ChatTurn, Helpline } from './Conversation';

/**
 * What can happen to a reply while it streams. These are domain events: the
 * data layer translates the WebSocket wire format into them, so the business
 * rules never see JSON frames or transport details.
 */
export type ReplyEvent =
  | { readonly kind: 'started'; readonly requestId: string }
  | { readonly kind: 'delta'; readonly requestId: string; readonly seq: number; readonly text: string }
  | { readonly kind: 'completed'; readonly requestId: string; readonly stopReason: StopReason }
  | { readonly kind: 'crisis'; readonly requestId: string; readonly helplines: readonly Helpline[] }
  | {
      readonly kind: 'failed';
      readonly requestId: string;
      readonly code: string;
      readonly message: string;
      readonly retryable: boolean;
    };

export type StopReason = 'end_turn' | 'max_tokens' | 'refusal' | 'cancelled' | 'other';

export type ConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

/** Per-request settings that come from the user's preferences. */
export interface ReplyOptions {
  readonly romance: boolean;
  /** Language the character replies in (PRD FR-12.1). */
  readonly language?: string;
  readonly country?: string;
  readonly deviceId?: string;
}

export interface ReplyRequest {
  readonly requestId: string;
  readonly characterId: string;
  readonly history: readonly ChatTurn[];
  readonly options: ReplyOptions;
}
