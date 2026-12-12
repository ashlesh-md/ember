import { Character } from './Character';

export interface CharacterRepository {
  /** Fresh catalog from the network, falling back to the last cached copy. */
  getAll(): Promise<Character[]>;
}
