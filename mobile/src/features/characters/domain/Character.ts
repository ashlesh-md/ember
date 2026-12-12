/** An AI character the user can chat with. Pure data: no framework types. */
export interface Character {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly avatarEmoji: string;
  readonly accentColor: string;
  readonly greeting: string;
  readonly tags: readonly string[];
}
