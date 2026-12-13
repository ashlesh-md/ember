import { AppLanguage } from '@/shared/domain/language';

import { Character } from './Character';

export interface CharacterRepository {
  /** Fresh catalog in `language` from the network, falling back to the last cached copy. */
  getAll(language?: AppLanguage): Promise<Character[]>;
}
