import { WS_URL } from '@/core/config';
import { RealtimeClient } from '@/core/realtime/RealtimeClient';

import { useChatStore } from './chatStore';
import {
  activeRequestId,
  addUserTurn,
  applyServerFrame,
  cancelRequest,
  createConversation,
  failInFlight,
  prepareRetry,
  toWireHistory,
} from './conversationReducer';
import { newId } from './model';

/**
 * Application service (Mediator between transport and state).
 * Screens call intent methods (send / cancel / retry); this class turns them into
 * protocol frames and turns server frames back into state transitions.
 */
export class ChatService {
  /** request_id -> character_id, so incoming frames find their conversation. */
  private readonly requests = new Map<string, string>();

  constructor(private readonly client: RealtimeClient) {
    client.onFrame((frame) => {
      if (frame.type === 'pong') return;
      const rid = frame.request_id;
      if (!rid) return;
      const characterId = this.requests.get(rid);
      if (!characterId) return;
      useChatStore.getState().update(characterId, (c) => (c ? applyServerFrame(c, frame) : c));
      if (frame.type === 'chat.completed' || frame.type === 'chat.error') this.requests.delete(rid);
    });

    client.onStateChange((state) => {
      useChatStore.getState().setConnection(state);
      if (state === 'reconnecting' && this.requests.size > 0) {
        // The server drops generations when the socket closes; offer retry instead of a frozen bubble.
        const affected = new Set(this.requests.values());
        this.requests.clear();
        affected.forEach((cid) =>
          useChatStore.getState().update(cid, (c) => (c ? failInFlight(c, 'Connection lost.') : c)),
        );
      }
    });
  }

  start(): void {
    this.client.connect();
  }

  stop(): void {
    this.client.disconnect();
  }

  ensureConversation(characterId: string, greeting: string): void {
    useChatStore.getState().update(characterId, (c) => c ?? createConversation(characterId, greeting));
  }

  send(characterId: string, text: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    const store = useChatStore.getState();
    if (activeRequestId(store.conversations[characterId])) return; // one reply at a time

    const requestId = newId('r_');
    store.update(characterId, (c) => (c ? addUserTurn(c, trimmed, requestId) : c));
    this.dispatch(characterId, requestId);
  }

  retry(characterId: string, messageId: string): void {
    const requestId = newId('r_');
    useChatStore.getState().update(characterId, (c) => (c ? prepareRetry(c, messageId, requestId) : c));
    this.dispatch(characterId, requestId);
  }

  cancel(characterId: string): void {
    const rid = activeRequestId(useChatStore.getState().conversations[characterId]);
    if (!rid) return;
    this.requests.delete(rid);
    this.client.dropQueued((f) => f.type === 'chat.send' && f.request_id === rid);
    this.client.send({ type: 'chat.cancel', request_id: rid });
    useChatStore.getState().update(characterId, (c) => (c ? cancelRequest(c, rid) : c));
  }

  private dispatch(characterId: string, requestId: string): void {
    const convo = useChatStore.getState().conversations[characterId];
    if (!convo) return;
    this.requests.set(requestId, characterId);
    const queued = this.client.send({
      type: 'chat.send',
      request_id: requestId,
      character_id: characterId,
      messages: toWireHistory(convo),
    });
    if (!queued) {
      this.requests.delete(requestId);
      useChatStore.getState().update(characterId, (c) =>
        c ? applyServerFrame(c, { type: 'chat.error', request_id: requestId, code: 'offline', message: "You're offline.", retryable: true }) : c,
      );
    }
  }
}

export const chatService = new ChatService(new RealtimeClient({ url: WS_URL }));
