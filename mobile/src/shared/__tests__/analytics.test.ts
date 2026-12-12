import { ConsentGatedAnalytics, ConsoleAnalytics, noopAnalytics } from '../data/analytics';
import { AnalyticsEvent } from '../domain/analytics';

describe('analytics', () => {
  it('sends nothing without consent, and follows consent changes at once', () => {
    const seen: AnalyticsEvent[] = [];
    let consent = false;
    const analytics = new ConsentGatedAnalytics({ track: (e) => seen.push(e) }, () => consent);
    analytics.track({ name: 'message_sent', characterId: 'nova' });
    consent = true;
    analytics.track({ name: 'message_sent', characterId: 'nova' });
    expect(seen).toHaveLength(1);
  });

  it('the console and no-op adapters accept events', () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    new ConsoleAnalytics().track({ name: 'reply_regenerated', characterId: 'nova' });
    noopAnalytics.track({ name: 'reply_regenerated', characterId: 'nova' });
    expect(info).toHaveBeenCalledTimes(1);
    info.mockRestore();
  });

  it('no event type has a field that could carry what the user wrote', () => {
    // Checked by the type checker: adding such a field to any event breaks `npm run typecheck`.
    type EventKeys = AnalyticsEvent extends infer E ? (E extends unknown ? keyof E : never) : never;
    type FreeText = Extract<EventKeys, 'text' | 'content' | 'message' | 'note' | 'body' | 'prompt' | 'reply'>;
    const noFreeText: [FreeText] extends [never] ? true : false = true;
    expect(noFreeText).toBe(true);
  });
});
