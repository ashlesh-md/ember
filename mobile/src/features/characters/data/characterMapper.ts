import { Character } from '../domain/Character';

/** Wire shape from GET /v1/characters (snake_case, owned by the backend). */
export interface CharacterDto {
  id: string;
  name: string;
  tagline: string;
  avatar_emoji: string;
  accent_color: string;
  greeting: string;
  tags: string[];
  /** Display text per tag, sent for languages other than English. */
  tag_labels?: Record<string, string>;
  /** ISO date, e.g. "2026-12-01". */
  added_at?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-01" (wire) or epoch ms (our own cache) -> epoch ms; anything else -> 0. */
function toAddedAt(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return 0;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(ms) ? 0 : ms;
}

const HEX = /^#[0-9a-f]{6}$/i;
export const FALLBACK_ACCENT = '#9B7BFF';

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);

/**
 * DTO -> entity. The wire is untrusted: an entry with no id or name is
 * dropped (null); bad colours, emoji or tags fall back to safe defaults.
 */
export function toCharacter(dto: CharacterDto): Character | null {
  const raw = dto as unknown as Record<string, unknown>;
  const id = str(raw.id);
  const name = str(raw.name);
  if (!id || !name) return null;
  const accent = str(raw.accent_color);
  const tags = Array.isArray(raw.tags)
    ? [
        ...new Set(
          raw.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim().toLowerCase()),
        ),
      ]
    : [];
  return {
    id,
    name,
    tagline: str(raw.tagline) ?? '',
    avatarEmoji: str(raw.avatar_emoji) ?? '💬',
    accentColor: accent && HEX.test(accent) ? accent : FALLBACK_ACCENT,
    greeting: str(raw.greeting) ?? 'Hi!',
    tags,
    tagLabels: toTagLabels(raw.tag_labels, tags),
    addedAt: toAddedAt(raw.added_at),
  };
}

/** Labels for the character's own tags only; anything that isn't non-empty text is ignored. */
function toTagLabels(value: unknown, tags: readonly string[]): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const labels: Record<string, string> = {};
  for (const tag of tags) {
    const label = str(raw[tag]);
    if (label) labels[tag] = label.trim();
  }
  return labels;
}

/** Map a list, dropping invalid entries and duplicate ids. */
export function toCharacters(dtos: unknown): Character[] {
  if (!Array.isArray(dtos)) return [];
  const seen = new Set<string>();
  const result: Character[] = [];
  for (const dto of dtos) {
    const c = typeof dto === 'object' && dto !== null ? toCharacter(dto as CharacterDto) : null;
    if (c && !seen.has(c.id)) {
      seen.add(c.id);
      result.push(c);
    }
  }
  return result;
}
