import { backoffDelay } from '../data/realtime/backoff';

describe('backoffDelay', () => {
  it('grows exponentially and is capped', () => {
    const mid = { random: () => 0.5 };
    expect(backoffDelay(0, mid)).toBe(375);
    expect(backoffDelay(1, mid)).toBe(750);
    expect(backoffDelay(10, mid)).toBe(11250);
  });

  it('stays within [exp/2, exp]', () => {
    expect(backoffDelay(2, { random: () => 0 })).toBe(1000);
    expect(backoffDelay(2, { random: () => 1 })).toBe(2000);
  });
});
