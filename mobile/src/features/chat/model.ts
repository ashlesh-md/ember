export type MessageStatus =
  | 'pending' // assistant placeholder: request sent, waiting for first token
  | 'streaming'
  | 'done'
  | 'cancelled'
  | 'error';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  status: MessageStatus;
  /** Assistant messages: the request that produced them. */
  requestId?: string;
  /** Last applied delta sequence number, used to drop duplicates. */
  lastSeq?: number;
  error?: { message: string; retryable: boolean };
}

export interface Conversation {
  characterId: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export function newId(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function isInFlight(m: ChatMessage): boolean {
  return m.status === 'pending' || m.status === 'streaming';
}
