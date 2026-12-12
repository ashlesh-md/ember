import { QueryClientProvider } from '@tanstack/react-query';
import { ReactNode, useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CharactersModuleProvider } from '@/features/characters';
import { ChatModuleProvider } from '@/features/chat';
import { MemoryModuleProvider } from '@/features/memory';
import { PreferencesModuleProvider } from '@/features/preferences';

import { AppContainer, createAppContainer } from './container';
import { bindQueryFocusToAppState } from './queryClient';

/** Builds the container once and gives each feature its own module through context. */
export function AppProviders({ children, container }: { children: ReactNode; container?: AppContainer }) {
  const [app] = useState(() => container ?? createAppContainer());

  // React Native has no window focus: refetch stale server state when the app resumes.
  useEffect(() => bindQueryFocusToAppState(), []);
  useEffect(() => {
    void app.preferences.service.restore();
  }, [app]);

  return (
    <QueryClientProvider client={app.queryClient}>
      <CharactersModuleProvider module={app.characters}>
        <ChatModuleProvider module={app.chat}>
          <PreferencesModuleProvider module={app.preferences}>
            <MemoryModuleProvider module={app.memory}>
              <SafeAreaProvider>{children}</SafeAreaProvider>
            </MemoryModuleProvider>
          </PreferencesModuleProvider>
        </ChatModuleProvider>
      </CharactersModuleProvider>
    </QueryClientProvider>
  );
}
