import { Analytics } from '@/shared/domain/analytics';
import { Clock, IdGenerator } from '@/shared/domain/ports';
import { Rating } from '../domain/Conversation';
import {
  acknowledgeSafety,
  canEdit,
  canRegenerate,
  normaliseUserText,
  prepareEdit,
  prepareRegenerate,
  reportExcerpt,
  selectVersion,
  setRating,
  setReported,
} from '../domain/conversationRules';
import { ChatStateStore, FeedbackGateway, RatingReason, ReportReason } from '../domain/ports';

import { ReplyDeps, requestReply } from './requestReply';

/** PRD FR-4.2: a new version of the latest reply, streamed into the same bubble. */
export class RegenerateReply {
  constructor(
    private readonly deps: ReplyDeps,
    private readonly ids: IdGenerator,
    private readonly analytics: Analytics,
  ) {}

  execute(conversationId: string, messageId: string): boolean {
    const { state } = this.deps;
    if (!canRegenerate(state.getConversation(conversationId), messageId)) return false;
    const requestId = this.ids.next('r_');
    state.update(conversationId, (c) => (c ? prepareRegenerate(c, messageId, requestId) : c));
    requestReply(this.deps, conversationId, requestId);
    const characterId = state.getConversation(conversationId)?.characterId;
    if (characterId) this.analytics.track({ name: 'reply_regenerated', characterId });
    return true;
  }

  select(conversationId: string, messageId: string, index: number): void {
    this.deps.state.update(conversationId, (c) => (c ? selectVersion(c, messageId, index) : c));
  }
}

export type EditResult = 'sent' | 'empty' | 'not_allowed';

/** PRD FR-4.3: change the last message; the reply after it is asked for again. */
export class EditLastMessage {
  constructor(
    private readonly deps: ReplyDeps,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly analytics: Analytics,
  ) {}

  execute(conversationId: string, messageId: string, rawText: string): EditResult {
    const { state } = this.deps;
    const text = normaliseUserText(rawText);
    if (!text) return 'empty';
    if (!canEdit(state.getConversation(conversationId), messageId)) return 'not_allowed';
    const requestId = this.ids.next('r_');
    state.update(conversationId, (c) =>
      c ? prepareEdit(c, { messageId, text, requestId, replyMessageId: this.ids.next('m_'), now: this.clock.now() }) : c,
    );
    requestReply(this.deps, conversationId, requestId);
    const characterId = state.getConversation(conversationId)?.characterId;
    if (characterId) this.analytics.track({ name: 'message_edited', characterId });
    return 'sent';
  }
}

/** PRD FR-4.4: thumbs up or down. Saved locally at once; sending is best effort. */
export class RateReply {
  constructor(
    private readonly state: ChatStateStore,
    private readonly feedback: FeedbackGateway,
    private readonly analytics: Analytics,
  ) {}

  execute(conversationId: string, messageId: string, value: Rating, reasons: readonly RatingReason[] = []): void {
    const characterId = this.state.getConversation(conversationId)?.characterId;
    if (!characterId) return;
    this.state.update(conversationId, (c) => (c ? setRating(c, messageId, value) : c));
    this.analytics.track({ name: 'reply_rated', characterId, value });
    this.feedback.rate({ messageId, characterId, value, reasons }).catch(() => undefined);
  }
}

/**
 * PRD FR-1.4: report a reply. Hiding and sending are separate steps so the
 * screen can offer a short Undo before anything leaves the device.
 */
export class ReportMessage {
  constructor(
    private readonly state: ChatStateStore,
    private readonly feedback: FeedbackGateway,
    private readonly analytics: Analytics,
  ) {}

  hide(conversationId: string, messageId: string): void {
    this.state.update(conversationId, (c) => (c ? setReported(c, messageId, true) : c));
  }

  undo(conversationId: string, messageId: string): void {
    this.state.update(conversationId, (c) => (c ? setReported(c, messageId, false) : c));
  }

  /** Sends the report. Returns false if the message is gone or no longer hidden (undone). */
  async submit(conversationId: string, messageId: string, reason: ReportReason, note?: string): Promise<boolean> {
    const convo = this.state.getConversation(conversationId);
    const message = convo?.messages.find((m) => m.id === messageId);
    if (!convo || !message?.reported) return false;
    const { characterId } = convo;
    this.analytics.track({ name: 'message_reported', characterId, reason });
    try {
      await this.feedback.report({ messageId, characterId, reason, note, excerpt: reportExcerpt(convo, messageId) });
      return true;
    } catch {
      return false;
    }
  }
}

/** The user tapped "I'm safe for now" on a crisis card. */
export class AcknowledgeSafety {
  constructor(private readonly state: ChatStateStore) {}

  execute(conversationId: string, messageId: string): void {
    this.state.update(conversationId, (c) => (c ? acknowledgeSafety(c, messageId) : c));
  }
}
