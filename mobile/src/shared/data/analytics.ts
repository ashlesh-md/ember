import { Analytics, AnalyticsEvent } from '../domain/analytics';

/** Sends nothing until the user has agreed (PRD FR-2.4). */
export class ConsentGatedAnalytics implements Analytics {
  constructor(
    private readonly inner: Analytics,
    private readonly hasConsent: () => boolean,
  ) {}

  track(event: AnalyticsEvent): void {
    if (this.hasConsent()) this.inner.track(event);
  }
}

/** Development stand-in for PostHog: logs events so they can be checked by eye. */
export class ConsoleAnalytics implements Analytics {
  track(event: AnalyticsEvent): void {
    console.info('[analytics]', event.name, event);
  }
}

export const noopAnalytics: Analytics = { track: () => undefined };
