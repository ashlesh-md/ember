import { ConnectionState, ReplyEvent, StopReason } from '../../domain/ReplyEvent';
import { Unsubscribe } from '@/shared/domain/ports';
import { ChatGateway } from '../../domain/ports';

import { ServerFrame } from './protocol';
import { RealtimeClient } from './RealtimeClient';

const STOP_REASONS: readonly StopReason[] = ['end_turn', 'max_tokens', 'refusal', 'cancelled'];

/** Wire frame -> domain event. Returns null for frames with no domain meaning. */
export function toReplyEvent(frame: ServerFrame): ReplyEvent | null {
  switch (frame.type) {
    case 'chat.started':
      return { kind: 'started', requestId: frame.request_id };
    case 'chat.delta':
      return { kind: 'delta', requestId: frame.request_id, seq: frame.seq, text: frame.text };
    case 'chat.completed': {
      const reason = STOP_REASONS.find((r) => r === frame.stop_reason) ?? 'other';
      return { kind: 'completed', requestId: frame.request_id, stopReason: reason };
    }
    case 'chat.safety':
      return {
        kind: 'crisis',
        requestId: frame.request_id,
        helplines: frame.helplines.map((h) => ({ name: h.name, phone: h.phone, url: h.url })),
      };
    case 'chat.error':
      return frame.request_id
        ? { kind: 'failed', requestId: frame.request_id, code: frame.code, message: frame.message, retryable: frame.retryable }
        : null;
    case 'pong':
      return null;
  }
}

/** Adapter: implements the domain ChatGateway port on top of the WebSocket client. */
export class WebSocketChatGateway implements ChatGateway {
  constructor(private readonly client: RealtimeClient) {}

  connect(): void {
    this.client.connect();
  }

  disconnect(): void {
    this.client.disconnect();
  }

  requestReply({ requestId, characterId, history, options }: Parameters<ChatGateway['requestReply']>[0]): boolean {
    return this.client.send({
      type: 'chat.send',
      request_id: requestId,
      character_id: characterId,
      messages: history.map((t) => ({ role: t.role, content: t.content })),
      romance: options.romance,
      ...(options.language ? { lang: options.language } : {}),
      ...(options.country ? { country: options.country } : {}),
      ...(options.deviceId ? { device_id: options.deviceId } : {}),
    });
  }

  cancelReply(requestId: string): void {
    // If the request never left the outbox, drop it instead of sending both.
    this.client.dropQueued((f) => f.type === 'chat.send' && f.request_id === requestId);
    this.client.send({ type: 'chat.cancel', request_id: requestId });
  }

  onEvent(listener: (event: ReplyEvent) => void): Unsubscribe {
    return this.client.onFrame((frame) => {
      const event = toReplyEvent(frame);
      if (event) listener(event);
    });
  }

  onConnectionChange(listener: (state: ConnectionState) => void): Unsubscribe {
    return this.client.onStateChange(listener);
  }
}
