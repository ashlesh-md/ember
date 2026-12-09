import { Character } from '@/domain/entities/Character';
import { CharacterRepository } from '@/domain/ports';

export class GetCharacters {
  constructor(private readonly characters: CharacterRepository) {}

  execute(): Promise<Character[]> {
    return this.characters.getAll();
  }
}
