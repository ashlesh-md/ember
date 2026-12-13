import { Analytics } from '@/shared/domain/analytics';
import { Unsubscribe } from '@/shared/domain/ports';
import { ChatGateway, ChatStateStore } from '../domain/ports';
import { applyReplyEvent, failInFlight } from '../domain/conversationRules';

import { PendingReplies } from './PendingReplies';

/**
 * Long-running use case: keeps application state in sync with the realtime
 * gateway for as long as the app is in the foreground.
 */
export class SyncReplyStream {
  private subscriptions: Unsubscribe[] = [];

  constructor(
    private readonly state: ChatStateStore,
    private readonly gateway: ChatGateway,
    private readonly pending: PendingReplies,
    private readonly analytics: Analytics,
  ) {}

  start(): void {
    if (this.subscriptions.length === 0) {
      this.subscriptions = [
        this.gateway.onEvent((event) => {
          const conversationId = this.pending.conversationFor(event.requestId);
          if (!conversationId) return; // cancelled locally, or not ours
          this.state.update(conversationId, (c) => (c ? applyReplyEvent(c, event) : c));
          if (event.kind === 'completed' || event.kind === 'failed') this.pending.remove(event.requestId);
          const characterId = this.state.getConversation(conversationId)?.characterId;
          if (!characterId) return; // deleted while the reply streamed
          if (event.kind === 'crisis') this.analytics.track({ name: 'safety_crisis_card_shown', characterId });
          if (event.kind === 'failed') this.analytics.track({ name: 'reply_failed', characterId, code: event.code });
        }),
        this.gateway.onConnectionChange((connection) => {
          this.state.setConnection(connection);
          if (connection === 'reconnecting' || connection === 'closed') this.failPending();
        }),
      ];
    }
    this.gateway.connect();
  }

  stop(): void {
    this.gateway.disconnect();
  }

  dispose(): void {
    this.stop();
    this.subscriptions.forEach((unsubscribe) => unsubscribe());
    this.subscriptions = [];
  }

  /** The server abandons generations when the socket drops: offer retry instead of a frozen bubble. */
  private failPending(): void {
    if (this.pending.size === 0) return;
    this.pending
      .drain()
      .forEach((conversationId) =>
        this.state.update(conversationId, (c) => (c ? failInFlight(c, 'Connection lost.', 'connection_lost') : c)),
      );
  }
}
