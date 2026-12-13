import { chatDate } from '../presentation/chatDate';

describe('chatDate', () => {
  const now = new Date(2026, 11, 13, 18, 30).getTime();

  it('shows the time for today', () => {
    expect(chatDate(new Date(2026, 11, 13, 9, 5).getTime(), now, 'en-US')).toMatch(/9:05/);
  });

  it('shows day and month this year, and the year before that', () => {
    expect(chatDate(new Date(2026, 2, 4).getTime(), now, 'en-US')).toBe('Mar 4');
    expect(chatDate(new Date(2025, 2, 4).getTime(), now, 'en-US')).toBe('Mar 4, 2025');
  });
});
