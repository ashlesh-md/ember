import { Character, tagLabel } from './Character';

/** Discovery rules for the home screen (PRD FR-9.2). Pure functions: no framework. */

/** A character counts as new for this long after it joins the catalog. */
export const NEW_FOR_MS = 30 * 24 * 60 * 60 * 1000;
/** How many recent chats the "Continue chatting" row shows. */
export const MAX_CONTINUE = 5;

export interface DiscoveryFilter {
  readonly text: string;
  readonly tag: string | null;
}

export interface RecentChat {
  readonly characterId: string;
  readonly at: number;
}

export interface HomeSections {
  readonly continueChatting: readonly Character[];
  readonly newest: readonly Character[];
  readonly others: readonly Character[];
}

/** Lower case with accents removed, so "cafe" finds "Café". */
export function normalise(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function isFiltering(filter: DiscoveryFilter): boolean {
  return normalise(filter.text).length > 0 || filter.tag !== null;
}

/** Every word typed must appear in the name, tagline or tags (id or label); the tag must match exactly. */
export function matches(character: Character, filter: DiscoveryFilter): boolean {
  if (filter.tag !== null && !character.tags.includes(filter.tag)) return false;
  const words = normalise(filter.text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalise(
    [character.name, character.tagline, ...character.tags, ...Object.values(character.tagLabels)].join(' '),
  );
  return words.every((w) => haystack.includes(w));
}

/** Name matches first (what people usually type), then catalog order. */
export function search(characters: readonly Character[], filter: DiscoveryFilter): Character[] {
  const first = normalise(filter.text).split(/\s+/)[0] ?? '';
  const found = characters.filter((c) => matches(c, filter));
  if (!first) return found;
  const byName = (c: Character) => (normalise(c.name).startsWith(first) ? 0 : 1);
  return found
    .map((c, i) => ({ c, i }))
    .sort((a, b) => byName(a.c) - byName(b.c) || a.i - b.i)
    .map(({ c }) => c);
}

/** Tags for the filter chips: most common first, then alphabetical. */
export function tagsByPopularity(characters: readonly Character[]): string[] {
  const counts = new Map<string, number>();
  for (const c of characters) for (const t of c.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

/** Display text for each tag id, from whichever character carries a label for it. */
export function tagLabelsOf(characters: readonly Character[]): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const c of characters) for (const t of c.tags) labels[t] ??= tagLabel(c, t);
  return labels;
}

export function isNew(character: Character, now: number): boolean {
  return character.addedAt > 0 && character.addedAt <= now && now - character.addedAt <= NEW_FOR_MS;
}

/**
 * Home without a filter: recent chats first, then new characters, then the
 * rest. Each character appears once.
 */
export function homeSections(characters: readonly Character[], recent: readonly RecentChat[], now: number): HomeSections {
  const byId = new Map(characters.map((c) => [c.id, c]));
  const continueChatting = [...recent]
    .sort((a, b) => b.at - a.at)
    .map((r) => byId.get(r.characterId))
    .filter((c): c is Character => c !== undefined)
    .slice(0, MAX_CONTINUE);
  const shown = new Set(continueChatting.map((c) => c.id));
  const newest = characters.filter((c) => !shown.has(c.id) && isNew(c, now)).sort((a, b) => b.addedAt - a.addedAt);
  for (const c of newest) shown.add(c.id);
  return { continueChatting, newest, others: characters.filter((c) => !shown.has(c.id)) };
}
