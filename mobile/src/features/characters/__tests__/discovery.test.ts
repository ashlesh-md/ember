import { Character } from '../domain/Character';
import {
  homeSections,
  isFiltering,
  isNew,
  matches,
  MAX_CONTINUE,
  NEW_FOR_MS,
  normalise,
  search,
  tagLabelsOf,
  tagsByPopularity,
} from '../domain/discovery';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 12);

const make = (id: string, over: Partial<Character> = {}): Character => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  tagline: '',
  avatarEmoji: '💬',
  accentColor: '#9B7BFF',
  greeting: 'Hi',
  tags: [],
  tagLabels: {},
  addedAt: NOW - 100 * DAY,
  ...over,
});

const nova = make('nova', { tagline: 'Starship navigator', tags: ['sci-fi', 'comforting'] });
const sage = make('sage', { tagline: 'Tea-house mentor', tags: ['wellness', 'mentor'] });
const mira = make('mira', { tagline: 'Backpacker, café lover', tags: ['travel', 'adventure'], addedAt: NOW - 11 * DAY });
const pixel = make('pixel', { tagline: 'Retro games', tags: ['games', 'adventure'], addedAt: NOW - 32 * DAY });
const juno = make('juno', { tagline: 'Study partner', tags: ['learning'], addedAt: NOW - 2 * DAY });
const all = [nova, sage, mira, pixel, juno];

describe('search', () => {
  it('matches every word against name, tagline and tags, ignoring case and accents', () => {
    expect(normalise('  CaFÉ ')).toBe('cafe');
    expect(matches(mira, { text: 'cafe', tag: null })).toBe(true);
    expect(matches(nova, { text: 'STAR navigator', tag: null })).toBe(true);
    expect(matches(nova, { text: 'star tea', tag: null })).toBe(false);
    expect(matches(sage, { text: 'mentor', tag: null })).toBe(true);
  });

  it('filters by tag exactly, combined with text', () => {
    expect(search(all, { text: '', tag: 'adventure' }).map((c) => c.id)).toEqual(['mira', 'pixel']);
    expect(search(all, { text: 'retro', tag: 'adventure' }).map((c) => c.id)).toEqual(['pixel']);
    expect(search(all, { text: '', tag: 'advent' })).toEqual([]);
  });

  it('puts name matches first, then keeps catalog order', () => {
    const team = [make('alpha', { tagline: 'friend of mi' }), make('mia'), make('beta', { tagline: 'mi too' })];
    expect(search(team, { text: 'mi', tag: null }).map((c) => c.id)).toEqual(['mia', 'alpha', 'beta']);
    expect(search(all, { text: '   ', tag: null })).toHaveLength(all.length);
  });

  it('knows when a filter is active', () => {
    expect(isFiltering({ text: '  ', tag: null })).toBe(false);
    expect(isFiltering({ text: 'x', tag: null })).toBe(true);
    expect(isFiltering({ text: '', tag: 'games' })).toBe(true);
  });
});

describe('tagsByPopularity', () => {
  it('orders by how many characters use a tag, then alphabetically', () => {
    expect(tagsByPopularity(all)).toEqual([
      'adventure',
      'comforting',
      'games',
      'learning',
      'mentor',
      'sci-fi',
      'travel',
      'wellness',
    ]);
    expect(tagsByPopularity([])).toEqual([]);
  });
});

describe('isNew', () => {
  it('is new for 30 days after joining, never for unknown or future dates', () => {
    expect(isNew(mira, NOW)).toBe(true);
    expect(isNew(make('edge', { addedAt: NOW - NEW_FOR_MS }), NOW)).toBe(true);
    expect(isNew(pixel, NOW)).toBe(false);
    expect(isNew(make('x', { addedAt: 0 }), NOW)).toBe(false);
    expect(isNew(make('y', { addedAt: NOW + DAY }), NOW)).toBe(false);
  });
});

describe('homeSections', () => {
  it('shows recent chats, then new characters, then everyone else, each once', () => {
    const sections = homeSections(
      all,
      [
        { characterId: 'sage', at: 5 },
        { characterId: 'mira', at: 9 },
        { characterId: 'gone', at: 10 }, // no longer in the catalog
      ],
      NOW,
    );
    expect(sections.continueChatting.map((c) => c.id)).toEqual(['mira', 'sage']);
    expect(sections.newest.map((c) => c.id)).toEqual(['juno']); // mira is already in "continue"
    expect(sections.others.map((c) => c.id)).toEqual(['nova', 'pixel']);
  });

  it('caps the continue row', () => {
    const many = Array.from({ length: MAX_CONTINUE + 3 }, (_, i) => make(`c${i}`));
    const recent = many.map((c, i) => ({ characterId: c.id, at: i }));
    const { continueChatting, others } = homeSections(many, recent, NOW);
    expect(continueChatting).toHaveLength(MAX_CONTINUE);
    expect(continueChatting[0]!.id).toBe(`c${MAX_CONTINUE + 2}`);
    expect(others).toHaveLength(3);
  });

  it('orders new characters newest first', () => {
    expect(homeSections(all, [], NOW).newest.map((c) => c.id)).toEqual(['juno', 'mira']);
  });
});

describe('translated tags (FR-12.1)', () => {
  const hindiSage = make('sage', { tags: ['wellness', 'mentor'], tagLabels: { wellness: 'सेहत' } });

  it('finds a character by a tag label, and still filters by the id', () => {
    expect(search([nova, hindiSage], { text: 'सेहत', tag: null }).map((c) => c.id)).toEqual(['sage']);
    expect(search([nova, hindiSage], { text: '', tag: 'wellness' }).map((c) => c.id)).toEqual(['sage']);
  });

  it('labels each tag once, falling back to the id', () => {
    expect(tagLabelsOf([hindiSage, sage])).toEqual({ wellness: 'सेहत', mentor: 'mentor' });
  });
});
