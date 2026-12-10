import { createContext, ReactNode, useContext } from 'react';

import type { CharactersModule } from '../module';

const Context = createContext<CharactersModule | null>(null);

export function CharactersModuleProvider({ module, children }: { module: CharactersModule; children: ReactNode }) {
  return <Context.Provider value={module}>{children}</Context.Provider>;
}

export function useCharactersModule(): CharactersModule {
  const module = useContext(Context);
  if (!module) throw new Error('useCharactersModule must be used inside <CharactersModuleProvider>');
  return module;
}
