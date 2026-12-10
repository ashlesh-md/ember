import { QueryClientProvider } from '@tanstack/react-query';
import { ReactNode, useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CharactersModuleProvider } from '@/features/characters';
import { ChatModuleProvider } from '@/features/chat';

import { AppContainer, createAppContainer } from './container';
import { bindQueryFocusToAppState } from './queryClient';

/** Builds the container once and gives each feature its own module through context. */
export function AppProviders({ children, container }: { children: ReactNode; container?: AppContainer }) {
  const [app] = useState(() => container ?? createAppContainer());

  // React Native has no window focus: refetch stale server state when the app resumes.
  useEffect(() => bindQueryFocusToAppState(), []);

  return (
    <QueryClientProvider client={app.queryClient}>
      <CharactersModuleProvider module={app.characters}>
        <ChatModuleProvider module={app.chat}>
          <SafeAreaProvider>{children}</SafeAreaProvider>
        </ChatModuleProvider>
      </CharactersModuleProvider>
    </QueryClientProvider>
  );
}
