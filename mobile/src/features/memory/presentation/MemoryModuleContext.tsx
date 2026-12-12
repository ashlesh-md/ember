import { createContext, ReactNode, useContext } from 'react';

import type { MemoryModule } from '../module';

const Context = createContext<MemoryModule | null>(null);

export function MemoryModuleProvider({ module, children }: { module: MemoryModule; children: ReactNode }) {
  return <Context.Provider value={module}>{children}</Context.Provider>;
}

export function useMemoryModule(): MemoryModule {
  const module = useContext(Context);
  if (!module) throw new Error('useMemoryModule must be used inside <MemoryModuleProvider>');
  return module;
}
