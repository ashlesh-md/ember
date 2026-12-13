/**
 * Public API of the characters feature (the character catalog).
 * Other modules import only from here (UI, hooks, types) or from `./module`
 * (dependency wiring). Everything else is internal.
 */
export type { Character } from './domain/Character';
export { tagLabel } from './domain/Character';
export type { CharacterRepository } from './domain/ports';
export { CharacterCard } from './presentation/CharacterCard';
export { CharactersModuleProvider } from './presentation/CharactersModuleContext';
export { useCharacter, useCharacters } from './presentation/queries';
export { voicePersonaFor } from './presentation/voicePersona';
export type { VoicePersona } from './presentation/voicePersona';
export { homeSections, isFiltering, isNew, search as searchCharacters, tagLabelsOf, tagsByPopularity } from './domain/discovery';
export type { DiscoveryFilter, HomeSections, RecentChat } from './domain/discovery';
