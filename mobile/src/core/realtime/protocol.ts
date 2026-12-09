/**
 * WebSocket wire protocol. Mirrors backend/app/chat/protocol.py.
 * Discriminated unions give exhaustive, type-safe handling of every frame.
 */

export interface WireTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type ClientFrame =
  | { type: 'chat.send'; request_id: string; character_id: string; messages: WireTurn[] }
  | { type: 'chat.cancel'; request_id: string }
  | { type: 'ping' };

export type ServerFrame =
  | { type: 'chat.started'; request_id: string }
  | { type: 'chat.delta'; request_id: string; seq: number; text: string }
  | { type: 'chat.completed'; request_id: string; stop_reason: string | null; output_tokens: number }
  | { type: 'chat.error'; request_id?: string; code: string; message: string; retryable: boolean }
  | { type: 'pong' };

const SERVER_TYPES = new Set(['chat.started', 'chat.delta', 'chat.completed', 'chat.error', 'pong']);

/** Parse untrusted socket data. Returns null for anything we don't understand. */
export function parseServerFrame(data: unknown): ServerFrame | null {
  if (typeof data !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(data);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'type' in parsed &&
      SERVER_TYPES.has((parsed as { type: unknown }).type as string)
    ) {
      return parsed as ServerFrame;
    }
  } catch {
    // fall through
  }
  return null;
}
