import { createContext, ReactNode, useContext } from 'react';

import type { PreferencesModule } from '../module';

const Context = createContext<PreferencesModule | null>(null);

export function PreferencesModuleProvider({ module, children }: { module: PreferencesModule; children: ReactNode }) {
  return <Context.Provider value={module}>{children}</Context.Provider>;
}

export function usePreferencesModule(): PreferencesModule {
  const module = useContext(Context);
  if (!module) throw new Error('usePreferencesModule must be used inside <PreferencesModuleProvider>');
  return module;
}
