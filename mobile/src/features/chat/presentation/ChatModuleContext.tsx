import { createContext, ReactNode, useContext } from 'react';

import type { ChatModule } from '../module';

const Context = createContext<ChatModule | null>(null);

export function ChatModuleProvider({ module, children }: { module: ChatModule; children: ReactNode }) {
  return <Context.Provider value={module}>{children}</Context.Provider>;
}

export function useChatModule(): ChatModule {
  const module = useContext(Context);
  if (!module) throw new Error('useChatModule must be used inside <ChatModuleProvider>');
  return module;
}
