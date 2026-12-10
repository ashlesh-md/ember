import { Character } from '../domain/Character';
import { CharacterRepository } from '../domain/ports';

export class GetCharacters {
  constructor(private readonly characters: CharacterRepository) {}

  execute(): Promise<Character[]> {
    return this.characters.getAll();
  }
}
