import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { AppLanguage } from '@/shared/domain/language';
import { useLanguage } from '@/shared/i18n';

import { Character } from '../domain/Character';
import { useCharactersModule } from './CharactersModuleContext';

/** Query keys are owned by the feature whose data they cache. */
export const characterQueryKeys = {
  all: ['characters'] as const,
  list: (language: AppLanguage) => [...characterQueryKeys.all, language] as const,
};

/**
 * Server state: the character catalog in the app's language, cached and refetched by TanStack Query.
 * Switching language keeps showing the old list until the new one arrives, instead of a spinner.
 */
export function useCharacters() {
  const { getCharacters } = useCharactersModule();
  const language = useLanguage();
  return useQuery({
    queryKey: characterQueryKeys.list(language),
    queryFn: () => getCharacters.execute(language),
    placeholderData: keepPreviousData,
  });
}

/**
 * One character, derived from the same cached query (no extra request).
 * `select` keeps the component from re-rendering when other characters change.
 */
export function useCharacter(id: string) {
  const { getCharacters } = useCharactersModule();
  const language = useLanguage();
  return useQuery({
    queryKey: characterQueryKeys.list(language),
    queryFn: () => getCharacters.execute(language),
    placeholderData: keepPreviousData,
    select: (list: Character[]) => list.find((c) => c.id === id) ?? null,
  });
}
