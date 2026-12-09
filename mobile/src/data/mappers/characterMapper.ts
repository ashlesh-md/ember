import { Character } from '@/domain/entities/Character';

/** Wire shape from GET /v1/characters (snake_case, owned by the backend). */
export interface CharacterDto {
  id: string;
  name: string;
  tagline: string;
  avatar_emoji: string;
  accent_color: string;
  greeting: string;
  tags: string[];
}

const HEX = /^#[0-9a-f]{6}$/i;

/** DTO -> entity. Defensive: a bad colour or missing tags must not crash the UI. */
export function toCharacter(dto: CharacterDto): Character {
  return {
    id: dto.id,
    name: dto.name,
    tagline: dto.tagline ?? '',
    avatarEmoji: dto.avatar_emoji || '💬',
    accentColor: HEX.test(dto.accent_color) ? dto.accent_color : '#7C5CFF',
    greeting: dto.greeting ?? 'Hi!',
    tags: Array.isArray(dto.tags) ? dto.tags : [],
  };
}
