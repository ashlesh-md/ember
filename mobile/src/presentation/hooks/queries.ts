import { useQuery } from '@tanstack/react-query';

import { Character } from '@/domain/entities/Character';
import { useContainer } from '@/di/ContainerContext';

import { queryKeys } from '../state/queryClient';

/** Server state: the character catalog, cached and refetched by TanStack Query. */
export function useCharacters() {
  const { useCases } = useContainer();
  return useQuery({
    queryKey: queryKeys.characters,
    queryFn: () => useCases.getCharacters.execute(),
  });
}

/**
 * One character, derived from the same cached query (no extra request).
 * `select` keeps the component from re-rendering when other characters change.
 */
export function useCharacter(id: string) {
  const { useCases } = useContainer();
  return useQuery({
    queryKey: queryKeys.characters,
    queryFn: () => useCases.getCharacters.execute(),
    select: (list: Character[]) => list.find((c) => c.id === id) ?? null,
  });
}
