/**
 * The characters feature's composition root: builds its use cases from ports.
 * The app shell (`src/core`) supplies the shared infrastructure.
 */
import { HttpClient } from '@/shared/data/HttpClient';
import { KeyValueStorage } from '@/shared/data/KeyValueStorage';

import { GetCharacters } from './application/GetCharacters';
import { CharacterRepositoryImpl } from './data/CharacterRepositoryImpl';
import { CharacterRepository } from './domain/ports';

export interface CharactersModule {
  getCharacters: GetCharacters;
}

export interface CharactersModuleDeps {
  repository: CharacterRepository;
}

export function createCharactersModule({ repository }: CharactersModuleDeps): CharactersModule {
  return { getCharacters: new GetCharacters(repository) };
}

/** Production adapters for this feature's ports. */
export function createCharactersAdapters(infra: { http: HttpClient; storage: KeyValueStorage }): CharactersModuleDeps {
  return { repository: new CharacterRepositoryImpl(infra.http, infra.storage) };
}
