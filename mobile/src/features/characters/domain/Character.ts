/** An AI character the user can chat with. Pure data: no framework types. */
export interface Character {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly avatarEmoji: string;
  readonly accentColor: string;
  readonly greeting: string;
  /** Stable ids: filters and search use these in every language. */
  readonly tags: readonly string[];
  /** Display text per tag in the catalog's language; a tag without one shows its id. */
  readonly tagLabels: Readonly<Record<string, string>>;
  /** When the character joined the catalog (epoch ms); 0 if unknown. Drives "New". */
  readonly addedAt: number;
}

/** How to show a tag to the user. */
export function tagLabel(character: Pick<Character, 'tagLabels'>, tag: string): string {
  return character.tagLabels[tag] ?? tag;
}
