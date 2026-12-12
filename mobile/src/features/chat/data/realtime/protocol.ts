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

/** Generous bound on one text delta; anything larger is treated as garbage. */
const MAX_DELTA_CHARS = 20_000;

type Json = Record<string, unknown>;
const isString = (v: unknown, max = 256): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const isSeq = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Field-level checks per frame type: the socket is untrusted input, so a missing or mistyped field drops the frame. */
const VALIDATORS: Record<ServerFrame['type'], (f: Json) => boolean> = {
  'chat.started': (f) => isString(f.request_id),
  'chat.delta': (f) =>
    isString(f.request_id) && isSeq(f.seq) && typeof f.text === 'string' && f.text.length <= MAX_DELTA_CHARS,
  'chat.completed': (f) => isString(f.request_id) && (f.stop_reason === null || typeof f.stop_reason === 'string'),
  'chat.error': (f) =>
    (f.request_id === undefined || isString(f.request_id)) &&
    isString(f.code) &&
    typeof f.message === 'string' &&
    typeof f.retryable === 'boolean',
  pong: () => true,
};

/** Parse untrusted socket data. Returns null for anything we don't understand. */
export function parseServerFrame(data: unknown): ServerFrame | null {
  if (typeof data !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const frame = parsed as Json;
  const type = frame.type;
  const validate = typeof type === 'string' && Object.hasOwn(VALIDATORS, type) ? VALIDATORS[type as ServerFrame['type']] : undefined;
  return validate?.(frame) ? (frame as unknown as ServerFrame) : null;
}
