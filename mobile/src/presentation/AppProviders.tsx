import { QueryClientProvider } from '@tanstack/react-query';
import { ReactNode, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Container, createContainer } from '@/di/container';
import { ContainerProvider } from '@/di/ContainerContext';

/** Builds the container once and provides it, plus the TanStack Query client, to the tree. */
export function AppProviders({ children, container }: { children: ReactNode; container?: Container }) {
  const [instance] = useState(() => container ?? createContainer());
  return (
    <ContainerProvider container={instance}>
      <QueryClientProvider client={instance.queryClient}>
        <SafeAreaProvider>{children}</SafeAreaProvider>
      </QueryClientProvider>
    </ContainerProvider>
  );
}
