import { HttpClient } from '@/shared/data/HttpClient';

import { FeedbackGateway } from '../domain/ports';

/** Ratings and reports over REST (backend /v1/ratings and /v1/reports). */
export class FeedbackGatewayImpl implements FeedbackGateway {
  constructor(private readonly http: HttpClient) {}

  async rate({ messageId, characterId, value, reasons }: Parameters<FeedbackGateway['rate']>[0]): Promise<void> {
    await this.http.postJson('/v1/ratings', { message_id: messageId, character_id: characterId, value, reasons });
  }

  async report({ messageId, characterId, reason, note, excerpt }: Parameters<FeedbackGateway['report']>[0]): Promise<void> {
    await this.http.postJson('/v1/reports', {
      message_id: messageId,
      character_id: characterId,
      reason,
      ...(note ? { note: note.slice(0, 500) } : {}),
      excerpt: excerpt.map((t) => ({ role: t.role, content: t.content.slice(0, 8000) })),
    });
  }
}
