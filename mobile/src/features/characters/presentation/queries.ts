import { useQuery } from '@tanstack/react-query';

import { Character } from '../domain/Character';
import { useCharactersModule } from './CharactersModuleContext';

/** Query keys are owned by the feature whose data they cache. */
export const characterQueryKeys = {
  all: ['characters'] as const,
};

/** Server state: the character catalog, cached and refetched by TanStack Query. */
export function useCharacters() {
  const { getCharacters } = useCharactersModule();
  return useQuery({
    queryKey: characterQueryKeys.all,
    queryFn: () => getCharacters.execute(),
  });
}

/**
 * One character, derived from the same cached query (no extra request).
 * `select` keeps the component from re-rendering when other characters change.
 */
export function useCharacter(id: string) {
  const { getCharacters } = useCharactersModule();
  return useQuery({
    queryKey: characterQueryKeys.all,
    queryFn: () => getCharacters.execute(),
    select: (list: Character[]) => list.find((c) => c.id === id) ?? null,
  });
}
