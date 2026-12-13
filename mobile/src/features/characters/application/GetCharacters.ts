import { AppLanguage } from '@/shared/domain/language';

import { Character } from '../domain/Character';
import { CharacterRepository } from '../domain/ports';

export class GetCharacters {
  constructor(private readonly characters: CharacterRepository) {}

  execute(language: AppLanguage = 'en'): Promise<Character[]> {
    return this.characters.getAll(language);
  }
}
