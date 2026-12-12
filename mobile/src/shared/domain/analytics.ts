/**
 * Product analytics port (PRD F2, TRD TR-12).
 *
 * Events are a closed, typed set. None of them may carry message text: the
 * type has no free-text fields, and a test checks that it stays that way.
 */
export type AnalyticsEvent =
  | { name: 'onboarding_completed'; romance: boolean; analytics: boolean }
  | { name: 'message_sent'; characterId: string }
  | { name: 'reply_failed'; characterId: string; code: string }
  | { name: 'reply_regenerated'; characterId: string }
  | { name: 'message_edited'; characterId: string }
  | { name: 'reply_rated'; characterId: string; value: 1 | -1 }
  | { name: 'message_reported'; characterId: string; reason: string }
  | { name: 'safety_crisis_card_shown'; characterId: string };

export interface Analytics {
  track(event: AnalyticsEvent): void;
}
